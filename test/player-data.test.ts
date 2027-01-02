import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { FIELD, SIDES } from '../dist-server/battlefield.js';
import { boot, sleep, waitFor } from './helpers.ts';

const { ws, player, pool, close } = await boot();
after(close);

const { PLAYER_FIELDS } = await import('../dist-server/player-data.js');
const { onlineCharacters, periodStamps } = await import('../dist-server/character.js');
const { PORTALS, MAPS } = await import('../dist-server/world.js');

/** The room regenerates hp and mp on its own tick, so they may have risen; a lost value comes back full. */
function assertVital(p: any, key: string, expected: number, label: string) {
  const max = p[key === 'hp' ? 'maxHp' : 'maxMp'];
  assert.ok(p[key] >= expected && p[key] < max, `${key} is ${p[key]}, expected ${expected}..${max} ${label}`);
}

async function enter(token: string) {
  const room = await new Client(ws).joinOrCreate<any>('world', { token });
  room.onMessage('*', () => {});
  const left: { code?: number } = {};
  room.onLeave((code) => { left.code = code; });
  const world: any = matchMaker.getLocalRoomById(room.roomId);
  const self = () => world.state.players.get(room.sessionId);
  await waitFor(self, 'join');
  return { room, world, self, left };
}

test('every declared Player field survives save + rejoin and session takeover', async () => {
  const sectPortal = PORTALS.find((p) => p.map === 'village' && p.to === 'sect')!;
  const today = periodStamps().daily;
  const now = Date.now();

  // Sample values for every field in PLAYER_FIELDS.
  // Adding a field to PLAYER_FIELDS without adding it here will fail the coverage check below.
  const samples: Record<string, unknown> = {
    map: 'sect',
    channel: 1,
    channelMap: 'sect',
    x: sectPortal.tx,
    y: sectPortal.ty,
    layer: 3,
    cultivation: 420,
    spiritStones: 777,
    kills: 19,
    boneShare: 2.5,
    honor: 55,
    artifact: 'Phá Hồn Tiên',
    meditation: { day: today, gained: 120 },
    huntDay: today,
    huntUsed: 640,
    trialSeconds: 0,
    dungeonSeconds: 0,
    dungeonChestState: 'guarded',
    dungeonMinions: 2,
    onboardingStep: 4,
    visitedMaps: new Set(['village', ...Object.keys(MAPS).slice(0, 3)]),
    hp: 37,
    mp: 29,
    maxHp: 120,
    maxMp: 80,
    lastCombatAt: now - 5_000,
    dialogueBlockedUntil: now + 15_000,
    npcSafeBlockedUntil: now + 20_000,
    staffHealUntil: now + 9_000,
    brushHealUntil: now + 5_000,
    hitId: crypto.randomUUID(),
    portalSafeUntil: now + 3_500,
    portalSafeMap: 'sect',
    lastMove: now - 250,
    meditatedMs: 2_500,
    pendingDaily: [{ stamp: today, id: 'hunt', map: 'forest' }],
    pendingItems: { 'Linh Thảo': 2 },
    appliedPill: 'pill-applied-1',
    pendingPill: { id: 'pill-pending-1', defeats: 1 },
    defeats: 2,
    soulRings: [],
    soulRingHold: [],
    soulPity: { hunt: 0, dungeon: 0 },
    pendingRings: [],
    soulAbsorbed: [],
    kienTuongMs: 12_000,
    woundUntil: now + 60_000,
    pendingTrial: undefined,
  };

  // Ensure the test covers every field declared in PLAYER_FIELDS.
  const declaredKeys = PLAYER_FIELDS.map((f) => f.key);
  for (const key of declaredKeys) {
    assert.ok(Object.hasOwn(samples, key), `Missing test sample for PLAYER_FIELDS key "${key}"`);
  }

  // 1. Persisted fields survive save -> leave -> rejoin.
  const hero = await player();
  const c1 = await enter(hero.token);
  const p1 = c1.self();
  const persistedSpecs = PLAYER_FIELDS.filter((f) => f.save || f.persistedColumn);
  for (const spec of persistedSpecs) {
    const val = samples[spec.key];
    p1[spec.key] = val instanceof Set ? new Set(val) : structuredClone(val);
  }
  await c1.room.leave();
  const { id: heroId } = await hero.me();
  await waitFor(() => !onlineCharacters.has(heroId), 'hero saved and removed from onlineCharacters');

  const c2 = await enter(hero.token);
  const p2 = c2.self();
  for (const spec of persistedSpecs) {
    const expected = samples[spec.key];
    if (expected instanceof Set) {
      for (const item of expected) assert.ok(p2.visitedMaps.has(item), `visitedMaps missing ${item} after save+rejoin`);
    } else if (spec.key === 'hp' || spec.key === 'mp') {
      assertVital(p2, spec.key, expected as number, 'after save+rejoin');
    } else {
      assert.deepEqual(p2[spec.key], expected, `${spec.key} mismatch after save+rejoin`);
    }
  }
  await c2.room.leave();
  await waitFor(() => !onlineCharacters.has(heroId), 'c2 left');

  // 2. Every declared field (persisted and room-only) + SessionTables survive session takeover.
  const c3 = await enter(hero.token);
  const p3 = c3.self();
  for (const key of declaredKeys) {
    if (key === 'maxHp' || key === 'maxMp') continue; // derived from stats
    const val = samples[key];
    p3[key] = val instanceof Set ? new Set(val) : structuredClone(val);
  }
  // Seed session tables on c3.
  const oldSessionId = c3.room.sessionId;
  c3.world.sessions.setCooldown(oldSessionId, 'q', now - 100);
  c3.world.sessions.dungeonReturn.set(oldSessionId, { map: 'village', x: 500, y: 500 });
  c3.world.sessions.dungeonClaimed.add(oldSessionId);
  c3.world.sessions.monsterDamage.set('mob-0', new Map([[oldSessionId, 42]]));

  const c4 = await enter(hero.token);
  await waitFor(() => c3.left.code === 4000, 'old tab kicked on takeover');
  const p4 = c4.self();
  for (const key of declaredKeys) {
    if (key === 'maxHp' || key === 'maxMp') continue;
    const expected = samples[key];
    if (expected instanceof Set) {
      for (const item of expected) assert.ok(p4.visitedMaps.has(item), `visitedMaps missing ${item} after takeover`);
    } else if (key === 'hp' || key === 'mp') {
      assertVital(p4, key, expected as number, 'after session takeover');
    } else {
      assert.deepEqual(p4[key], expected, `${key} mismatch after session takeover`);
    }
  }
  // SessionTables transferred to c4 and oldSessionId cleaned up.
  const newSessionId = c4.room.sessionId;
  assert.equal(c4.world.sessions.cooldownAt(newSessionId, 'q'), now - 100);
  assert.equal(c4.world.sessions.cooldownAt(oldSessionId, 'q'), 0);
  assert.deepEqual(c4.world.sessions.dungeonReturn.get(newSessionId), { map: 'village', x: 500, y: 500 });
  assert.equal(c4.world.sessions.dungeonReturn.has(oldSessionId), false);
  assert.equal(c4.world.sessions.dungeonClaimed.has(newSessionId), true);
  assert.equal(c4.world.sessions.dungeonClaimed.has(oldSessionId), false);
  assert.equal(c4.world.sessions.monsterDamage.get('mob-0')?.get(newSessionId), 42);
  assert.equal(c4.world.sessions.monsterDamage.get('mob-0')?.has(oldSessionId), false);

  await c4.room.leave();
  await waitFor(() => !onlineCharacters.has(heroId), 'c4 left');
  assert.equal(c4.world.sessions.cooldowns.has(newSessionId), false);
  assert.equal(c4.world.sessions.dungeonReturn.has(newSessionId), false);
  assert.equal(c4.world.sessions.dungeonClaimed.has(newSessionId), false);
  assert.equal(c4.world.sessions.monsterDamage.has('mob-0'), false);
});

