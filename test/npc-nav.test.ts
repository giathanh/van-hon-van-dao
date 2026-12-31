import { ACTIVITY_REACH, ACTIVITY_SPOTS } from '../dist-server/activity-spots.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_NAV_STALLS,
  NPC_ARRIVE_DIST,
  NPC_RETARGET_DIST,
  NpcNavigator,
  PORTAL_RETRY_MS,
  PORTAL_TIMEOUT_MS,
  findPortalRoute,
  nextNpcFor,
  type NpcPoint,
  type PortalEdge,
} from '../src/client/npc-nav.ts';

const SCENES = [
  { giver: 'npc-truong', where: 'Sương Khẩu' },
  { giver: 'npc-tudo', where: 'Thiên Phong Sơn' },
  { giver: 'npc-liumi', where: 'Xích Sa Mạc' },
];
const MAP_NAMES = { village: 'Sương Khẩu', sect: 'Thiên Phong Sơn', battlefield: 'Xích Sa Mạc', nongtrai: 'Nông Trại' };
const NPCS: NpcPoint[] = [
  { id: 'npc-truong', name: 'Trưởng Thôn', map: 'village', x: 500, y: 500 },
  { id: 'npc-tudo', name: 'Hạ Hầu Liệt', map: 'sect', x: 620, y: 360 },
  { id: 'npc-liumi', name: 'Tịch Dao', map: 'battlefield', x: 520, y: 420 },
  { id: 'npc-laonong', name: 'Lão Nông', map: 'nongtrai', x: 800, y: 530 },
];
const PORTALS: PortalEdge[] = [
  { id: 'p-v-s', map: 'village', x: 900, y: 100, to: 'sect', tx: 200, ty: 900, label: 'Thiên Phong Sơn' },
  { id: 'p-s-v', map: 'sect', x: 200, y: 950, to: 'village', tx: 900, ty: 200, label: 'Sương Khẩu' },
  { id: 'p-s-b', map: 'sect', x: 950, y: 200, to: 'battlefield', tx: 100, ty: 500, label: 'Xích Sa Mạc' },
  { id: 'p-b-s', map: 'battlefield', x: 100, y: 500, to: 'sect', tx: 880, ty: 200, label: 'Thiên Phong Sơn' },
  { id: 'p-v-f', map: 'village', x: 100, y: 900, to: 'nongtrai', tx: 900, ty: 500, label: 'Nông Trại' },
  { id: 'p-f-v', map: 'nongtrai', x: 950, y: 500, to: 'village', tx: 200, ty: 900, label: 'Sương Khẩu' },
];
const canTake = (portal: PortalEdge, who: { x: number; y: number }) => Math.hypot(portal.x - who.x, portal.y - who.y) < 120;

test('nextNpcFor points to the current chapter giver, and advances only when claimable', () => {
  assert.deepEqual(
    nextNpcFor({ chapter: 1, currentNpcId: 'npc-ly', scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES }),
    { npcId: 'npc-truong', npcName: 'Trưởng Thôn', map: 'village', mapName: 'Sương Khẩu', chapter: 1 },
  );
  assert.deepEqual(
    nextNpcFor({ chapter: 1, currentNpcId: 'npc-truong', scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES }),
    undefined,
  );
  assert.deepEqual(
    nextNpcFor({ chapter: 1, claimable: true, currentNpcId: 'npc-truong', scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES }),
    { npcId: 'npc-tudo', npcName: 'Hạ Hầu Liệt', map: 'sect', mapName: 'Thiên Phong Sơn', chapter: 2 },
  );
  assert.deepEqual(
    nextNpcFor({ chapter: 2, claimable: true, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES }),
    { npcId: 'npc-liumi', npcName: 'Tịch Dao', map: 'battlefield', mapName: 'Xích Sa Mạc', chapter: 3 },
  );
  // Last chapter giver has no next NPC, and never points back to self.
  assert.equal(nextNpcFor({ chapter: 3, currentNpcId: 'npc-liumi', scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES }), undefined);
  assert.equal(nextNpcFor({ chapter: 4, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES }), undefined);
  assert.equal(nextNpcFor({ chapter: 0, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES }), undefined);
});

