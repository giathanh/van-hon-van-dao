import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, waitFor } from './helpers.ts';
import { trialRing, trialRoute } from './trial-helper.ts';
import { migrateRealms, restoreRealms } from '../dist-server/realm-migration.js';
import { migrateSoulRings, migrateTribulation } from '../dist-server/soul-ring-migrate.js';
import { isTribulation } from '../dist-server/tribulation-rules.js';

const { player, pool, ws, close } = await boot();
after(close);
const rings = '/api/progression/soul-rings', skills = '/api/progression/skills';
type Hero = Awaited<ReturnType<typeof player>>;
async function enter(hero: Hero) {
  const room = await new Client(ws).create('world', { token: hero.token });
  room.onMessage('*', () => {});
  const world: any = matchMaker.getLocalRoomById(room.roomId);
  const me = await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  return { me, room, world, live: world.state.players.get(room.sessionId) };
}

test('legacy migration and soul grants survive a restart, preserve ranking and can be rolled back', async () => {
  const a = await player(), b = await player(), c = await player();
  assert.equal((await a.me()).realm, 'Khai Hồn');
  assert.equal((await a.me()).layer, 1);
  const db = await pool.connect();
  try {
    await db.query('begin');
    for (const [hero, realm, layer, cultivation] of [[a, 'Ngưng Khí', 1, 999], [b, 'Ngưng Khí', 2, 501], [c, 'Đạp Thiên', 1, 8888]] as const)
      await db.query('update characters set realm=$2, layer=$3, cultivation=$4 where name=$1', [hero.name, realm, layer, cultivation]);
    for (let run = 0; run < 2; run++) {
      await migrateRealms(db);
      await migrateSoulRings(db);
    }
    await db.query('commit');
    const top = await c.me();
    assert.deepEqual([top.realm, top.layer, top.cultivation], ['Chí Tôn', 9, 8888]);
    assert.equal(top.state.soulAbsorbed.length, 8);
    const notes = (await db.query('select body from mails where to_name=$1', [c.name])).rows;
    assert.equal(notes.length, 1);
    assert.match(notes[0].body, /Đạp Thiên.*Chí Tôn/);
    const list = (await a.get('/api/extras/leaderboard')).data.leaderboard;
    assert.deepEqual(list.map((x: any) => x.name), [c.name, b.name, a.name]);
    await db.query('begin');
    assert.equal(await restoreRealms(db), 3);
    await db.query('commit');
    const old = await c.me();
    assert.deepEqual([old.realm, old.layer, old.cultivation], ['Đạp Thiên', 1, 8888]);
  } finally {
    await db.query('rollback');
    db.release();
  }
});

test('the fourth soul ring names the destination realm without a stage code', async () => {
  const hero = await player({ realm: 'Thông Mạch' });
  assert.match((await hero.get(rings)).data.nextNeed, /^Vòng 4 để vào Hóa Linh:/);
});

test('skill revision is atomic, invalid requests and failed payments cost nothing, online learning persists', async () => {
  const hero = await player({ layer: 3, spirit_stones: 100 }, { inventory: { 'Linh Thảo': 5 } });
  const sheet = async (h = hero) => (await h.get(skills)).data;
  const start = await sheet();
  assert.deepEqual(start.skills, {});
  const raise = { action: 'raise', slot: 'q', revision: 0 };
  const choose = { ...raise, action: 'choose', branch: 'A' };
  for (const bad of [{ slot: 'constructor' }, { slot: '__proto__' }, { slot: 'x' }, { action: 'double' }, { level: 9 }, choose, { ...choose, branch: 'C' }])
    assert.equal((await hero.post(skills, { ...raise, ...bad })).status, 400);
  assert.deepEqual(await sheet(), start);
  for (const [stones, herbs, layer] of [[19, 1, 3], [20, 0, 3], [20, 1, 1]]) {
    const poor = await player({ layer, spirit_stones: stones }, { inventory: { 'Linh Thảo': herbs } });
    const before = await sheet(poor);
    assert.equal((await poor.post(skills, raise)).status, 400);
    assert.deepEqual(await sheet(poor), before);
  }
  const { me, live, room } = await enter(hero);
  const results = await Promise.all([hero.post(skills, raise), hero.post(skills, raise)]);
  assert.deepEqual(results.map(x => x.status).sort(), [200, 409]);
  const next = await sheet();
  assert.deepEqual([next.stones, next.herbs, next.skills.q.level], [80, 4, 2]);
  assert.equal((await hero.post(skills, { ...raise, revision: 1 })).status, 200);
  live.lastCombatAt = Date.now();
  assert.equal((await hero.post(skills, { ...choose, revision: 2 })).status, 400);
  live.lastCombatAt = 0;
  for (const [i, branch] of ['A', 'B', 'A'].entries()) {
    assert.equal((await hero.post(skills, { ...choose, branch, revision: i + 2 })).status, 200);
    const { stones, herbs } = await sheet();
    assert.deepEqual([stones, herbs], [40 - i * 20, 2 - i]);
  }
  assert.equal((await hero.post(skills, { ...choose, revision: 2 })).status, 409);
  await waitFor(() => JSON.parse(me.skillBook).q?.revision === 5, 'private book updated');
  await room.leave();
  const again = await enter(hero);
  assert.deepEqual(JSON.parse(again.me.skillBook).q, { level: 3, mutation: 'A', revision: 5 });
  await again.room.leave();
});

