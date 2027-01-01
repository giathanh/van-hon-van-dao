import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { simulateSects } from '../design/mo-phong-tong-mon.ts';
import { SECTS, sectRank } from '../dist-server/sects.js';
import { derivedStats } from '../dist-server/stats.js';
import { boot, waitFor } from './helpers.ts';

const { player, close, ws } = await boot();
after(close);
const task = '/api/social/sect/task', join = '/api/social/sect/join';

test('each sect accepts its own supplies and the shared herbs for identical rewards', async () => {
  const supplies = [['Thú Cốt', 3], ['Rau Cải', 5], ['Lúa', 3], ['Bắp', 2], ['Sữa Bò', 1],
    ['Trứng Gà', 2], ['Cà Rốt', 3], ['Linh Ngư', 2], ['Sữa Dê', 1]] as const;
  for (const [i, school] of SECTS.entries()) {
    const [item, amount] = supplies[i];
    const a = await player({ spirit_stones: 0 }, { inventory: { [item]: amount, 'Linh Thảo': 2 } });
    assert.equal((await a.post(task, { school })).status, 400);
    assert.equal((await a.post(join, { sect: school })).status, 200);
    const first = await a.post(task, { school, item: 'Linh Thảo', amount: 0, reward: 999, contribution: 999 });
    assert.deepEqual(first.data, { contribution: 20, rank: 'Ngoại môn', spiritStones: 25 }, school);
    assert.deepEqual((await a.me()).state.inventory, { [item]: 0, 'Linh Thảo': 2 });
    assert.equal((await a.post(task, { school })).status, 400);
    assert.deepEqual((await a.post(task)).data, { contribution: 40, rank: 'Nội môn', spiritStones: 50 });
    const { state, spirit_stones } = await a.me();
    assert.deepEqual(state.inventory, { [item]: 0, 'Linh Thảo': 0 });
    assert.deepEqual([state.sectTasks.count, state.sectContribution, spirit_stones], [2, 40, 50]);
  }
});

test('invalid, stale and underfunded tasks leave the balance and inventory intact', async () => {
  const inventory = { 'Thú Cốt': 3, 'Rau Cải': 4, 'Linh Thảo': 1 };
  const a = await player({ spirit_stones: 10 }, { sect: SECTS[0], sectContribution: 100, inventory });
  assert.equal((await a.post(join, { sect: SECTS[1] })).status, 200);
  for (const school of [SECTS[0], SECTS[1], 'constructor', '__proto__', null, [SECTS[1]], {}]) {
    assert.equal((await a.post(task, { school })).status, 400);
  }
  assert.equal((await a.post(task)).status, 400);
  const { state, spirit_stones } = await a.me();
  assert.deepEqual(state.inventory, inventory);
  assert.deepEqual([state.sect, state.sectContribution, state.sectTasks?.count ?? 0, spirit_stones], [SECTS[1], 0, 0, 10]);
});

test('both tasks share twenty slots across sects and concurrent submissions, reset on a new day', async () => {
  const a = await player({ spirit_stones: 0 }, {
    sect: SECTS[0], inventory: { 'Thú Cốt': 3, 'Linh Thảo': 40, 'Rau Cải': 5 },
    sectTasks: { day: '2000-01-01', count: 20 },
  });
  assert.equal((await a.post(task, { school: SECTS[0] })).status, 200);
  assert.equal((await a.me()).state.sectTasks.count, 1);
  for (let i = 0; i < 18; i++) assert.equal((await a.post(task)).status, 200);
  assert.equal((await a.post(join, { sect: SECTS[1] })).status, 200);
  const [herbs, supplies] = await Promise.all([a.post(task), a.post(task, { school: SECTS[1] })]);
  assert.deepEqual([herbs.status, supplies.status].sort(), [200, 400]);
  const { state, spirit_stones } = await a.me();
  assert.deepEqual([state.sectTasks.count, state.sectContribution, spirit_stones], [20, 20, 500]);
  assert.deepEqual(state.inventory, { 'Thú Cốt': 0, 'Linh Thảo': herbs.status === 200 ? 2 : 4, 'Rau Cải': supplies.status === 200 ? 0 : 5 });
});

test('renaming preserves rank and online stats reload on promotion and switching', async (t) => {
  const a = await player({}, { equipment: {}, sect: 'Luyện Hồn Tông', sectContribution: 80, inventory: { 'Linh Thảo': 6 } });
  const room = await new Client(ws).joinOrCreate('world', { token: a.token });
  t.after(async () => { await room.leave(); });
  for (const type of ['chat', 'toast', 'syncState', 'vfx', 'chatContacts']) room.onMessage(type, () => {});
  const self = await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  const stats = (bonus: number, hp: number, mp: number) =>
    waitFor(() => self.bonus === bonus && self.maxHp === hp && self.maxMp === mp, 'sect stats ' + [bonus, hp, mp]);
  await stats(0, 120, 96);
  assert.deepEqual((await a.post(join, { sect: SECTS[8] })).data, { sect: SECTS[8], contribution: 80 });
  assert.equal((await a.post(task)).data.rank, 'Chân truyền');
  await stats(0, 120, 112);
  assert.deepEqual((await a.post(join, { sect: SECTS[4] })).data, { sect: SECTS[4], contribution: 0 });
  await stats(0, 120, 80);
  assert.equal((await a.post(task)).data.rank, 'Ngoại môn');
  assert.equal((await a.post(task)).data.rank, 'Nội môn');
  await stats(1, 132, 84);
});

test('rank thresholds apply the agreed point allocation for all nine sects', () => {
  const points = [[4,0,0], [3,1,0], [2,2,0], [2,0,2], [1,2,1], [0,4,0], [0,2,2], [1,0,3], [0,0,4]];
  for (const [credit, tier, rank] of [[39, 0, 'Ngoại môn'], [40, 1, 'Nội môn'], [99, 1, 'Nội môn'], [100, 2, 'Chân truyền']] as const) {
    assert.equal(sectRank(credit), rank);
    for (const [i, sect] of SECTS.entries()) {
      const [atk, hp, mp] = points[i];
      const stats = derivedStats('Ngưng Khí', 1, { sect, sectContribution: credit });
      assert.deepEqual([stats.bonus, stats.maxHp, stats.maxMp], [atk * tier, 120 + hp * 6 * tier, 80 + mp * 4 * tier], sect);
    }
  }
});

test('different sects lead burst, endurance and casting, with gear outside the attack cap', () => {
  for (const credit of [40, 100]) {
    const rows = simulateSects(credit);
    const best = (key: 'burst' | 'hitsToDefeat' | 'qCasts' | 'endgameBurst') =>
      rows.filter(r => r[key] === Math.max(...rows.map(s => s[key]))).map(r => r.sect);
    assert.deepEqual(best('burst'), [SECTS[0]]);
    assert.deepEqual(best('hitsToDefeat'), [SECTS[5]]);
    assert.deepEqual(best('qCasts'), [SECTS[8]]);
    assert.deepEqual(best('endgameBurst'), credit === 100 ? [SECTS[0], SECTS[1]] : [SECTS[0]]);
    assert.equal(Math.max(...rows.map(r => r.endgameBonus)), credit === 100 ? 240 : 239);
  }
});
