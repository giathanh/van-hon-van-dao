// Gear dropped by monsters (issue #217): the table, the time it takes, and what a player can do with a piece.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';
import { DROP_SOURCES, pickByWeight, rollDrop } from '../dist-server/drops.js';
import { DROP_GEAR, GEAR, GEAR_SLOTS, GRADES, gearLayer, gradeRank } from '../dist-server/shop-rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';
import { DUNGEON, MONSTERS } from '../dist-server/world.js';
import { WORLD_BOSS } from '../dist-server/world-boss.js';
import { seeded, simulate } from '../design/mo-phong-roi-do.ts';

const { player, ws, close } = await boot();
after(close);
const ok = async (p: Promise<any>) => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r)); return r.data; };
const refused = async (p: Promise<any>, why?: RegExp) => { const r = await p; assert.ok(r.status >= 400 && r.status < 500, JSON.stringify(r)); if (why) assert.match(r.data.error, why); };
const EQUIP = '/api/extras/equipment/';

test('every slot gets better with every grade, and there is a new one at most three realms apart up to the end', () => {
  const all = [...Object.values(GEAR), ...Object.values(DROP_GEAR)];
  for (const slot of Object.keys(GEAR_SLOTS)) {
    const line = all.filter(x => x.slot === slot).sort((a, b) => gradeRank(a) - gradeRank(b));
    assert.equal(line.length, GRADES.length - 1);
    for (let i = 1; i < line.length; i++) {
      assert.ok((line[i].atk ?? 0) + (line[i].hp ?? 0) > (line[i - 1].atk ?? 0) + (line[i - 1].hp ?? 0), line[i].name);
      const gap = REALMS.indexOf(line[i].realm) - REALMS.indexOf(line[i - 1].realm);
      assert.ok((gap > 0 || (gap === 0 && gearLayer(line[i]) > gearLayer(line[i - 1]))) && gap <= 3, line[i].name);
    }
    assert.ok(REALMS.length - 1 - REALMS.indexOf(line.at(-1)!.realm) < 3);
  }
  assert.equal(derivedStats('Chí Tôn', 1, { equipment: { armor: { hp: 900 } } }).maxHp - derivedStats('Chí Tôn', 1, {}).maxHp, 900);
});

test('every dropped grade has a source, and every source is a monster of the game', () => {
  const names = [...MONSTERS.map(m => m.name), ...DUNGEON.monsters.map(m => m.name), WORLD_BOSS.name];
  assert.equal(new Set(DROP_SOURCES.map(s => s.monster + s.levels)).size, DROP_SOURCES.length, 'one row per monster, and per grade for the guard of the secret realm');
  for (const s of DROP_SOURCES) assert.ok(names.includes(s.monster) && s.chance > 0 && s.chance <= 100, s.monster);
  assert.deepEqual(new Set(DROP_SOURCES.map(s => s.grade)), new Set(Object.values(DROP_GEAR).map(x => x.grade)));
});

test('the rolls follow the chances shown to the players', () => {
  const random = seeded(1), n = 100_000, dead = (s: typeof DROP_SOURCES[number]) => ({ name: s.monster, level: s.levels?.[0] ?? 1 });
  for (const s of DROP_SOURCES) {
    const got: Record<string, number> = {};
    let hits = 0;
    for (let i = 0; i < n; i++) { const d = rollDrop(dead(s), 1, random); if (d) { hits++; got[d] = (got[d] ?? 0) + 1; } }
    const p = s.chance / 100;
    assert.ok(Math.abs(hits / n - p) <= 5 * Math.sqrt(p * (1 - p) / n), `${s.monster}: ${hits / n}`);
    assert.equal(Object.keys(got).length, 4);
    for (const name of Object.keys(got)) assert.equal(DROP_GEAR[name].grade, s.grade);
  }
  assert.ok(rollDrop({ name: WORLD_BOSS.name, level: 18 }, 1, () => 1 - Number.EPSILON), 'the world boss always leaves a piece');
  assert.equal(rollDrop({ name: 'Linh Thỏ', level: 1 }, 1, () => 0), undefined);
  // Three people in a secret realm: three times the health, the reward and the chance.
  const guard = DROP_SOURCES.find(s => s.levels)!, at = () => (guard.chance * 2) / 100;
  assert.equal(rollDrop(dead(guard), 1, at), undefined);
  assert.ok(rollDrop(dead(guard), 3, at));
  let first = 0;
  for (let i = 0; i < n; i++) if (pickByWeight([90, 10], random) === 0) first++;
  assert.ok(Math.abs(first / n - .9) < .01);
});

test('a full set takes hours, not minutes and not weeks', () => {
  for (const x of simulate(1000)) {
    assert.ok(x.first > .1 && x.first < .5, `${x.map} first ${x.first}`);
    assert.ok(x.full > .75 && x.full < 3, `${x.map} full ${x.full}`);
    assert.ok(x.slow < 4, `${x.map} unlucky ${x.slow}`);
  }
});

