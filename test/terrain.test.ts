// Water, houses and trees stop everybody and only bridges lead across water, yet every place that matters can still be reached on foot.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { DUNGEON, MAPS, MONSTERS, NPCS, PORTALS } from '../dist-server/world.js';
import { MONSTER_SIGHT } from '../dist-server/rules.js';
import { mapSize, VILLAGE_SPAWN, walkArea } from '../dist-server/map-size.js';
import { PLACES } from '../dist-server/village-life.js';
import { canStand, headFor, nearestGround, walk, type Point } from '../dist-server/terrain.js';
import { WATER_CELLS } from '../dist-server/water-map.js';
import { SCENERY, SOLID } from '../dist-server/scenery.js';
import { PENS, PLOTS } from '../dist-server/farm-rules.js';
import { layout, solids } from '../design/vat-can.ts';
import { WalkTarget } from '../src/client/walk-target.ts';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);
const FEET = 42, feet = (x: number, y: number) => ({ x, y: y - FEET });
const NORTH = feet(1800, 1810), SOUTH = feet(1800, 2060), POND = feet(2790, 1980);
const onBridge = (p: Point) => p.x >= 2140 && p.x < 2260;

/** Follows headFor() the way main.ts does; returns every position on the way. */
function travel(map: string, from: Point, to: Point, reach = 4) {
  const target = new WalkTarget(), path = [from]; target.set(nearestGround(map, to), walkArea(map));
  while (target.goal && path.length < 3000) {
    const at = path.at(-1)!, way = target.heading(at, reach, headFor(map, at, target.goal))!;
    path.push(walk(map, at, { x: at.x + way.x * reach, y: at.y + way.y * reach }, reach * Math.hypot(way.x, way.y)));
  }
  assert.equal(target.goal, undefined, `${map}: stuck at ${JSON.stringify(path.at(-1))}`);
  return path;
}

test('the village alone uses the expanded map bounds', () => {
  assert.deepEqual(mapSize('village'), { width: 4400, height: 2500 });
  assert.deepEqual(walkArea('village'), { left: 40, right: 4360, top: 40, bottom: 2460 });
  for (const [map, water] of Object.entries(WATER_CELLS)) {
    const { width, height } = mapSize(map);
    assert.equal(water.length, height / 10, map);
    assert.ok(water.every(row => row.length === width / 40), map);
  }
  for (const name of ['sect', 'nongtrai:1', 'bicanh:x']) {
    assert.deepEqual(mapSize(name), { width: 1600, height: 1100 });
    assert.deepEqual(walkArea(name), { left: 40, right: 1560, top: 40, bottom: 1060 });
    assert.ok(!canStand(name, VILLAGE_SPAWN));
  }
});

test('gates, arrivals, people and monsters of every map can be reached from the spawn point', () => {
  for (const map of [...Object.keys(MAPS), 'bicanh:x']) {
    const places: Point[] = [...PORTALS, ...NPCS, ...MONSTERS].filter((o) => o.map === map);
    places.push(...PORTALS.filter((p) => p.to === map).map((p) => ({ x: p.tx, y: p.ty })));
    if (map === 'village') places.push(...Object.values(PLACES).map(([x, y]) => feet(x, y)));
    if (map === 'nongtrai') places.push(...[...PLOTS, ...Object.values(PENS)].map(({ x, y }) => feet(x, y)));
    if (map === 'bicanh:x') places.push(DUNGEON.arrival, ...DUNGEON.monsters);
    const spawn = map === 'village' ? VILLAGE_SPAWN : { x: 800, y: 620 };
    assert.ok(canStand(map, spawn), `${map}: spawn`);
    for (const { x, y } of places) {
      assert.ok(canStand(map, { x, y }), `${map} ${x},${y} is blocked`);
      const end = travel(map, spawn, { x, y }).at(-1)!;
      assert.ok(Math.hypot(end.x - x, end.y - y) < 1e-6, `${map} ${x},${y}`);
    }
  }
});

