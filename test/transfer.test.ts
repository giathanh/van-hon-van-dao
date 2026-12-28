// Linh Thạch leaves an account only from Trúc Cơ on or with an email, and nobody receives more than 10,000 a day by mail and trade.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { boot } from './helpers.ts';

const { pool, player, newcomer, totalStones, close } = await boot();
after(close);
const herbs = (n: number) => ({ inventory: { 'Linh Thảo': n } });
type Player = Awaited<ReturnType<typeof player>>;
const NEEDS = /Trúc Cơ hoặc gắn email/;

/** Every way to hand Linh Thạch to another player, each ready to be tried by `from`. */
const paths: Record<string, (from: Player, to: Player) => Promise<{ status: number; data: any }>> = {
  mail: (from, to) => from.post('/api/extras/mail/send', { to: to.name, body: 'quà', stones: 50 }),
  trade: async (from, to) => {
    const { data } = await to.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: from.name, price: 50 });
    return from.post('/api/economy/trade/accept', { id: data.trade.id });
  },
  market: async (from, to) => {
    const { data } = await to.post('/api/economy/market/list', { item: 'Linh Thảo', price: 50 });
    return from.post('/api/economy/market/buy', { id: data.listing.id });
  },
  auction: async (from, to) => {
    const { data } = await to.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 10 });
    return from.post('/api/economy/auction/bid', { id: data.auction.id, amount: 50 });
  },
};

for (const [name, give] of Object.entries(paths)) {
  test(`${name}: a new account is refused with the reason and keeps its Linh Thạch`, async () => {
    const [main, alt] = [await player({ spirit_stones: 0 }, herbs(5)), await newcomer({ spirit_stones: 250 })];
    const r = await give(alt, main);
    assert.equal(r.status, 403, JSON.stringify(r));
    assert.match(r.data.error, NEEDS);
    assert.deepEqual([(await alt.me()).spirit_stones, (await main.me()).spirit_stones], [250, 0]);
    assert.equal((await pool.query('select 1 from mails where from_name=$1', [alt.name])).rowCount, 0);
  });

  test(`${name}: Trúc Cơ or an email is enough`, async () => {
    const main = await player({ spirit_stones: 0 }, herbs(5));
    for (const from of [await newcomer({ spirit_stones: 250, realm: 'Trúc Cơ' }), await player({ spirit_stones: 250 })]) {
      const r = await give(from, main);
      assert.ok(r.status < 300, JSON.stringify(r));
      assert.equal((await from.me()).spirit_stones, 200);
    }
  });
}

test('a new account may still write, take a free item and link an email to start giving', async () => {
  const [a, b] = [await newcomer({ spirit_stones: 100 }), await player({}, herbs(1))];
  assert.equal((await a.post('/api/extras/mail/send', { to: b.name, body: 'chào' })).status, 201);
  const { data } = await b.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: a.name, price: 0 });
  assert.equal((await a.post('/api/economy/trade/accept', { id: data.trade.id })).status, 200);
  assert.equal((await paths.mail(a, b)).status, 403);
  assert.equal((await a.post('/api/auth/upgrade', { email: 'linked@example.test', password: 'long enough 1' })).status, 200);
  assert.equal((await paths.mail(a, b)).status, 201);
});

test('mail and trade share the daily limit of the receiver, sales do not count', async () => {
  const main = await player({ spirit_stones: 0 }, herbs(9));
  const [a, b] = [await player({ spirit_stones: 50_000 }), await player({ spirit_stones: 50_000 })];
  const mail = (from: Player, stones: number) => from.post('/api/extras/mail/send', { to: main.name, body: 'x', stones });
  const offer = async (price: number) => (await main.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: b.name, price })).data.trade.id;
  const accept = (id: string) => b.post('/api/economy/trade/accept', { id });

  assert.equal((await mail(a, 9_000)).status, 201);
  const big = await offer(2_000), small = await offer(1_000);
  const refused = await accept(big);
  assert.equal(refused.status, 400);
  assert.match(refused.data.error, /tối đa 10000 Linh Thạch mỗi ngày.*còn nhận được 1000/);
  assert.equal((await b.me()).spirit_stones, 50_000);
  assert.equal((await accept(small)).status, 200); // 950 after the tax
  assert.equal((await mail(b, 51)).status, 400);
  assert.equal((await b.me()).spirit_stones, 49_000);
  assert.equal((await mail(b, 50)).status, 201);

  const { data } = await main.post('/api/economy/market/list', { item: 'Linh Thảo', price: 20_000 });
  assert.equal((await b.post('/api/economy/market/buy', { id: data.listing.id })).status, 200);
  const { data: { auction } } = await main.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 10 });
  assert.equal((await b.post('/api/economy/auction/bid', { id: auction.id, amount: 20_000 })).status, 200);
  assert.equal((await main.post('/api/economy/auction/close', { id: auction.id })).status, 200);
  assert.equal((await main.me()).spirit_stones, 950 + 19_000 + 19_000);

  // Everything already sent can be claimed, and the next day starts over.
  for (const m of (await main.get('/api/extras/mail')).data.mails) assert.equal((await main.post('/api/extras/mail/claim', { id: m.id })).status, 200);
  assert.equal((await main.me()).spirit_stones, 38_950 + 9_050);
  await pool.query(`update characters set state = jsonb_set(state, '{received,day}', '"2000-01-01"') where name=$1`, [main.name]);
  assert.equal((await mail(b, 100)).status, 201);
});

test('parallel senders cannot push the receiver over the limit', async () => {
  const main = await player({ spirit_stones: 0 });
  const senders = await Promise.all([1, 2, 3, 4].map(() => player({ spirit_stones: 5_000 })));
  const before = await totalStones();
  const rs = await Promise.all(senders.map((s) => s.post('/api/extras/mail/send', { to: main.name, body: 'x', stones: 4_000 })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 201, 400, 400]);
  assert.equal(await totalStones(), before - 8_000);
});

test('a private offer nobody could accept is refused and the item stays', async () => {
  const [a, b] = [await player({}, herbs(1)), await player()];
  assert.equal((await a.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: b.name, price: 20_000 })).status, 400);
  assert.equal((await a.me()).state.inventory['Linh Thảo'], 1);
});
