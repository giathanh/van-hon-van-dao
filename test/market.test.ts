import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { boot } from './helpers.ts';

const { pool, player, close } = await boot();
after(close);
const market = '/api/economy/market';
const item = 'Linh Thảo';
const trader = (n: number, stones = 0) => player({ spirit_stones: stones }, { inventory: { [item]: n } });

test('competing partial purchases only charge for available units, cancellation returns the rest', async () => {
  const seller = await trader(7), a = await trader(0, 400), b = await trader(0, 400);
  const { data: { listing } } = await seller.post(market + '/list', { item, quantity: 5, price: 100 });
  assert.equal((await seller.me()).state.inventory[item], 2);
  const id = listing.id;
  const results = await Promise.all([a, b].map(buyer => buyer.post(market + '/buy', { id, quantity: 3 })));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const accounts = await Promise.all([a.me(), b.me()]);
  for (const [index, c] of accounts.entries()) {
    assert.deepEqual([c.state.inventory[item], c.spirit_stones], results[index].status === 200 ? [3, 100] : [0, 400]);
  }
  const { listings, prices } = (await a.get(market)).data;
  assert.equal(listings[0].quantity, 2);
  assert.deepEqual(prices[item], [100]);
  assert.equal((await seller.post(market + '/cancel', { id })).status, 200);
  assert.equal((await seller.post(market + '/cancel', { id })).status, 404);
  assert.equal((await b.post(market + '/buy', { id })).status, 404);
  const c = await seller.me();
  assert.deepEqual([c.state.inventory[item], c.spirit_stones], [4, 285]);
});

test('two buyers can finish one lot and the latest five sale prices are per unit, newest first', async () => {
  const seller = await trader(9), a = await trader(0, 500), b = await trader(0, 500);
  const { data: { listing } } = await seller.post(market + '/list', { item, quantity: 4, price: 20 });
  const purchases = await Promise.all([a, b].map(buyer => buyer.post(market + '/buy', { id: listing.id, quantity: 2 })));
  assert.deepEqual(purchases.map(r => r.status), [200, 200]);
  assert.equal((await seller.me()).spirit_stones, 76);
  assert.equal((await seller.post(market + '/cancel', { id: listing.id })).status, 404);
  for (const price of [30, 40, 50, 60]) {
    const { data } = await seller.post(market + '/list', { item, price });
    assert.equal((await a.post(market + '/buy', { id: data.listing.id })).status, 200);
  }
  const { listings, prices } = (await b.get(market)).data;
  assert.deepEqual(listings, []);
  assert.deepEqual(prices[item], [60, 50, 40, 30, 20]);
});

test('invalid quantities, excessive totals and insufficient funds do not move items or change price history', async () => {
  const seller = await trader(5), buyer = await trader(0, 20);
  const before = (await buyer.get(market)).data.prices;
  for (const quantity of [0, -1, null, '1', 1.5, 6, 1_000_000_001]) {
    assert.equal((await seller.post(market + '/list', { item, price: 20, quantity })).status, 400);
  }
  assert.equal((await seller.post(market + '/list', { item, price: 1_000_000_000, quantity: 5 })).status, 400);
  assert.equal((await seller.me()).state.inventory[item], 5);
  const { data: { listing } } = await seller.post(market + '/list', { item, price: 20, quantity: 5 });
  for (const quantity of [0, -1, null, '1', 1.5, 2, 1_000_000_001]) {
    assert.equal((await buyer.post(market + '/buy', { id: listing.id, quantity })).status, 400);
  }
  const { listings, prices } = (await buyer.get(market)).data;
  assert.equal(listings[0].quantity, 5);
  assert.deepEqual(prices, before);
  assert.equal((await buyer.me()).spirit_stones, 20);
  assert.equal((await seller.post(market + '/cancel', { id: listing.id })).status, 200);
});

test('old listings default to one item on purchase or cancellation', async () => {
  const seller = await trader(0), buyer = await trader(0, 100);
  const { rows } = await pool.query(`insert into market_listings(seller_character_id,item_name,price)
    values ($1,$2,10), ($1,$2,10) returning id`, [(await seller.me()).id, item]);
  assert.equal((await seller.post(market + '/cancel', { id: rows[0].id })).status, 200);
  assert.equal((await buyer.post(market + '/buy', { id: rows[1].id })).status, 200);
  assert.equal((await seller.me()).state.inventory[item], 1);
  assert.equal((await buyer.me()).state.inventory[item], 1);
});

test('search, category and price order apply before the market cutoff', async () => {
  const seller = await trader(0), buyer = await trader(0);
  const id = (await seller.me()).id;
  await pool.query(`insert into market_listings(seller_character_id,item_name,price)
    values ($1, 'Ngưng Khí Đan', 9), ($1, 'Trúc Cơ Đan', 5), ($1, 'Xích Sa Binh', 1)`, [id]);
  await pool.query(`insert into market_listings(seller_character_id,item_name,price)
    select $1, 'Linh Thảo', n from generate_series(20,139) n`, [id]);
  const results = async (query: string) => (await buyer.get(market + '?' + query)).data.listings;
  assert.deepEqual((await results('search=DAN&category=Đan+dược&sort=asc')).map((l: any) => l.price), [5, 9]);
  assert.deepEqual(await results('search=Đan&category=Trang+bị'), []);
  assert.equal((await results('sort=asc'))[0].item_name, 'Xích Sa Binh');
  assert.equal((await results('category=Nguyên+liệu&sort=desc'))[0].price, 139);
});