test('outdoor hunting maps have spaced camps and leave room around portal arrivals', () => {
  const maps = [...new Set(MONSTERS.filter((mob) => mob.map !== 'village').map((mob) => mob.map))];
  assert.equal(maps.length, 10);
  assert.equal(new Set(MONSTERS.map((mob) => mob.id)).size, MONSTERS.length);
  for (const map of maps) {
    const mobs = MONSTERS.filter((mob) => mob.map === map);
    const bosses = mobs.filter((mob) => mob.boss);
    assert.ok(mobs.length >= 6 && mobs.length <= 8, map);
    assert.equal(bosses.length, map === 'sect' ? 0 : 1, map);
    if (bosses.length) assert.equal(bosses[0].level, Math.max(...mobs.map((mob) => mob.level)), map);
    for (const [i, mob] of mobs.entries()) {
      for (const other of mobs.slice(i + 1)) {
        assert.ok(Math.hypot(other.x - mob.x, other.y - mob.y) >= 150, `${mob.id} is too close to ${other.id}`);
      }
      for (const portal of PORTALS.filter((p) => p.to === map)) {
        assert.ok(Math.hypot(portal.tx - mob.x, portal.ty - mob.y) >= MONSTER_SIGHT, `${mob.id} is too close to a portal arrival`);
      }
      for (const npc of NPCS.filter((n) => n.map === map)) {
        assert.ok(Math.hypot(npc.x - mob.x, npc.y - mob.y) >= MONSTER_SIGHT, `${mob.id} is too close to ${npc.id}`);
      }
    }
  }
});

test('the town walls block movement except at the four gates', () => {
  for (const at of [feet(1040, 620), feet(3360, 620), feet(1760, 200), feet(1760, 1660)]) {
    assert.ok(!canStand('village', at), JSON.stringify(at));
  }
  for (const at of [feet(1040, 1028), feet(3360, 1028), feet(2200, 200), feet(2200, 1660)]) {
    assert.ok(canStand('village', at), JSON.stringify(at));
  }
  const outside = feet(820, 720), inside = feet(1250, 720);
  assert.ok(walk('village', outside, inside, 600).x < 1040);
  const crossing = travel('village', outside, inside).filter(p => Math.abs(p.x - 1040) < 5);
  assert.ok(crossing.length && crossing.every(p => Math.abs(p.y + FEET - 1028) < 100));
});

test('a route to the same destination can be extended across the town from the other hunting area', () => {
  const goal = feet(820, 720);
  travel('village', feet(1250, 720), goal);
  const path = travel('village', feet(3940, 780), goal);
  for (const wall of [3360, 1040]) {
    assert.ok(path.some(p => Math.abs(p.x - wall) < 5 && Math.abs(p.y + FEET - 1028) < 100));
  }
  const end = path.at(-1)!;
  assert.ok(Math.hypot(end.x - goal.x, end.y - goal.y) < 1e-6);
});

test('Sương Khẩu: the banks meet on the bridge and nowhere else', () => {
  for (const [from, to] of [[NORTH, SOUTH], [SOUTH, NORTH]]) {
    const path = travel('village', from, to);
    assert.ok(path.every((p) => canStand('village', p)));
    const crossing = path.filter((p) => p.y + FEET > 1910 && p.y + FEET < 1950);
    assert.ok(crossing.length && crossing.every(onBridge), 'crossed beside the bridge');
  }
  // With the bridge taken away no cell of the south bank is connected to the north any more.
  const { width, height } = mapSize('village');
  const cols = width / 10, seen = new Uint8Array(cols * height / 10);
  const cell = (p: Point) => Math.floor((p.y + FEET) / 10) * cols + Math.floor(p.x / 10);
  const queue = [cell(NORTH)];
  seen[queue[0]] = 1;
  for (const here of queue) {
    for (const next of [here - 1, here + 1, here - cols, here + cols]) {
      if (seen[next]) continue;
      const p = feet(next % cols * 10 + 5, Math.floor(next / cols) * 10 + 5);
      if ((onBridge(p) && p.y + FEET === 1935) || !canStand('village', p)) continue;
      seen[next] = 1; queue.push(next);
    }
  }
  assert.ok(!seen[cell(SOUTH)], 'there is a way around the bridge');
});

