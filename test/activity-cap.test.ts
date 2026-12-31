// Fishing, herb gathering and encounters share one daily cultivation cap, and encounters stop paying Linh Thạch (issue #429).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { boot } from './helpers.ts';
import { ENCOUNTER_STONE_LIMIT, activityDailyCap } from '../dist-server/rules.js';

const { player, pool, close } = await boot();
after(close);
const { periodStamps } = await import('../dist-server/character.js'); // after boot(), which names the database
/** A day on which the activities paid this much already. */
const done = (gained: number) => ({ activities: { day: periodStamps().daily, gained, encounters: 0 } });

type Hero = Awaited<ReturnType<typeof player>>;
const FISH = '/api/extras/gather/fish', HERB = '/api/extras/gather/herb', ENCOUNTER = '/api/extras/cultivation/encounter';
/** One go at an activity, with its cooldown skipped. */
async function act(h: Hero, route: string) {
  await pool.query("update characters set state=state - 'cooldowns' where name=$1", [h.name]);
  const r = await h.post(route);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
const today = async (h: Hero) => (await h.get('/api/extras/activities')).data;

test('the three activities share one cap, the last one paid in part, and still give fish and herbs after it', async () => {
  const cap = activityDailyCap('Ngưng Khí'), a = await player({ cultivation: 0 }, done(cap - 50));
  assert.equal(cap, 6000);
  const first = await act(a, HERB); // at least 12, so the encounter that follows gets only what is left
  const second = await act(a, ENCOUNTER); // at least 80
  assert.equal(second.cultivationGain, 50 - first.cultivationGain);
  assert.equal((await act(a, FISH)).cultivationGain, 0);
  assert.equal((await act(a, HERB)).cultivationGain, 0);
  assert.equal((await act(a, ENCOUNTER)).cultivationGain, 0);
  const me = await a.me();
  assert.equal(me.cultivation, 50);
  assert.deepEqual([me.state.inventory['Linh Ngư'], me.state.inventory['Linh Thảo']], [1, 2]);
  assert.deepEqual([(await today(a)).used, (await today(a)).cap], [cap, cap]);
});

test('only the first encounters of the day pay Linh Thạch', async (t) => {
  t.mock.method(Math, 'random', () => 0); // always the one that pays 50
  const a = await player({ spirit_stones: 0 });
  for (let i = 0; i < ENCOUNTER_STONE_LIMIT; i++) assert.equal((await act(a, ENCOUNTER)).stones, 50);
  assert.equal((await today(a)).stoneLeft, 0);
  assert.equal((await act(a, ENCOUNTER)).stones, 0);
  assert.equal((await a.me()).spirit_stones, 50 * ENCOUNTER_STONE_LIMIT);
});

test('a new day starts both counts over, a new realm does not', async () => {
  const used = activityDailyCap('Ngưng Khí');
  const a = await player({ cultivation: 0 }, done(used - 50));
  await act(a, ENCOUNTER);
  await pool.query("update characters set realm='Trúc Cơ' where name=$1", [a.name]);
  assert.deepEqual(await today(a), { used, cap: activityDailyCap('Trúc Cơ'), stoneLeft: ENCOUNTER_STONE_LIMIT - 1, stoneLimit: ENCOUNTER_STONE_LIMIT });
  await pool.query("update characters set state=jsonb_set(state, '{activities,gained}', $2) where name=$1", [a.name, JSON.stringify(activityDailyCap('Trúc Cơ') - 30)]);
  assert.equal((await act(a, ENCOUNTER)).cultivationGain, 30, 'up to the cap of the new realm');

  await pool.query("update characters set state=jsonb_set(state, '{activities,day}', '\"2000-01-01\"') where name=$1", [a.name]);
  assert.deepEqual([(await today(a)).used, (await today(a)).stoneLeft], [0, ENCOUNTER_STONE_LIMIT]);
  assert.ok((await act(a, ENCOUNTER)).cultivationGain > 0);
});