test('findPortalRoute returns shortest path, empty on same map, null when unreachable', () => {
  assert.deepEqual(findPortalRoute('village', 'village', PORTALS), []);
  assert.deepEqual(findPortalRoute('nongtrai:42', 'nongtrai', PORTALS), []);
  assert.deepEqual(findPortalRoute('village', 'battlefield', PORTALS)?.map(p => p.id), ['p-v-s', 'p-s-b']);
  assert.deepEqual(findPortalRoute('nongtrai:42', 'sect', PORTALS)?.map(p => p.id), ['p-f-v', 'p-v-s']);
  assert.equal(findPortalRoute('bicanh:abc', 'village', PORTALS), null);
});

test('NpcNavigator follows moving NPC on the same map and opens dialogue on arrival', () => {
  const nav = new NpcNavigator();
  const target = nextNpcFor({ chapter: 1, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES })!;
  assert.deepEqual(nav.start(target, 'village', PORTALS), { ok: true });

  const s1 = nav.step({ map: 'village', pos: { x: 100, y: 100 }, now: 0, npcs: NPCS, portals: PORTALS, canTakePortal: canTake });
  assert.deepEqual(s1, { kind: 'walk', to: { x: 500, y: 500 }, retarget: true });

  // Small drift does not retarget.
  const driftedSmall = NPCS.map(n => n.id === 'npc-truong' ? { ...n, x: 510, y: 500 } : n);
  const s2 = nav.step({ map: 'village', pos: { x: 200, y: 200 }, now: 100, npcs: driftedSmall, portals: PORTALS, canTakePortal: canTake });
  assert.deepEqual(s2, { kind: 'walk', to: { x: 510, y: 500 }, retarget: false });

  // Larger drift retargets.
  const driftedFar = NPCS.map(n => n.id === 'npc-truong' ? { ...n, x: 500 + NPC_RETARGET_DIST + 10, y: 500 } : n);
  const s3 = nav.step({ map: 'village', pos: { x: 200, y: 200 }, now: 200, npcs: driftedFar, portals: PORTALS, canTakePortal: canTake });
  assert.equal(s3.kind, 'walk');
  assert.equal(s3.retarget, true);

  // Within arrive distance -> arrive & clear active.
  const s4 = nav.step({ map: 'village', pos: { x: driftedFar[0].x - NPC_ARRIVE_DIST + 5, y: 500 }, now: 300, npcs: driftedFar, portals: PORTALS, canTakePortal: canTake });
  assert.equal(s4.kind, 'arrive');
  assert.equal(nav.active, undefined);
});

