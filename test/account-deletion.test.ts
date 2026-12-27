import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

const { player, post, get, pool, totalStones, ws, close } = await boot();
after(close);
const { purgeDueAccounts } = await import('../dist-server/account-deletion.js');

type Player = Awaited<ReturnType<typeof player>>;
const rich = (state: object = {}) => player({ spirit_stones: 1000 }, { inventory: { 'Linh Thảo': 5 }, ...state });
const ok = async (reply: Promise<{ status: number; data: any }>) => {
  const r = await reply;
  assert.ok(r.status < 300, JSON.stringify(r));
  return r.data;
};
const ask = (who: Player) => ok(who.post('/api/auth/delete-account', { name: who.name }));
/** Lets the waiting time of these players run out, then does what the server's timer does. */
async function expire(...who: Player[]) {
  for (const w of who) await ask(w);
  await pool.query("update users set delete_after = now() - interval '1 second' where delete_after is not null");
  await purgeDueAccounts();
}
const count = async (sql: string, ...params: unknown[]) => Number((await pool.query(`select count(*) from ${sql}`, params)).rows[0].count);
const herbs = async (who: Player) => (await who.me()).state.inventory['Linh Thảo'] ?? 0;

test('account deletion', async (t) => {
  await t.test('an email account confirms with its password and is gone completely', async () => {
    const email = 'leaving@example.com', password = 'mat-khau-dai';
    const { token } = await ok(post('/api/auth/register', undefined, { email, password }));
    const { character } = await ok(post('/api/auth/character', token, { name: 'Người Đi', gender: 'nam', weapon: 'Kiếm' }));
    assert.equal((await post('/api/auth/delete-account', token, { password: 'sai-mat-khau' })).status, 403);
    assert.equal((await post('/api/auth/delete-account', token, { name: 'Người Đi' })).status, 403);
    const { deleteAt } = await ok(post('/api/auth/delete-account', token, { password }));
    const days = (new Date(deleteAt).getTime() - Date.now()) / 86400_000;
    assert.ok(days > 6.9 && days <= 7, String(days));
    assert.equal((await ok(post('/api/auth/delete-account', token, { password }))).deleteAt, deleteAt);

    await purgeDueAccounts(); // not due yet
    assert.equal((await ok(post('/api/auth/login', undefined, { email, password }))).user.email, email);

    await pool.query("update users set delete_after = now() - interval '1 second' where email=$1", [email]);
    assert.equal((await post('/api/auth/delete-account/cancel', token)).status, 400, 'too late to cancel');
    assert.equal((await post('/api/auth/login', undefined, { email, password })).status, 401);
    assert.equal(await count('users where email=$1', email), 0);
    assert.equal(await count('characters where id=$1', character.id), 0);
    assert.equal((await get('/api/auth/character', token)).status, 401);
  });

  await t.test('cancelling during the waiting time keeps everything', async () => {
    const a = await rich();
    assert.equal((await a.post('/api/auth/delete-account', { name: 'Ai Khác' })).status, 403);
    await ask(a);
    assert.ok((await ok(a.get('/api/auth/character'))).deleteAt);
    await ok(a.post('/api/auth/delete-account/cancel'));
    assert.equal((await ok(a.get('/api/auth/character'))).deleteAt, null);
    assert.equal((await a.post('/api/auth/delete-account/cancel')).status, 400);
    await purgeDueAccounts();
    assert.equal((await a.me()).spirit_stones, 1000);
  });

  await t.test('other players get back what they tied up with the deleted account', async () => {
    const [gone, bidder, seller, buyer, sender] = [await rich(), await rich(), await rich(), await rich(), await rich()];
    // Its own auction with a bid, and its own bid on someone else's auction.
    const mine = (await ok(gone.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 10 }))).auction;
    await ok(bidder.post('/api/economy/auction/bid', { id: mine.id, amount: 100 }));
    const theirs = (await ok(seller.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 10 }))).auction;
    await ok(gone.post('/api/economy/auction/bid', { id: theirs.id, amount: 200 }));
    // An offer waiting for it, an offer it made, a listing, and mail both ways.
    await ok(buyer.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: gone.name, price: 5 }));
    await ok(gone.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: buyer.name, price: 5 }));
    await ok(gone.post('/api/economy/market/list', { item: 'Linh Thảo', price: 5 }));
    await ok(sender.post('/api/extras/mail/send', { to: gone.name, stones: 300, body: 'quà' }));
    await ok(gone.post('/api/extras/mail/send', { to: buyer.name, stones: 50, body: 'quà' }));
    await pool.query("update characters set state=jsonb_set(state, '{friends}', $1::jsonb) where name=$2", [JSON.stringify([gone.name]), buyer.name]);

    await expire(gone);

    assert.equal(await count('characters where name=$1', gone.name), 0);
    assert.equal((await bidder.me()).spirit_stones, 1000, 'bid refunded');
    assert.equal((await sender.me()).spirit_stones, 1000, 'unclaimed mail returned');
    assert.equal(await herbs(buyer), 5, 'offered item returned');
    assert.deepEqual((await buyer.me()).state.friends, []);
    const open = (await pool.query('select * from auctions where id=$1', [theirs.id])).rows[0];
    assert.equal(open.highest_bidder_id, null);
    assert.equal(open.closed_at, null);
    for (const table of ['market_listings', 'trades']) assert.equal(await count(table), 0, table);
    assert.equal(await count('mails where to_name=$1 or from_name=$1', gone.name), 0);
    const { mails } = await ok(buyer.get('/api/extras/mail'));
    await ok(buyer.post('/api/extras/mail/claim', { id: mails[0].id }));
    assert.equal((await buyer.me()).spirit_stones, 1050, 'mail already sent stays claimable');
    assert.equal((await gone.post('/api/economy/auction/bid', { id: theirs.id, amount: 500 })).status, 404);
  });

  await t.test('auctions that already ended finish as sold', async () => {
    const [gone, winner, seller] = [await rich(), await rich(), await rich()];
    const mine = (await ok(gone.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 10 }))).auction;
    await ok(winner.post('/api/economy/auction/bid', { id: mine.id, amount: 100 }));
    const theirs = (await ok(seller.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 10 }))).auction;
    await ok(gone.post('/api/economy/auction/bid', { id: theirs.id, amount: 200 }));
    await pool.query("update auctions set ends_at = now() - interval '1 second' where id = any($1::uuid[])", [[mine.id, theirs.id]]);
    const before = await totalStones() - (await gone.me()).spirit_stones;

    await expire(gone);

    assert.equal((await winner.me()).spirit_stones, 900);
    assert.equal(await herbs(winner), 6);
    assert.equal((await seller.me()).spirit_stones, 1190);
    assert.equal(await totalStones(), before + 190);
  });

  await t.test('a guild and a party get a new leader, or close with nobody left', async () => {
    const [leader, member, alone] = [await rich(), await rich(), await rich()];
    const { guild } = await ok(leader.post('/api/social/guild/create', { name: 'Bang Kế Thừa' }));
    await ok(member.post('/api/social/guild/join', { id: guild.id }));
    const { guild: empty } = await ok(alone.post('/api/social/guild/create', { name: 'Bang Một Người' }));
    const { party } = await ok(leader.post('/api/social/party/create'));
    await ok(member.post('/api/social/party/join', { id: party.id }));
    await ok(alone.post('/api/social/party/create'));
    const heir = (await member.me()).id;

    await expire(leader, alone);

    assert.equal((await pool.query('select leader_character_id from guilds where id=$1', [guild.id])).rows[0].leader_character_id, heir);
    assert.equal(await count('guilds where id=$1', empty.id), 0);
    assert.equal((await pool.query('select leader_character_id from parties')).rows[0].leader_character_id, heir);
    assert.equal(await count('parties'), 1);
  });

  await t.test('a character still in the world is put out of it', async () => {
    const a = await rich();
    const room = await new Client(ws).joinOrCreate('world', { token: a.token });
    room.onMessage('*', () => {});
    let left = 0;
    room.onLeave(code => { left = code; });
    await expire(a);
    await waitFor(() => left, 'kicked');
    assert.equal(left, 4000);
    assert.equal(await count('characters where name=$1', a.name), 0);
  });
});
