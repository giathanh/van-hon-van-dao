import { activityRoom } from './activity-room.ts';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';
import { tribulationNeed } from '../dist-server/rules.js';
import { dailyReward, weeklyReward, dailyQuests, type DailyQuest, type DailyId } from '../dist-server/daily-quests.js';
import { REALMS } from '../dist-server/stats.js';
import { MONSTERS } from '../dist-server/world.js';

const { player, pool, ws, close } = await boot();
after(close);
const { periodStamps } = await import('../dist-server/character.js');
const stamp = periodStamps().daily;
const route = '/api/extras/quests';

test('three distinct tasks rotate at Vietnam midnight for every realm, with the same total budget', () => {
  const midnight = Date.parse('2027-01-01T00:00:00+07:00');
  for (const realm of REALMS) {
    let previous: string[] = [];
    const seen = new Set<string>();
    for (let day = -1; day < 10; day++) {
      const date = periodStamps(midnight + (day < 0 ? -1 : day * 86400_000)).daily;
      const tasks = dailyQuests(date, realm);
      const ids = tasks.map(t => t.id).sort();
      assert.equal(new Set(ids).size, 3);
      assert.notDeepEqual(ids, previous);
      assert.equal(tasks.reduce((sum, t) => sum + t.reward, 0), 100);
      for (const task of tasks) {
        seen.add(task.id);
        if (task.id === 'hunt') {
          assert.ok(MONSTERS.some(m => m.map === task.map && !m.boss));
          if (realm === REALMS[0]) assert.equal(task.map, 'village');
        }
      }
      previous = ids;
    }
    assert.equal(seen.size, 5);
  }
});

test('a legacy payout blocks new claims until rollover, then a breakthrough preserves the assignment', async () => {
  const a = await player({}, { quests: { daily: { stamp, claimed: true } } });
  const read = async (): Promise<DailyQuest[]> => (await a.get(route)).data.daily;
  const old = await read();
  assert.ok(old.every(t => t.claimed));
  assert.equal((await a.post(route + '/claim', { kind: 'daily', id: old[0].id, stamp })).status, 400);
  await pool.query("update characters set state=jsonb_set(state, '{quests,daily,stamp}', '\"2000-01-01\"') where name=$1", [a.name]);
  const fresh = await read();
  assert.ok(fresh.every(t => !t.claimed && !t.done));
  await pool.query('update characters set realm=$1 where name=$2', [REALMS[4], a.name]);
  assert.deepEqual(await read(), fresh.map(t => ({ ...t, ...dailyReward(REALMS[4], t.reward) })));
  assert.deepEqual((await a.me()).state.quests.daily.tasks, dailyQuests(stamp, REALMS[0]));
});

test('daily and weekly cultivation stay in range at every realm', () => {
  for (const [rank, realm] of REALMS.entries()) {
    const need = tribulationNeed(rank);
    const awards = dailyQuests(stamp, realm).map(t => dailyReward(realm, t.reward));
    const day = awards.reduce((sum, x) => sum + x.cultivationGain, 0) / need;
    const week = weeklyReward(realm).cultivationGain / need;
    assert.ok(day >= 0.01 && day <= 0.02, realm);
    assert.ok(week >= 0.03 && week <= 0.05, realm);
    assert.equal(awards.reduce((sum, x) => sum + x.reward, 0), 100 + 3 * rank);
  }
});

// Seed a specific rotation so every activity is exercised regardless of the test date.
function rotation(first: DailyId) {
  for (let i = 1; i <= 5; i++) {
    const tasks = dailyQuests(`2026-01-0${i}`, REALMS[0]);
    if (tasks[0].id === first) return { daily: { stamp, tasks } };
  }
  throw new Error('Missing rotation');
}

test('only successful fishing, sowing and crafting advance the assigned counters', async (t) => {
  const a = await player({}, { quests: rotation('fish'), inventory: { 'Linh Thảo': 3 } });
  const progress = async () => (await a.get(route)).data.daily.map((t: DailyQuest) => t.done);
  const fisher = await activityRoom(t, ws, a.token);
  fisher.standAt('bank');
  assert.equal((await a.post('/api/extras/gather/fish')).status, 200);
  assert.equal((await a.post('/api/extras/gather/fish')).status, 429);
  assert.equal((await a.post('/api/life/cave/plant')).status, 200);
  assert.equal((await a.post('/api/life/alchemy/craft', { pill: 'Trúc Cơ Đan' })).status, 400);
  assert.deepEqual(await progress(), [1, 1, 0]);
  assert.equal((await a.post('/api/farm/plant', { crop: 'Rau Cải' })).status, 200);
  assert.equal((await a.post('/api/life/alchemy/craft', { pill: 'Ngưng Khí Đan' })).status, 200);
  assert.deepEqual(await progress(), [1, 2, 1]);
});

test('sowing the whole herb garden counts every plot toward the daily quest', async () => {
  const a = await player({}, { quests: rotation('fish') });
  assert.equal((await a.post('/api/life/cave/plant', { all: true })).status, 200);
  assert.deepEqual((await a.get(route)).data.daily.map((t: DailyQuest) => t.done), [0, 2, 0]);
});

test('room flush counts a regional kill and dungeon entry once, even after changing maps', async () => {
  const a = await player({ x: 569, y: 817, realm: 'Thiên Tượng', layer: 7 }, { quests: rotation('dungeon') });
  const room = await new Client(ws).joinOrCreate('world', { token: a.token });
  try {
    for (const type of ['chat', 'chatContacts', 'gain', 'result', 'syncState', 'toast', 'vfx']) room.onMessage(type, () => {});
    const self = () => room.state?.players?.get(room.sessionId);
    await waitFor(self, 'join');
    room.send('skill', 'normal');
    await waitFor(() => self().kills === 1, 'village kill');
    room.send('dungeon', 'enter');
    await waitFor(() => self().map.startsWith('bicanh:'), 'entry');
    for (let i = 0; i < 2; i++) {
      const tasks: DailyQuest[] = (await a.get(route)).data.daily;
      assert.deepEqual(tasks.map(t => t.done), [1, 1, 0]);
    }
  } finally { await room.leave(); }
});

test('the last catch unlocks a single daily payout after reconnecting', async t => {
  const quests = rotation('fish');
  const task = quests.daily.tasks[0];
  task.done = task.goal - 1;
  const a = await player({}, { quests });
  const fisher = await activityRoom(t, ws, a.token);
  const claim = () => a.post(route + '/claim', { kind: 'daily', id: task.id, stamp });
  assert.equal((await claim()).status, 400);
  fisher.standAt('bank');
  assert.equal((await a.post('/api/extras/gather/fish')).status, 200);
  await fisher.reconnect();
  assert.equal((await claim()).data.reward, task.reward);
  assert.equal((await claim()).status, 400);
});
