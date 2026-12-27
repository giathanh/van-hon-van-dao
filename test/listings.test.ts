// What a player has on offer or may still claim stays in reach however much others add after it.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { boot } from './helpers.ts';

const { pool, player, close } = await boot();
after(close);
const herbs = (n: number) => ({ inventory: { 'Linh Thảo': n } });

test('market: the own listing outlives 120 newer ones and can be taken back', async () => {
  const [a, b] = [await player({}, herbs(1)), await player()];
  const { data: { listing } } = await a.post('/api/economy/market/list', { item: 'Linh Thảo', price: 30 });
  await pool.query(`insert into market_listings(seller_character_id,item_name,price,created_at)
    select $1, 'Linh Thảo', 9, now() + n * interval '1 second' from generate_series(1,120) n`, [(await b.me()).id]);
  const shown = async (who: typeof a) => (await who.get('/api/economy/market')).data.listings.map((l: any) => l.id);
  assert.equal((await shown(a)).includes(listing.id), true);
  assert.equal((await shown(a)).length, 101);
  assert.equal((await shown(b)).length, 120, 'a seller sees all of theirs, others the newest 100');
  assert.equal((await a.post('/api/economy/market/cancel', { id: listing.id })).status, 200);
  assert.equal((await a.me()).state.inventory['Linh Thảo'], 1);
});

test('auctions and private offers: the own ones are always listed', async () => {
  const [a, b, c] = [await player({ spirit_stones: 1000 }, herbs(2)), await player(), await player({ spirit_stones: 1000 })];
  const { data: { auction } } = await a.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 10 });
  assert.equal((await c.post('/api/economy/auction/bid', { id: auction.id, amount: 50 })).status, 200);
  assert.equal((await a.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: c.name, price: 5 })).status, 201);
  const other = (await b.me()).id;
  await pool.query(`insert into auctions(seller_character_id,item_name,current_bid,ends_at)
    select $1, 'Linh Thảo', 9, now() + interval '1 minute' + n * interval '1 second' from generate_series(1,120) n`, [other]);
  await pool.query(`insert into trades(seller_character_id,buyer_name,item_name,price,created_at)
    select $1, $2, 'Linh Thảo', 9, now() + n * interval '1 second' from generate_series(1,60) n`, [other, a.name]);
  const has = async (who: typeof a) => (await who.get('/api/economy/auctions')).data.auctions.some((x: any) => x.id === auction.id);
  assert.deepEqual([await has(a), await has(c), await has(b)], [true, true, false], 'seller and highest bidder see it');
  const { trades } = (await a.get('/api/economy/trades')).data;
  assert.deepEqual([trades.length, trades.filter((t: any) => t.seller_name === a.name).length], [51, 1]);
});

test('mail: unclaimed Linh Thạch lead the first page, the rest comes in pages', async () => {
  const [a, b] = [await player({ spirit_stones: 1000 }), await player({ spirit_stones: 0 })];
  await a.post('/api/extras/mail/send', { to: b.name, body: 'quà', stones: 500 });
  await pool.query(`insert into mails(from_name,to_name,body,created_at)
    select 'Kẻ Rải Thư', $1, 'thư ' || n, now() + n * interval '1 second' from generate_series(1,60) n`, [b.name]);
  const page = async (n: number | string) => (await b.get('/api/extras/mail?page=' + n)).data;
  const first = await page(0), second = await page(1);
  assert.deepEqual([first.mails.length, first.more, first.mails[0].spirit_stones], [51, true, 500]);
  assert.deepEqual([second.mails.length, second.more], [10, false]);
  assert.equal(new Set([...first.mails, ...second.mails].map((m: any) => m.id)).size, 61, 'every letter once');
  for (const odd of ['-1', 'x', '1e99', '']) assert.ok(Array.isArray((await page(odd)).mails), odd);
  assert.equal((await b.post('/api/extras/mail/claim', { id: first.mails[0].id })).status, 200);
  assert.equal((await b.me()).spirit_stones, 500);
  assert.equal((await page(1)).mails.length, 11, 'once claimed it takes its place by age');
});

test('mail: sending too fast is refused with the reason and costs nothing', async () => {
  const [a, b] = [await player({ spirit_stones: 1000 }), await player()];
  const send = () => a.post('/api/extras/mail/send', { to: b.name, body: 'x', stones: 1 });
  const rs = await Promise.all(Array.from({ length: 13 }, send));
  assert.deepEqual([201, 429].map((s) => rs.filter((r) => r.status === s).length), [10, 3]);
  assert.match(rs.find((r) => r.status === 429)!.data.error, /tối đa 10 thư, hãy thử lại sau 10 phút/);
  assert.equal((await a.me()).spirit_stones, 990);
  await pool.query("update mails set created_at = created_at - interval '10 minutes' where from_name=$1", [a.name]);
  assert.equal((await send()).status, 201, 'allowed again later');
});