test('discard only an owned ring, claim overflow in order, and equip distinct active slots while calm', async () => {
  const bag = Array.from({ length: 13 }, (_, n) => ({ ...trialRing(), id: 'held-' + n }));
  const hero = await player({ realm: 'Thiên Tượng' }, { soulRings: bag.slice(0, 12), soulRingHold: bag.slice(12) });
  const sheet = async () => (await hero.get(rings)).data;
  const full = await sheet();
  assert.deepEqual([full.cap, full.unused.length, full.hold.length, full.souls.length], [12, 12, 1, 5]);
  for (const id of ['__proto__', 'held-12', 'passed-1', null]) assert.equal((await hero.post(rings + '/discard', { id })).status, 400);
  assert.equal((await hero.post(rings + '/discard', { id: 'held-3' })).status, 200);
  const claimed = (await hero.post(rings + '/claim')).data;
  assert.deepEqual([claimed.unused.length, claimed.unused.at(-1).id, claimed.hold.length], [12, 'held-12', 0]);
  assert.equal((await hero.me()).state.inventory['held-12'], undefined);
  const equip = (index: number, slot: number) => hero.post(rings + '/equip', { index, slot });
  for (const [index, slot] of [[2, 1], [1, 5], [0, 0], [1, 6]]) assert.equal((await equip(index, slot)).status, 400);
  assert.equal((await equip(0, 2)).status, 200);
  assert.deepEqual((await sheet()).equipped, [2, 1]);
  const { me, live, room } = await enter(hero);
  assert.deepEqual(JSON.parse(me.soulBook).equipped, [2, 1]);
  live.lastCombatAt = Date.now();
  assert.equal((await equip(0, 4)).status, 400);
  live.lastCombatAt = 0;
  assert.equal((await equip(0, 4)).status, 200);
  await waitFor(() => JSON.parse(me.soulBook).equipped[0] === 4, 'equipped while online');
  await room.leave();
});

test('trial results cannot be submitted, reserved rings cannot be discarded and leaving refunds the pill', async () => {
  const hero = await player({ layer: 9, cultivation: 60000 }, { soulRings: [trialRing()], inventory: { 'Ngưng Khí Đan': 1 } });
  const { room, me } = await enter(hero);
  for (const result of [{ success: true }, { result: 'win' }]) assert.equal((await hero.post(trialRoute, result)).status, 400);
  assert.deepEqual((await hero.post(trialRoute)).data, { started: true, durationMs: 20000 });
  await waitFor(() => isTribulation(me.map), 'entered');
  assert.equal((await hero.post(rings + '/discard', { id: trialRing().id })).status, 400);
  assert.equal((await hero.me()).state.inventory['Ngưng Khí Đan'], 0);
  room.send('tribulation', 'leave');
  await waitFor(async () => !(await hero.me()).state.tribulationTrial, 'refund committed');
  const c = await hero.me();
  assert.deepEqual([c.realm, c.layer, c.cultivation, c.state.inventory['Ngưng Khí Đan']], ['Khai Hồn', 9, 60000, 1]);
  assert.deepEqual(c.state.soulRings, [trialRing()]);
  await room.leave();
});

test('restart aborts a pending trial once and restores location, vitals, ring and pill', async () => {
  const before = { map: 'sea', x: 505, y: 505, hp: 133, mp: 55 };
  const hero = await player({ layer: 9, cultivation: 60500 }, {
    soulRings: [trialRing()], tribulationTrial: { id: 'run', ringId: trialRing().id, pill: true, before },
  });
  const db = await pool.connect();
  try {
    await migrateTribulation(db);
    await migrateTribulation(db);
  } finally { db.release(); }
  const c = await hero.me();
  assert.deepEqual([c.map, c.x, c.y, c.state.vitals], ['sea', 505, 505, { hp: 133, mp: 55 }]);
  assert.deepEqual([c.realm, c.layer, c.cultivation, c.state.inventory['Ngưng Khí Đan']], ['Khai Hồn', 9, 60500, 1]);
  assert.deepEqual(c.state.soulRings, [trialRing()]);
  assert.ok(!c.state.tribulationTrial);
});