test('NpcNavigator walks across portals with retry and timeout safety', () => {
  const nav = new NpcNavigator();
  const target = nextNpcFor({ chapter: 2, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES })!;
  assert.deepEqual(nav.start(target, 'village', PORTALS), { ok: true });

  // Walk toward first portal.
  assert.deepEqual(
    nav.step({ map: 'village', pos: { x: 300, y: 300 }, now: 0, npcs: NPCS, portals: PORTALS, canTakePortal: canTake }),
    { kind: 'walk', to: { x: 900, y: 100 }, retarget: true },
  );

  // Enter portal range -> send portal once, wait before retry.
  const atPortal = { x: 880, y: 120 };
  assert.equal(nav.step({ map: 'village', pos: atPortal, now: 100, npcs: NPCS, portals: PORTALS, canTakePortal: canTake }).kind, 'portal');
  assert.equal(nav.step({ map: 'village', pos: atPortal, now: 100 + PORTAL_RETRY_MS - 10, npcs: NPCS, portals: PORTALS, canTakePortal: canTake }).kind, 'wait');
  assert.equal(nav.step({ map: 'village', pos: atPortal, now: 100 + PORTAL_RETRY_MS + 10, npcs: NPCS, portals: PORTALS, canTakePortal: canTake }).kind, 'portal');

  // Arrival on sect switches immediately to walking toward the NPC.
  const onSect = nav.step({ map: 'sect', pos: { x: 200, y: 900 }, now: 1500, npcs: NPCS, portals: PORTALS, canTakePortal: canTake });
  assert.deepEqual(onSect, { kind: 'walk', to: { x: 620, y: 360 }, retarget: true });

  // Stuck portal times out and cancels.
  const stuck = new NpcNavigator();
  assert.deepEqual(stuck.start(target, 'village', PORTALS), { ok: true });
  assert.equal(stuck.step({ map: 'village', pos: atPortal, now: 0, npcs: NPCS, portals: PORTALS, canTakePortal: canTake }).kind, 'portal');
  assert.deepEqual(
    stuck.step({ map: 'village', pos: atPortal, now: PORTAL_TIMEOUT_MS + 1, npcs: NPCS, portals: PORTALS, canTakePortal: canTake }),
    { kind: 'error', reason: 'portal_timeout' },
  );
  assert.equal(stuck.active, undefined);
});

test('NpcNavigator refuses unreachable maps and supports cancel', () => {
  const nav = new NpcNavigator();
  const target = nextNpcFor({ chapter: 2, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES })!;
  assert.deepEqual(nav.start(target, 'bicanh:xyz', PORTALS), { ok: false, reason: 'unreachable' });
  assert.equal(nav.active, undefined);

  assert.deepEqual(nav.start(target, 'village', PORTALS), { ok: true });
  nav.cancel();
  assert.equal(nav.active, undefined);
  assert.deepEqual(nav.step({ map: 'village', pos: { x: 0, y: 0 }, now: 0, npcs: NPCS, portals: PORTALS, canTakePortal: canTake }), { kind: 'idle' });
});

test('NpcNavigator caches portal route per map and stops if repeated retargets make no progress', () => {
  const nav = new NpcNavigator();
  const target = nextNpcFor({ chapter: 3, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES })!;
  assert.deepEqual(nav.start(target, 'village', PORTALS), { ok: true });
  assert.equal(nav.needsPortals('village'), false);
  // Passing an empty portals list still follows the cached route on village.
  assert.deepEqual(
    nav.step({ map: 'village', pos: { x: 300, y: 300 }, now: 0, npcs: [], portals: [], canTakePortal: canTake }),
    { kind: 'walk', to: { x: 900, y: 100 }, retarget: true },
  );
  // Moving to a new intermediate map requests portals again to compute the next hop.
  assert.equal(nav.needsPortals('sect'), true);
  assert.deepEqual(
    nav.step({ map: 'sect', pos: { x: 200, y: 900 }, now: 100, npcs: [], portals: PORTALS, canTakePortal: canTake }),
    { kind: 'walk', to: { x: 950, y: 200 }, retarget: true },
  );
  assert.equal(nav.needsPortals('sect'), false);

  // Repeatedly losing walk goal without getting closer stops as unreachable.
  const stuck = new NpcNavigator();
  const villageTarget = nextNpcFor({ chapter: 1, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES })!;
  assert.deepEqual(stuck.start(villageTarget, 'village', PORTALS), { ok: true });
  assert.equal(stuck.step({ map: 'village', pos: { x: 100, y: 100 }, now: 0, npcs: NPCS, portals: [], canTakePortal: canTake, hasWalkGoal: false }).kind, 'walk');
  for (let i = 1; i < MAX_NAV_STALLS; i++) {
    const res = stuck.step({ map: 'village', pos: { x: 100, y: 100 }, now: i * 100, npcs: NPCS, portals: [], canTakePortal: canTake, hasWalkGoal: false });
    assert.deepEqual(res, { kind: 'walk', to: { x: 500, y: 500 }, retarget: true });
  }
  assert.deepEqual(
    stuck.step({ map: 'village', pos: { x: 100, y: 100 }, now: MAX_NAV_STALLS * 100, npcs: NPCS, portals: [], canTakePortal: canTake, hasWalkGoal: false }),
    { kind: 'error', reason: 'unreachable' },
  );
  assert.equal(stuck.active, undefined);
});

