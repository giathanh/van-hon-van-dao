// Cultivation from pills is capped per day at a tenth of what the next tribulation needs (issues #201 and #428).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { boot } from './helpers.ts';
import { pillDailyCap } from '../dist-server/rules.js';

const { player, pool, close } = await boot();
after(close);
const { periodStamps } = await import('../dist-server/character.js'); // after boot(), which names the database
/** A day on which this much came from pills already. */
const taken = (gained: number) => ({ day: periodStamps().daily, gained });

type Hero = Awaited<ReturnType<typeof player>>;
const use = (a: Hero, pill: string) => a.post('/api/life/alchemy/use', { pill });
const gain = async (a: Hero) => (await a.get('/api/life/alchemy/recipes')).data.pillGain;
const bag = { 'Ngưng Khí Đan': 50, 'Trúc Cơ Đan': 50, 'Kết Đan Hoàn': 50, 'Nguyên Anh Đan': 71 };

test('the cap is a tenth of the next tribulation', () => {
  assert.deepEqual(['Ngưng Khí', 'Trúc Cơ', 'Hóa Thần'].map(pillDailyCap), [6000, 9500, 20_000]);
});

test('a pill over the daily cap is refused and kept, one that just fits is not', async () => {
  const a = await player({ cultivation: 0 }, { inventory: bag, pills: taken(5750) });
  assert.deepEqual(await gain(a), { used: 5750, cap: 6000 });
  const strong = await use(a, 'Nguyên Anh Đan');
  assert.equal(strong.status, 400);
  assert.match(strong.data.error, /chỉ còn nhận được 250 tu vi từ đan, viên này cho 1\.200/);
  assert.equal((await use(a, 'Trúc Cơ Đan')).status, 200);
  const over = await use(a, 'Trúc Cơ Đan');
  assert.equal(over.status, 400);
  assert.match(over.data.error, /chỉ còn nhận được 50 tu vi/);
  // Two presses at once for the last 50: the row lock lets one through.
  const both = await Promise.all([use(a, 'Ngưng Khí Đan'), use(a, 'Ngưng Khí Đan')]);
  assert.deepEqual(both.map(r => r.status).sort(), [200, 400]);
  assert.match(both.find(r => r.status === 400)!.data.error, /đã nhận đủ 6\.000 tu vi/);
  const c = await a.me();
  assert.equal(c.cultivation, 250);
  assert.deepEqual(c.state.inventory, { ...bag, 'Trúc Cơ Đan': 49, 'Ngưng Khí Đan': 49 });
  assert.deepEqual(await gain(a), { used: 6000, cap: 6000 });
});

test('a breakthrough in the middle of the day keeps the total, the next day starts again', async () => {
  const a = await player({ layer: 15, cultivation: 59_800 }, { inventory: bag, daoTam: 30, pills: taken(5800) });
  assert.equal((await use(a, 'Trúc Cơ Đan')).status, 200);
  const random = Math.random;
  Math.random = () => 0; // the server runs in this process: force a success
  const up = await a.post('/api/progression/tribulation').finally(() => { Math.random = random; });
  assert.deepEqual([up.data.success, up.data.realm], [true, 'Trúc Cơ']);
  assert.deepEqual(await gain(a), { used: 6000, cap: 9500 });
  for (let i = 0; i < 7; i++) assert.equal((await use(a, 'Kết Đan Hoàn')).status, 200, 'the difference of 3.500');
  assert.equal((await use(a, 'Ngưng Khí Đan')).status, 400);
  assert.equal((await a.me()).state.pills.gained, 9500);

  await pool.query("update characters set state=jsonb_set(state, '{pills,day}', '\"2000-01-01\"') where name=$1", [a.name]);
  assert.deepEqual(await gain(a), { used: 0, cap: 9500 });
  assert.equal((await use(a, 'Kết Đan Hoàn')).status, 200);
});

test('a bag full of pills no longer buys realms, and an existing character loses nothing', async () => {
  const a = await player({ realm: 'Không Linh', layer: 1, cultivation: 1234 }, { inventory: bag });
  await gain(a);
  const c = await a.me();
  assert.deepEqual([c.realm, c.cultivation, c.state.inventory], ['Không Linh', 1234, bag]);

  const b = await player({ layer: 15, cultivation: 0 }, { inventory: bag });
  const random = Math.random;
  Math.random = () => 0;
  try {
    for (let i = 0; i < 30; i++) {
      for (const pill of Object.keys(bag)) await use(b, pill);
      await b.post('/api/progression/tribulation');
    }
  } finally { Math.random = random; }
  assert.equal((await b.me()).realm, 'Ngưng Khí');
});
