// /metrics: closed without the token, counts API calls and save failures, and Linh Thạch created or destroyed.
import assert from 'node:assert';
import { after, test } from 'node:test';
import { boot, waitFor } from './helpers.ts';

const TOKEN = 'test-only-metrics-token-0123456789abcdef';
const { port, pool, player, ws, close } = await boot();
after(close);

const metrics = async (auth?: string) => {
  const r = await fetch(`http://127.0.0.1:${port}/metrics`, { headers: auth ? { authorization: auth } : {} });
  return { status: r.status, data: await r.json() as any };
};
const read = async () => (await metrics('Bearer ' + TOKEN)).data;

test('metrics', async (t) => {
  await t.test('off without METRICS_TOKEN, closed to a wrong one', async () => {
    delete process.env.METRICS_TOKEN;
    assert.equal((await metrics('Bearer ' + TOKEN)).status, 404);
    process.env.METRICS_TOKEN = TOKEN;
    assert.equal((await metrics()).status, 401);
    assert.equal((await metrics('Bearer wrong')).status, 401);
    assert.equal((await metrics('Bearer ' + TOKEN)).status, 200);
  });

  await t.test('transfers are neither created nor spent, tax and sinks are', async () => {
    const seller = await player({ spirit_stones: 1000 });
    const buyer = await player({ spirit_stones: 1000 });
    const before = await read();
    const today = () => read().then((m) => m.days[0]);

    // Mail: stones wait in the mail, then move to the receiver.
    const sent = await seller.post('/api/extras/mail/send', { to: buyer.name, body: 'quà', spiritStones: 100 });
    assert.equal(sent.status, 201, JSON.stringify(sent.data));
    let now = await read();
    assert.equal(now.stonesTotal, before.stonesTotal);
    await buyer.post('/api/extras/mail/claim', { id: sent.data.mail.id });
    now = await read();
    assert.equal(now.stonesTotal, before.stonesTotal);
    assert.equal((await today()).stonesCreated, before.days[0].stonesCreated);
    assert.equal((await today()).stonesSpent, before.days[0].stonesSpent);

    // Auction: the bid is held, and only the tax disappears when it settles.
    await pool.query(`update characters set state = jsonb_set(state, '{inventory}', '{"Linh Thảo": 1}') where name = $1`, [seller.name]);
    const made = await seller.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 100 });
    assert.equal(made.status, 201, JSON.stringify(made.data));
    assert.equal((await buyer.post('/api/economy/auction/bid', { id: made.data.auction.id, amount: 200 })).status, 200);
    assert.equal((await read()).stonesTotal, before.stonesTotal);
    assert.equal((await seller.post('/api/economy/auction/close', { id: made.data.auction.id })).status, 200);
    const tax = before.stonesTotal - (await read()).stonesTotal;
    assert.ok(tax > 0);
    assert.equal((await today()).stonesSpent, before.days[0].stonesSpent + tax);
    assert.equal((await today()).stonesCreated, before.days[0].stonesCreated);

    // A reward creates stones.
    await pool.query('update characters set spirit_stones = spirit_stones + 70 where name = $1', [buyer.name]);
    assert.equal((await today()).stonesCreated, before.days[0].stonesCreated + 70);
  });

  await t.test('finished days are folded and still reported', async () => {
    await pool.query("insert into stone_flow values ('2020-01-01', 1, 30), ('2020-01-01', 2, -5)");
    for (let i = 0; i < 2; i++) {
      const old = (await read()).days.find((d: any) => d.day === '2020-01-01');
      assert.deepEqual([old.stonesCreated, old.stonesSpent], [30, 5]);
    }
    assert.equal((await pool.query("select 1 from stone_flow where day = '2020-01-01'")).rowCount, 0);
  });

  await t.test('online players, API time and save failures, without personal data', async () => {
    const hero = await player();
    const { Client } = await import('@colyseus/sdk');
    const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
    for (const type of ['vfx', 'toast', 'result', 'chat', 'syncState']) room.onMessage(type, () => {});
    await waitFor(async () => (await read()).online === 1, 'one player online');

    // Every write to this character now fails, so leaving cannot save it.
    await pool.query(`alter table characters add constraint broken check (name <> '${hero.name}') not valid`);
    await room.leave();
    await waitFor(async () => (await read()).days[0].saveErrors >= 1, 'save error counted');
    await pool.query('alter table characters drop constraint broken');

    const report = await read();
    const day = report.days[0];
    assert.equal(report.online, 0);
    assert.ok(day.peakOnline >= 1 && day.apiRequests > 0 && day.apiMaxMs >= day.apiAvgMs);
    const text = JSON.stringify(report);
    assert.ok(!text.includes(hero.name) && !text.includes(hero.token) && !text.includes('@'));
  });
});