test('walking straight at a river stops at the bank, whatever the direction and the length of the step', () => {
  for (const reach of [1, 4, 40, 400]) for (const [from, to] of [[NORTH, SOUTH], [SOUTH, NORTH]]) {
    let at = from;
    for (let i = 0; i < 400; i++) at = walk('village', at, { x: at.x, y: to.y }, reach);
    assert.ok(canStand('village', at));
    assert.ok(from === NORTH ? at.y + FEET < 1910 : at.y + FEET > 1950, `reach ${reach} got to ${at.y + FEET}`);
  }
});

test('along a slanted shore the hero slides on instead of sticking', () => {
  let at = feet(2490, 1800); // only the right key is held, and the pond bulges up in front
  for (let i = 0; i < 120; i++) at = walk('village', at, { x: at.x + 4, y: at.y }, 4);
  assert.ok(at.x > 2900 && at.y + FEET < 1790 && canStand('village', at), JSON.stringify(at));
});

test('scenery.ts was written again after the last change of the layout or of a sprite (node design/vat-can.ts)', () => {
  const maps = layout();
  assert.deepEqual(SCENERY, maps);
  assert.deepEqual(SOLID, solids(maps));
});

test('nobody walks through a house or a trunk, but people pass behind roofs and under crowns', () => {
  for (const [map, rows] of Object.entries(SCENERY)) for (const [key, x, foot, scale, mirrored] of rows) {
    const { width, height } = mapSize(map);
    if (x < 60 || x > width - 60 || foot > height - 50 || foot < 200) continue; // the rim of the map
    const base = SOLID[key]; if (!base || base.length > 1) continue;
    const [offset, , depth, lift] = base[0], cx = x + (mirrored ? -offset : offset) * scale;
    assert.ok(!canStand(map, feet(cx, foot - (depth / 2 + lift) * scale)), `${map}: ${key} at ${x},${foot} is not solid`);
    if (!/building|house|pavilion/.test(key)) continue;
    let at = nearestGround(map, feet(cx, foot + 30)); // straight at the front door
    for (let i = 0; i < 100; i++) at = walk(map, at, { x: at.x, y: at.y - 4 }, 4);
    assert.ok(canStand(map, at) && at.y + FEET >= foot - 1e-6, `${map}: ${key} at ${x},${foot} lets people in at ${at.x},${at.y + FEET}`);
  }
  const [, x, foot, scale] = SCENERY.village.find(([key]) => key === 'village/tree4-10')!; // the banyan on the square
  assert.ok(canStand('village', feet(x + 80 * scale, foot - 20)), 'the crown must not block');
});

test('a click on a lake leads to its shore; an unknown map has no obstacles', () => {
  assert.ok(!canStand('village', POND));
  const shore = nearestGround('village', POND);
  assert.ok(canStand('village', shore) && Math.hypot(shore.x - POND.x, shore.y - POND.y) < 240);
  assert.deepEqual(walk('nowhere', { x: 100, y: 100 }, { x: 130, y: 140 }, 25), { x: 115, y: 120 });
  assert.deepEqual(walk('nowhere', { x: 100, y: 100 }, { x: -50, y: 100 }, 500), { x: 40, y: 100 });
  assert.ok(canStand('__proto__', { x: 800, y: 620 }));
});

test('room: riders are stopped too, and a position saved in the middle of the pond is moved to dry ground', async () => {
  const { Client } = await import('@colyseus/sdk');
  const join = async (set: Record<string, unknown>, state?: unknown) => {
    const room = await new Client(ws).joinOrCreate('world', { token: (await player(set, state)).token });
    for (const type of ['vfx', 'toast', 'result', 'chat', 'syncState', 'gain']) room.onMessage(type, () => {});
    const me = () => room.state?.players?.get(room.sessionId);
    await waitFor(me, 'state sync');
    return { room, me };
  };
  const [swimmer, rider] = await Promise.all([join(POND), join({ x: SOUTH.x, y: SOUTH.y }, { activeMount: 'Tiên Hạc', activeWing: 'Hỏa Diễm Chi Dực' })]);
  assert.ok(canStand('village', swimmer.me()));
  assert.ok(rider.me().mount);
  for (let i = 0; i < 30; i++) { rider.room.send('move', NORTH); await sleep(40); }
  assert.ok(canStand('village', rider.me()) && rider.me().y + FEET > 1950, `rider got to ${rider.me().y + FEET}`);
  await Promise.all([swimmer.room.leave(), rider.room.leave()]);
});