test('a drop goes to one of those who fought, is told to that one only and is saved', async (t) => {
  const boss = MONSTERS.find(m => m.name === 'Cổ Hồn Thủ Vực')!;
  const at = { map: boss.map, x: boss.x - 40, y: boss.y, realm: 'Chí Tôn' };
  const heroes = [await player(at), await player(at)], rooms: any[] = [], told: string[][] = [[], []];
  for (const [i, h] of heroes.entries()) {
    const room: any = i ? await new Client(ws).joinById(rooms[0].roomId, { token: h.token }) : await new Client(ws).create('world', { token: h.token });
    room.onMessage('*', () => {}); room.onMessage('toast', (m: string) => told[i].push(m));
    rooms.push(room);
    await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  }
  const world = matchMaker.getLocalRoomById(rooms[0].roomId) as any;
  const mob = [...world.state.monsters.values()].find((m: any) => m.name === 'Cổ Hồn Thủ Vực');
  for (const m of world.state.monsters.values()) if (m !== mob && m.map === 'dapthien') m.alive = false;
  for (const room of rooms) { const hp = mob.hp; room.send('skill', 'normal'); await waitFor(() => mob.hp < hp, 'strike'); }
  await sleep(500);
  t.mock.method(Math, 'random', () => 0); // drops, the first piece, to the first in line
  mob.hp = 1; rooms[1].send('skill', 'normal');
  await waitFor(() => !mob.alive, 'kill');
  t.mock.restoreAll();
  await waitFor(() => told.every(x => x.some(m => m.startsWith('Hạ '))), 'told');
  assert.deepEqual(told.map(x => x.some(m => m.includes('Khởi Nguyên Binh'))), [true, false]);
  await Promise.all(rooms.map(r => r.leave()));
  assert.deepEqual(await Promise.all(heroes.map(async h => (await h.me()).state.inventory['Khởi Nguyên Binh'] ?? 0)), [1, 0]);
});

test('wearing needs the piece and the realm, keeps the enhancement and never replaces something as good', async () => {
  const worn = { weapon: { name: 'Địa Mạch Binh', grade: 'Địa phẩm', plus: 7, atk: 30 }, boots: { name: 'Thái Hằng Ngoa', grade: 'Thần Khí', plus: 2, atk: 29 } };
  const a = await player({ realm: 'Luyện Phách' }, { inventory: { 'Xích Sa Binh': 2, 'Xích Sa Ngoa': 1, 'Viêm Sương Binh': 1 }, equipment: worn });
  await refused(a.post(EQUIP + 'wear', { item: 'Viêm Sương Binh' }), /Thông Mạch/);
  await refused(a.post(EQUIP + 'wear', { item: 'Xích Sa Ngoa' }), /không kém hơn/);
  await refused(a.post(EQUIP + 'wear', { item: 'Xích Sa Giáp' }), /Không đủ/);
  for (const item of ['constructor', '__proto__', 'Địa Mạch Binh', 5, null]) for (const route of ['wear', 'dismantle', 'exchange']) await refused(a.post(EQUIP + route, { item }));
  const both = await Promise.all([1, 2].map(() => a.post(EQUIP + 'wear', { item: 'Xích Sa Binh' })));
  assert.equal(both.filter(r => r.status === 200).length, 1);
  const { state } = await a.me();
  assert.deepEqual(state.equipment, { ...worn, weapon: { name: 'Xích Sa Binh', grade: 'Thiên phẩm', plus: 7, atk: 40 } });
  assert.deepEqual([state.inventory['Xích Sa Binh'], state.inventory['Xích Sa Ngoa'], state.inventory['Viêm Sương Binh']], [1, 1, 1]);
});

test('three spare pieces become one of choice, never more', async () => {
  const a = await player({}, { inventory: { 'Xích Sa Binh': 3, 'Viêm Sương Binh': 1 } });
  await ok(a.post(EQUIP + 'dismantle', { item: 'Viêm Sương Binh' }));
  for (let i = 0; i < 2; i++) await ok(a.post(EQUIP + 'dismantle', { item: 'Xích Sa Binh' }));
  await refused(a.post(EQUIP + 'exchange', { item: 'Xích Sa Giáp' }), /Mảnh Thiên phẩm/);
  await ok(a.post(EQUIP + 'dismantle', { item: 'Xích Sa Binh' }));
  await refused(a.post(EQUIP + 'dismantle', { item: 'Xích Sa Binh' }), /Không đủ/);
  const both = await Promise.all([1, 2].map(() => a.post(EQUIP + 'exchange', { item: 'Xích Sa Giáp' })));
  assert.equal(both.filter(r => r.status === 200).length, 1);
  const { inventory } = (await a.me()).state;
  assert.deepEqual([inventory['Xích Sa Giáp'], inventory['Xích Sa Binh'], inventory['Mảnh Thiên phẩm'], inventory['Mảnh Bảo Khí']], [1, 0, 0, 1]);
});

test('a piece can be sold until it is worn, and the chances are open to the players', async () => {
  const a = await player({}, { inventory: { 'Xích Sa Binh': 1 } }), b = await player({ realm: 'Luyện Phách', spirit_stones: 100 });
  const listed = await a.post('/api/economy/market/list', { item: 'Xích Sa Binh', price: 100 });
  assert.equal(listed.status, 201);
  await ok(b.post('/api/economy/market/buy', { id: listed.data.listing.id }));
  await ok(b.post(EQUIP + 'wear', { item: 'Xích Sa Binh' }));
  await refused(b.post('/api/economy/market/list', { item: 'Xích Sa Binh', price: 100 }), /Không đủ/);
  assert.deepEqual((await ok(b.get(EQUIP + 'drops'))).sources, DROP_SOURCES);
});