test('NpcNavigator waits for server position to catch up before arriving at an NPC', () => {
  const nav = new NpcNavigator();
  const target = nextNpcFor({ chapter: 2, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES })!;
  assert.deepEqual(nav.start(target, 'sect', PORTALS), { ok: true });

  // Predicted position is within NPC_ARRIVE_DIST, but server position still trails by 190px.
  const s1 = nav.step({
    map: 'sect', pos: { x: 620 - NPC_ARRIVE_DIST + 5, y: 360 }, serverPos: { x: 620 - 190, y: 360 },
    now: 1000, npcs: NPCS, portals: [], canTakePortal: canTake,
  });
  assert.deepEqual(s1, { kind: 'wait' });
  assert.ok(nav.active, 'navigation stays active until server catches up');

  // Once server position is close enough, arrival fires and opens dialogue.
  const s2 = nav.step({
    map: 'sect', pos: { x: 620 - NPC_ARRIVE_DIST + 5, y: 360 }, serverPos: { x: 620 - 120, y: 360 },
    now: 1120, npcs: NPCS, portals: [], canTakePortal: canTake,
  });
  assert.equal(s2.kind, 'arrive');
  assert.equal(nav.active, undefined);
});

test('every story arrow leads to the actual speaker and both legs have portal routes', async () => {
  const { CHAPTERS } = await import('../dist-server/story.js');
  const { SCENES: scenes } = await import('../src/client/story-lines.ts');
  const { NPCS: npcs, PORTALS: portals, MAPS } = await import('../dist-server/world.js');
  let from = 'village';
  for (const [i, ch] of CHAPTERS.entries()) {
    const input = { scenes, npcs, chapter: i + 1 };
    const target = nextNpcFor(input)!;
    const npc = npcs.find(n => n.id === ch.giver)!;
    assert.equal(target.npcId, npc.id);
    assert.equal(target.mapName, MAPS[npc.map as keyof typeof MAPS].name);
    assert.ok(findPortalRoute(from, target.map, portals), ch.name);
    assert.ok(findPortalRoute(target.map, ch.map, portals), ch.name);
    assert.equal(nextNpcFor({ ...input, currentNpcId: npc.id }), undefined);
    assert.equal(nextNpcFor({ ...input, currentNpcId: npc.id, claimable: true })?.npcId, CHAPTERS[i + 1]?.giver);
    from = ch.map;
  }
});

test('activity directions cross portals and wait until the server sees the player within reach', () => {
  for (const spot of ACTIVITY_SPOTS) {
    const nav = new NpcNavigator();
    const target = { npcId: spot.id, npcName: spot.name, map: spot.map, mapName: MAP_NAMES.village, chapter: 0, reach: ACTIVITY_REACH - 10 };
    assert.ok(nav.start(target, 'sect', PORTALS).ok);
    const ctx = { npcs: [spot], portals: PORTALS, canTakePortal: canTake };
    assert.equal(nav.step({ ...ctx, map: 'sect', pos: PORTALS[1], now: 0 }).kind, 'portal');
    const far = { x: spot.x + ACTIVITY_REACH + 1, y: spot.y };
    assert.equal(nav.step({ ...ctx, map: spot.map, pos: far, now: 100 }).kind, 'walk');
    assert.equal(nav.step({ ...ctx, map: spot.map, pos: spot, serverPos: far, now: 200 }).kind, 'wait');
    assert.equal(nav.step({ ...ctx, map: spot.map, pos: spot, serverPos: spot, now: 300 }).kind, 'arrive');
  }
});
