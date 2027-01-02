import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, test } from 'node:test';
import { Client, CloseCode } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, post, get, pool, totalStones, ws, close } = await boot();
after(close);
const { purgeDueAccounts } = await import('../dist-server/account-deletion.js');
const { onlineCharacters } = await import('../dist-server/character.js');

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
/** Runs `action` right after the server's first query that `match` picks: the gap another request can land in. */
async function between<T>(match: (sql: string, params: unknown[]) => boolean, action: () => Promise<unknown>, run: () => Promise<T>): Promise<T> {
  const real = pool.query.bind(pool);
  let done = false;
  pool.query = async (sql: any, params?: any) => {
    const out = await real(sql, params);
    if (!done && typeof sql === 'string' && match(sql.replaceAll('"', '').replaceAll(' = ', '='), params ?? [])) { done = true; await action(); }
    return out;
  };
  try {
    const result = await run();
    assert.ok(done, 'the query to interleave with never ran');
    return result;
  } finally { delete (pool as any).query; }
}
const lookupOf = (name: string) => (sql: string, params: unknown[]) => sql === 'select id from characters where name=$1' && params[0] === name;
const enter = async (who: Player) => {
  const room = await new Client(ws).joinOrCreate('world', { token: who.token });
  room.onMessage('*', () => {});
  return room;
};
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
    assert.equal((await gone.post('/api/economy/auction/bid', { id: theirs.id, amount: 500 })).status, 401, 'its login ended with it');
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
    assert.equal((await leader.post('/api/social/guild/approve', { id: guild.id, name: member.name })).status, 200);
    const { guild: empty } = await ok(alone.post('/api/social/guild/create', { name: 'Bang Một Người' }));
    const { party } = await ok(leader.post('/api/social/party/create'));
    assert.equal((await leader.post('/api/social/party/invite', { name: member.name })).status, 200);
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

  await t.test('an online friend drops the deleted name from their contacts', async () => {
    const [gone, friend] = [await rich(), await rich()];
    await ok(gone.post('/api/extras/friends/add', { name: friend.name }));
    await ok(friend.post('/api/extras/friends/accept', { name: gone.name }));
    const id = (await friend.me()).id;
    const room = await enter(friend);
    assert.deepEqual(onlineCharacters.get(id)!.contacts.friends, [gone.name]);
    await expire(gone);
    assert.deepEqual(onlineCharacters.get(id)!.contacts.friends, []);
    await room.leave();
  });

  await t.test('joining while the deletion runs leaves nobody behind in the world', async () => {
    const gone = await rich();
    const id = (await gone.me()).id;
    let deletion: Promise<void> | undefined;
    // The join has read the character but not registered yet. The deletion commits, then waits for the join.
    await between((sql, params) => sql.startsWith('select party_id') && params[0] === id, async () => {
      deletion = expire(gone);
      await waitFor(async () => await count('characters where id=$1', id) === 0, 'deleted');
    }, () => enter(gone).catch(() => undefined));
    await deletion;
    assert.equal(onlineCharacters.has(id), false);
  });

  await t.test('a player who reconnects after the deletion is told why', async () => {
    const gone = await rich();
    const room = await enter(gone);
    // The same automatic reconnection the game relies on, held back long enough for the deletion to run.
    Object.assign(room.reconnection, { minUptime: 0, minDelay: 2000, delay: 2000 });
    let why = '';
    room.onLeave((_code, reason) => { why = reason ?? ''; });
    room.connection.close(CloseCode.MAY_TRY_RECONNECT);
    await expire(gone);
    await waitFor(() => why, 'told to leave');
    assert.equal(why, 'Tài khoản đã được xóa');
  });

  await t.test('stones and items sent while the receiver is being deleted stay with the sender', async () => {
    const [sender, mailed] = [await rich(), await rich()];
    const sent = await between(lookupOf(mailed.name), () => expire(mailed),
      () => sender.post('/api/extras/mail/send', { to: mailed.name, stones: 300, body: 'quà' }));
    assert.equal(sent.status, 404, JSON.stringify(sent));
    assert.equal(await count('mails where to_name=$1', mailed.name), 0);

    const offered = await rich();
    const offer = await between(lookupOf(offered.name), () => expire(offered),
      () => sender.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: offered.name, price: 5 }));
    assert.equal(offer.status, 404, JSON.stringify(offer));
    assert.equal(await count('trades where buyer_name=$1', offered.name), 0);

    assert.equal((await sender.me()).spirit_stones, 1000);
    assert.equal(await herbs(sender), 5);
  });

  await t.test('joining a guild that is being closed is refused', async () => {
    const [leader, joiner] = [await rich(), await rich()];
    const { guild } = await ok(leader.post('/api/social/guild/create', { name: 'Bang Sắp Tan' }));
    const closing = await pool.connect();
    try {
      await closing.query('begin');
      await closing.query('delete from guilds where id=$1', [guild.id]);
      const joining = joiner.post('/api/social/guild/join', { id: guild.id });
      await sleep(300); // long enough to have answered, had it not waited for the guild
      await closing.query('commit');
      assert.equal((await joining).status, 404);
    } finally { closing.release(); }
    assert.equal((await joiner.me()).state.guildId ?? null, null);
  });

  await t.test('a guild is not handed to a member who is just leaving it', async () => {
    const [leader, joiner] = [await rich(), await rich()];
    const { guild } = await ok(leader.post('/api/social/guild/create', { name: 'Bang Đổi Chủ' }));
    const joinerId = (await joiner.me()).id;
    const leaving = await pool.connect();
    try {
      // Joins after the rows to lock were collected, then is halfway out when the heir is chosen.
      await between(sql => sql.includes('highest_bidder_id as id from auctions'), async () => {
        await ok(joiner.post('/api/social/guild/join', { id: guild.id }));
        assert.equal((await leader.post('/api/social/guild/approve', { id: guild.id, name: joiner.name })).status, 200);
        await leaving.query('begin');
        await leaving.query('select 1 from characters where id=$1 for update', [joinerId]);
        await leaving.query("update characters set state = state - 'guildId' where id=$1", [joinerId]);
        setTimeout(() => void leaving.query('commit'), 300);
      }, () => expire(leader));
    } finally {
      await sleep(400);
      leaving.release();
    }
    await purgeDueAccounts(); // the first try gave up rather than pick somebody it had not locked
    assert.equal(await count('characters where name=$1', leader.name), 0);
    assert.equal(await count('guilds where id=$1', guild.id), 0);
  });

  await t.test('resetting the password by email cancels a pending deletion, changing it in game does not', async () => {
    const email = 'reset@example.com', password = 'mat-khau-dai';
    let { token } = await ok(post('/api/auth/register', undefined, { email, password }));
    await ok(post('/api/auth/delete-account', token, { password }));
    ({ token } = await ok(post('/api/auth/password', token, { oldPassword: password, password: 'mat-khau-hai' })));
    assert.ok((await ok(get('/api/auth/character', token))).deleteAt, 'still pending');

    const userId = (await pool.query('select id from users where email=$1', [email])).rows[0].id;
    /** A link as the mail would carry it: only its hash is stored. */
    const link = async (secret: string) => {
      await pool.query("insert into password_resets(token_hash,user_id,expires_at) values($1,$2,now() + interval '5 minutes')",
        [createHash('sha256').update(secret).digest('hex'), userId]);
      return { token: secret, password: 'mat-khau-ba-' + secret };
    };
    const reset = await ok(post('/api/auth/reset', undefined, await link('first')));
    assert.match(reset.message, /Lệnh xóa tài khoản đã được hủy/);
    assert.equal((await pool.query('select delete_after from users where id=$1', [userId])).rows[0].delete_after, null);
    const again = await ok(post('/api/auth/reset', undefined, await link('second')));
    assert.doesNotMatch(again.message, /hủy/, 'nothing was pending');

    // Once the waiting time is over it is too late, as with the cancel button.
    await pool.query("update users set delete_after = now() - interval '1 second' where id=$1", [userId]);
    const late = await ok(post('/api/auth/reset', undefined, await link('third')));
    assert.doesNotMatch(late.message, /hủy/);
    await purgeDueAccounts();
    assert.equal(await count('users where id=$1', userId), 0);
  });

  await t.test('an admin cannot punish a newcomer through a report on a deleted name', async () => {
    const [gone, reporter, admin] = [await rich(), await rich(), await rich()];
    await pool.query('update users u set is_admin=true from characters c where c.user_id=u.id and c.name=$1', [admin.name]);
    await ok(reporter.post('/api/moderation/report', { name: gone.name, reason: 'Khác' }));
    await ok(gone.post('/api/moderation/report', { name: reporter.name, reason: 'Khác' }));
    await ok(admin.post('/api/moderation/admin/mute', { name: gone.name, minutes: 5 }));

    await expire(gone);

    const { reports } = await ok(admin.get('/api/moderation/admin/reports'));
    const about = reports.find((x: any) => x.reporter_name === reporter.name);
    assert.equal(about.target_name, `${gone.name} (đã xóa)`);
    assert.ok(reports.some((x: any) => x.reporter_name === `${gone.name} (đã xóa)`));
    const { log } = await ok(admin.get('/api/moderation/admin/log'));
    assert.ok(log.some((x: any) => x.target_name === `${gone.name} (đã xóa)`));
    // Somebody new takes the freed name: the old report's buttons must not reach them.
    const { data: { token } } = await post('/api/auth/guest');
    await ok(post('/api/auth/character', token, { name: gone.name, gender: 'nam', weapon: 'Kiếm' }));
    assert.ok((await admin.post('/api/moderation/admin/ban', { name: about.target_name })).status >= 400);
  });

  await t.test('blocking survives the deletion of the blocked account', async () => {
    const [gone, blocker] = [await rich(), await rich()];
    await ok(gone.post('/api/extras/mail/send', { to: blocker.name, stones: 0, body: 'lời khó nghe' }));
    await ok(gone.post('/api/extras/mail/send', { to: blocker.name, stones: 40, body: 'lời khó nghe' }));
    await ok(blocker.post('/api/moderation/block', { name: gone.name }));
    const id = (await blocker.me()).id;
    const room = await enter(blocker);
    assert.equal(onlineCharacters.get(id)!.contacts.blocked.size, 1);

    await expire(gone);

    assert.equal(onlineCharacters.get(id)!.contacts.blocked.size, 0, 'the block list was read again');
    const { mails } = await ok(blocker.get('/api/extras/mail'));
    assert.deepEqual(mails.map((m: any) => [m.spirit_stones, m.body]), [[40, '']], 'words stay hidden, stones stay claimable');
    await room.leave();
  });
});
