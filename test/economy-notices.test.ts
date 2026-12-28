import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

const { ws, player, pool, close } = await boot();
after(close);

type Notice = { id: string; text: string };
const item = 'Linh Thảo';
const seller = () => player({}, { inventory: { [item]: 3 } });
const pending = async (id: string): Promise<Notice[]> => (await pool.query(
  'select id::text, text from economy_notices n where character_id=$1 order by n.id', [id])).rows;

function listen(room: Room) {
  const batches: Notice[][] = [];
  room.onMessage('*', () => {});
  room.onMessage('economyNotices', (batch: Notice[]) => batches.push(batch));
  return {
    room, batches,
    receive: (index = 0) => waitFor(() => batches[index], 'economy notices'),
    ack: (batch: Notice[]) => room.send('ackEconomyNotices', batch.map(n => n.id)),
  };
}
const join = async (token: string) => listen(await new Client(ws).joinOrCreate('world', { token }));

test('competing buyers trigger one private sale notice, replayed until the seller acknowledges it', async () => {
  const a = await seller(), b = await player({ spirit_stones: 500 });
  const sellerId = (await a.me()).id;
  const online = await join(a.token), buyer = await join(b.token);
  const { data: { listing } } = await a.post('/api/economy/market/list', { item, price: 100 });
  const buy = () => b.post('/api/economy/market/buy', { id: listing.id });
  assert.deepEqual((await Promise.all([buy(), buy()])).map(r => r.status).sort(), [200, 404]);
  const sale = await online.receive();
  assert.equal(sale.length, 1);
  assert.match(sale[0].text, /Linh Thảo.*chợ.*95 Linh Thạch/);
  assert.match(sale[0].id, /^\d+$/);
  assert.deepEqual(await pending(sellerId), sale);
  buyer.ack(sale);
  online.room.send('ackEconomyNotices', ['invalid']);
  const token = online.room.reconnectionToken;
  online.room.reconnection.enabled = false;
  await online.room.leave(false);
  const back = listen(await new Client(ws).reconnect(token));
  assert.deepEqual(await back.receive(), sale);
  back.ack(sale);
  back.ack(sale);
  await waitFor(async () => !(await pending(sellerId)).length, 'sale acknowledged');
  assert.deepEqual(buyer.batches, []);
  assert.deepEqual(online.batches, [sale]);
  await Promise.all([back.room.leave(), buyer.room.leave()]);

  const { data: { trade } } = await a.post('/api/economy/trade/offer', { item, to: b.name, price: 50 });
  assert.equal((await b.post('/api/economy/trade/accept', { id: trade.id })).status, 200);
  const next = await join(a.token);
  const direct = await next.receive();
  assert.equal(direct.length, 1);
  assert.match(direct[0].text, /giao dịch riêng.*Linh Thảo.*47 Linh Thạch/);
  assert.notEqual(direct[0].id, sale[0].id);
  next.ack(direct);
  await waitFor(async () => !(await pending(sellerId)).length, 'direct sale acknowledged');
  await next.room.leave();
});

test('only another successful bidder triggers a refund notice, expiry automatically notifies both parties', async () => {
  const a = await seller(), b = await player({ spirit_stones: 500 }), c = await player({ spirit_stones: 500 });
  const bidderId = (await b.me()).id;
  const { data: { auction } } = await a.post('/api/economy/auction/create', { item, startPrice: 10 });
  const bid = (who: typeof b, amount: number) => who.post('/api/economy/auction/bid', { id: auction.id, amount });
  assert.equal((await bid(b, 30)).status, 200);
  assert.equal((await bid(b, 40)).status, 200);
  assert.equal((await bid(c, 600)).status, 400);
  assert.deepEqual(await pending(bidderId), []);
  assert.equal((await bid(c, 100)).status, 200);
  const bidder = await join(b.token);
  const refund = await bidder.receive();
  assert.equal(refund.length, 1);
  assert.match(refund[0].text, /cao hơn.*Linh Thảo.*hoàn 40 Linh Thạch/);
  bidder.ack(refund);

  const owner = await join(a.token), winner = await join(c.token);
  await pool.query("update auctions set ends_at=now() - interval '1 minute' where id=$1", [auction.id]);
  const [sold, won] = await Promise.all([owner.receive(), winner.receive()]);
  assert.match(sold[0].text, /Linh Thảo.*đấu giá.*95 Linh Thạch/);
  assert.match(won[0].text, /thắng đấu giá Linh Thảo.*100 Linh Thạch/);
  assert.equal((await a.post('/api/economy/auction/close', { id: auction.id })).status, 404);
  assert.deepEqual(await pending((await a.me()).id), [sold[0]]);
  assert.deepEqual(await pending((await c.me()).id), [won[0]]);
  assert.deepEqual(await pending(bidderId), []);
  await Promise.all([owner.room.leave(), winner.room.leave(), bidder.room.leave()]);
});

test('offline backlog is delivered in numeric order in bounded batches, including bigint IDs beyond JS precision', async () => {
  const a = await seller(), id = (await a.me()).id;
  await pool.query('alter table economy_notices alter column id restart with 9999999999999998');
  await pool.query("insert into economy_notices(character_id,text) select $1, 'Giao dịch ' || n from generate_series(1,23) n", [id]);
  const online = await join(a.token);
  const first = await online.receive();
  assert.equal(first.length, 20);
  online.ack(first);
  const last = await online.receive(1);
  assert.equal(last.length, 3);
  assert.deepEqual([...first, ...last].map(n => n.id), Array.from({ length: 23 }, (_, i) => String(9999999999999998n + BigInt(i))));
  online.ack(last);
  await waitFor(async () => !(await pending(id)).length, 'last batch acknowledged');
  await online.room.leave();
});