test('a banner follows a takeover only inside Huyết Sa', async () => {
  const hero = await player();
  const first = await enter(hero.token);
  Object.assign(first.self(), { map: FIELD, banner: SIDES[1] });
  const second = await enter(hero.token);
  assert.equal(second.self().banner, SIDES[1]);
  second.self().map = 'village';
  const third = await enter(hero.token);
  assert.equal(third.self().banner, '');
  await third.room.leave();
});

test('portalSafeUntil and portalSafeMap carry over to a new session on takeover', async () => {
  const sectPortal = PORTALS.find((p) => p.map === 'village' && p.to === 'sect')!;
  const hero = await player({ map: 'village', x: sectPortal.x, y: sectPortal.y });
  const tab1 = await enter(hero.token);

  tab1.room.send('travel');
  await waitFor(() => tab1.self().map === 'sect', 'arrived in sect');
  const expectedUntil = tab1.self().portalSafeUntil;
  assert.ok(expectedUntil > Date.now(), 'portalSafeUntil granted on arrival');
  assert.equal(tab1.self().portalSafeMap, 'sect');
  assert.equal(tab1.world.isProtected(tab1.self()), true);

  const tab2 = await enter(hero.token);
  await waitFor(() => tab1.left.code === 4000, 'tab1 kicked on takeover');
  assert.equal(tab2.self().portalSafeUntil, expectedUntil, 'portalSafeUntil carried over');
  assert.equal(tab2.self().portalSafeMap, 'sect', 'portalSafeMap carried over');
  assert.equal(tab2.world.isProtected(tab2.self()), true, 'player stays protected during remaining grace');

  await tab2.room.leave();
});

test('a hit landing while a save waits for the row is saved with its own combat time', async () => {
  const hero = await player({ map: 'forest' });
  const tab = await enter(hero.token);
  const p = tab.self();
  const { id } = await hero.me();
  await tab.world.savePlayer(tab.room.sessionId);
  p.npcSafeBlockedUntil = Date.now() + 60_000; // otherwise the NPC safe zone may swallow the hit
  p.portalSafeUntil = 0;
  p.lastCombatAt = 1000;

  const lock = await pool.connect();
  try {
    await lock.query('begin');
    await lock.query('select 1 from characters where id=$1 for no key update', [id]);
    const saving = tab.world.savePlayer(tab.room.sessionId);
    await sleep(300);
    await tab.world.damage(tab.room.sessionId, p, 10);
    assert.ok(p.lastCombatAt > 1000, 'the hit landed while the save was waiting');
    await lock.query('commit');
    await saving;
  } finally {
    lock.release();
  }

  assert.equal((await hero.me()).state.vitals.lastCombatAt, p.lastCombatAt);
  await tab.room.leave();
});
