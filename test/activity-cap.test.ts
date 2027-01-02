// Fishing, herb gathering and encounters share one daily cultivation cap, and encounters stop paying Linh Thạch (issue #429).
import { activityRoom } from './activity-room.ts';
import assert from 'node:assert/strict';
import { after, test, type TestContext } from 'node:test';
import { ACTIVITY_REACH, ACTIVITY_SPOTS } from '../dist-server/activity-spots.js';
import { boot } from './helpers.ts';
import { ENCOUNTER_STONE_LIMIT, activityDailyCap } from '../dist-server/rules.js';

const { player, pool, ws, close } = await boot();
after(close);
const { periodStamps } = await import('../dist-server/character.js'); // after boot(), which names the database
/** A day on which the activities paid this much already. */
const done = (gained: number) => ({ activities: { day: periodStamps().daily, gained, encounters: 0 } });

type Hero = Awaited<ReturnType<typeof player>>;
const FISH = '/api/extras/gather/fish', HERB = '/api/extras/gather/herb', ENCOUNTER = '/api/extras/cultivation/encounter';
const { worldClock } = await import('../dist-server/clock.js');
const chessTime = Date.parse('2026-12-24T13:20+07:00');
async function join(t: TestContext, a: Hero) {
  t.mock.method(worldClock, 'now', () => chessTime);
  return { ...a, ...await activityRoom(t, ws, a.token) };
}
/** One go at an activity, with its cooldown skipped. */
async function act(h: Awaited<ReturnType<typeof join>>, route: string) {
  h.standAt(route === FISH ? 'bank' : route === HERB ? 'west' : 'chess');
  await pool.query("update characters set state=state - 'cooldowns' where name=$1", [h.name]);
  const r = await h.post(route, { choice: 0 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
}
const today = async (h: Hero) => (await h.get('/api/extras/activities')).data;

test('the three activities share one cap, the last one paid in part, and still give fish and herbs after it', async (t) => {
  const cap = activityDailyCap('Khai Hồn'), a = await join(t, await player({ cultivation: 0 }, done(cap - 50)));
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
  const a = await join(t, await player({ spirit_stones: 0 }));
  for (let i = 0; i < ENCOUNTER_STONE_LIMIT; i++) assert.equal((await act(a, ENCOUNTER)).stones, 50);
  assert.equal((await today(a)).stoneLeft, 0);
  assert.equal((await act(a, ENCOUNTER)).stones, 0);
  assert.equal((await a.me()).spirit_stones, 50 * ENCOUNTER_STONE_LIMIT);
});

test('a new day starts both counts over, a new realm does not', async (t) => {
  const used = activityDailyCap('Khai Hồn');
  const a = await join(t, await player({ cultivation: 0 }, done(used - 50)));
  await act(a, ENCOUNTER);
  await pool.query("update characters set realm='Ngưng Hồn' where name=$1", [a.name]);
  assert.deepEqual(await today(a), { used, cap: activityDailyCap('Ngưng Hồn'), stoneLeft: ENCOUNTER_STONE_LIMIT - 1, stoneLimit: ENCOUNTER_STONE_LIMIT });
  await pool.query("update characters set state=jsonb_set(state, '{activities,gained}', $2) where name=$1", [a.name, JSON.stringify(activityDailyCap('Ngưng Hồn') - 30)]);
  assert.equal((await act(a, ENCOUNTER)).cultivationGain, 30, 'up to the cap of the new realm');

  await pool.query("update characters set state=jsonb_set(state, '{activities,day}', '\"2000-01-01\"') where name=$1", [a.name]);
  assert.deepEqual([(await today(a)).used, (await today(a)).stoneLeft], [0, ENCOUNTER_STONE_LIMIT]);
  assert.ok((await act(a, ENCOUNTER)).cultivationGain > 0);
});

test('activities reject offline, distant, wrong-map and downed players even with forged coordinates', async (t) => {
  t.mock.method(worldClock, 'now', () => chessTime);
  const a = await player({ cultivation: 0 });
  const routes = [[FISH, 'bank'], [HERB, 'west'], [ENCOUNTER, 'chess']];
  const refused = async (path: string, id: string) => {
    const r = await a.post(path, { ...ACTIVITY_SPOTS.find(s => s.id === id), choice: 0 });
    assert.equal(r.status, 400, path);
    assert.match(r.data.error, /đúng địa điểm/);
  };
  for (const [path, id] of routes) await refused(path, id);
  const { standAt, self } = await activityRoom(t, ws, a.token);
  const hp = self.hp;
  for (const [path, id] of routes) {
    standAt(id);
    self.x += ACTIVITY_REACH + 1;
    await refused(path, id);
    standAt(id);
    self.map = 'sect';
    await refused(path, id);
    standAt(id);
    self.hp = 0;
    await refused(path, id);
    self.hp = hp;
  }
  assert.equal((await today(a)).used, 0);
});

test('only the active encounter accepts its two choices, and rejected requests spend nothing', async (t) => {
  let time = chessTime;
  t.mock.method(worldClock, 'now', () => time);
  for (const [id, choice, stones, cultivation] of [
    ['chess', 0, 50, 150], ['chess', 1, 200, 80], ['spring', 0, 0, 120], ['spring', 1, 100, 200],
  ] as const) {
    const a = await player({ spirit_stones: 0, cultivation: 0 });
    const { standAt, self } = await activityRoom(t, ws, a.token);
    standAt(id);
    const start = chessTime + (id === 'spring' ? 120_000 : 0);
    for (time of [start + 60_000, start + 120_000]) {
      const r = await a.post(ENCOUNTER, { choice });
      assert.equal(r.status, 400);
      assert.match(r.data.error, /khép lại/);
    }
    time = start;
    for (const bad of [undefined, '0', -1, 2]) assert.equal((await a.post(ENCOUNTER, { choice: bad })).status, 400);
    self.hp = 1;
    const r = await a.post(ENCOUNTER, { choice });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual([r.data.stones, r.data.cultivationGain], [stones, cultivation]);
    if (id === 'spring' && choice === 0) assert.equal(self.hp, self.maxHp);
    assert.equal((await today(a)).stoneLeft, ENCOUNTER_STONE_LIMIT - 1);
    assert.equal((await a.post(ENCOUNTER, { choice })).status, 429);
  }
});

test('herbs regrow separately for each player and each plant, including after rejoining', async (t) => {
  const a = await player({}, { inventory: {} }), b = await player({}, { inventory: {} });
  const one = await activityRoom(t, ws, a.token), two = await activityRoom(t, ws, b.token);
  assert.equal(one.roomId, two.roomId);
  one.standAt('west');
  two.standAt('west');
  const before = Date.now();
  const results = await Promise.all([a.post(HERB), b.post(HERB)]);
  assert.deepEqual(results.map(r => r.status), [200, 200]);
  const until = (await a.me()).state.cooldowns.west;
  assert.ok(until >= before + 30_000 && until <= Date.now() + 30_000);
  await one.reconnect();
  // Expire the shared gathering delay without changing the plant's own deadline.
  const ready = () => pool.query("update characters set state=state #- '{cooldowns,herb}' where name=$1", [a.name]);
  await ready();
  assert.equal((await a.post(HERB)).status, 429);
  one.standAt('east');
  assert.equal((await a.post(HERB)).status, 200);
  await ready();
  await pool.query("update characters set state=jsonb_set(state, '{cooldowns,west}', '1') where name=$1", [a.name]);
  one.standAt('west');
  assert.equal((await a.post(HERB)).status, 200);
  assert.equal((await a.me()).state.inventory['Linh Thảo'], 3);
  assert.equal((await b.me()).state.inventory['Linh Thảo'], 1);
});

test('gathering at the plant advances chapter five and the weekly quest', async (t) => {
  const a = await player({ realm: 'Hóa Linh', layer: 7 }, {
    stats: { herbs: 5 }, story: { chapter: 5, kills: 3 }, npcTalked: ['npc-hongdiep'],
  });
  const { standAt } = await activityRoom(t, ws, a.token);
  const story = async () => (await a.get('/api/progression/story')).data;
  const weekly = async () => (await a.get('/api/extras/quests')).data.weekly.doneHerbs;
  assert.match((await story()).lack, /5\/6/);
  assert.equal(await weekly(), 0);
  standAt('south');
  assert.equal((await a.post(HERB)).status, 200);
  assert.equal((await a.post(HERB)).status, 429);
  assert.equal((await story()).claimable, true);
  assert.equal(await weekly(), 1);

  const admin = await player();
  await pool.query('update users set is_admin=true where id=$1', [(await admin.me()).user_id]);
  const completed = async () => {
    const report = await admin.get('/api/moderation/admin/retention');
    assert.equal(report.status, 200);
    return report.data.funnel.find((row: { name: string }) => row.name.startsWith('Xong chương 5:')).total;
  };
  const before = await completed();
  assert.equal((await a.post('/api/progression/story/claim')).data.nextChapter, 6);
  assert.equal(await completed(), before + 1);
  assert.equal((await a.post('/api/progression/story/claim')).status, 400);
  assert.equal(await completed(), before + 1);
});

test('the last weekly herb counts even after reaching the daily cultivation cap', async (t) => {
  const a = await player({ cultivation: 0 }, {
    ...done(activityDailyCap('Khai Hồn')),
    stats: { kills: 30, herbs: 14 },
    quests: { weekly: { stamp: periodStamps().weekly, kills: 0, herbs: 0, claimed: false } },
  });
  const { standAt, reconnect } = await activityRoom(t, ws, a.token);
  const claim = () => a.post('/api/extras/quests/claim', { kind: 'weekly' });
  assert.equal((await claim()).status, 400);
  standAt('south');
  assert.equal((await a.post(HERB)).status, 200);
  assert.equal((await a.me()).cultivation, 0);
  assert.equal((await claim()).data.reward, 500);
  await reconnect();
  assert.equal((await claim()).status, 400);
  assert.equal((await a.me()).cultivation, 1800);
});

for (const change of ['map', 'session']) test('spring water cannot follow a change of ' + change + ' during commit', async t => {
  t.mock.method(worldClock, 'now', () => chessTime + 120_000);
  const a = await player({ cultivation: 0 });
  const { self, standAt } = await activityRoom(t, ws, a.token);
  standAt('spring');
  self.hp = 10;
  self.mp = 5;
  self.lastCombatAt = Date.now() + 30_000;
  const { onlineCharacters } = await import('../dist-server/character.js');
  const id = (await a.me()).id;
  const session = onlineCharacters.get(id)!;
  const reload = session.reload;
  // The room can process a map change while the REST handler awaits the database.
  t.mock.method(session, 'reload', async () => {
    await reload();
    if (change === 'map') self.map = 'sect';
    else onlineCharacters.set(id, { ...session, sessionId: 'new-session' });
  });
  const result = await a.post(ENCOUNTER, { choice: 0 }).finally(() => onlineCharacters.set(id, session));
  assert.equal(result.status, 200);
  assert.equal(self.map, change === 'map' ? 'sect' : 'village');
  assert.equal(self.hp, 10);
  assert.ok(self.mp < self.maxMp); // Passive MP regeneration can tick during the request.
  assert.equal(result.data.heal, false);
  assert.doesNotMatch(result.data.text, /hồi đầy/);
  assert.equal((await a.me()).cultivation, 120);
  standAt('spring');
  assert.equal((await a.post(ENCOUNTER, { choice: 0 })).status, 429);
});
