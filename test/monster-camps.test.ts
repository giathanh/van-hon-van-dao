// Monster camps (issue #385): where monsters appear, how fast a camp fills, and that they never walk through anything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { MonsterCamps, SPAWN_CLEARANCE, campPopulation, campRespawnMs } from '../dist-server/monster-camps.js';
import { MONSTER_SIGHT, MONSTER_STEP_MS } from '../dist-server/rules.js';
import { canStand, clearStep, type Point } from '../dist-server/terrain.js';
import { MOB_RESPAWN_MS, MONSTER_CAMPS, MONSTERS, NPCS, PORTALS, type MonsterCamp } from '../dist-server/world.js';
import { boot, waitFor } from './helpers.ts';

type Actor = Point & { map: string };
type Mob = Actor & { id: string; name: string; level: number; hp: number; maxHp: number; alive: boolean; returning?: boolean };
const MELEE = 64, LEASH = 500, FEET = 42;
const feet = (x: number, y: number) => ({ x, y: y - FEET });
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** The same numbers on every run (mulberry32). */
function seeded(seed: number) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const camp = (over: Partial<MonsterCamp> = {}): MonsterCamp => ({
  id: 'test', map: 'village', x: 700, y: 900, radius: 180, count: 7, species: [{ name: 'Linh Thỏ', level: 1, maxHp: 50 }], ...over,
});
const crowd = (n: number, at: Actor): Actor[] => Array.from({ length: n }, () => ({ ...at }));

function world(camps: MonsterCamp[], random: () => number) {
  const rules = new MonsterCamps<Mob>(camps, random), mobs: Mob[] = [], resets: string[] = [], shots: string[] = [];
  let now = 0;
  return {
    rules, mobs, resets, shots,
    alive: () => mobs.filter(m => m.alive),
    populate(at: number, players: Actor[] = [], npcs: Actor[] = []) {
      rules.populate(at, players, players, npcs, spawn => { const mob = { ...spawn, alive: true }; mobs.push(mob); return mob; });
    },
    kill(mob: Mob, at: number) { mob.hp = 0; mob.alive = false; assert.ok(rules.killed(mob.id, at)); },
    /** One pass; fails when a monster stands in, or went through, something solid. */
    move(players: Actor[] = []) {
      const before = mobs.map(m => ({ x: m.x, y: m.y }));
      now += MONSTER_STEP_MS;
      rules.move(now, players.map((player, i) => ({ id: String(i), player })), MELEE, LEASH, m => { resets.push(m.id); }, m => { shots.push(m.id); });
      mobs.forEach((m, i) => {
        assert.ok(canStand(m.map, m), `${m.id} stands in an obstacle at ${m.x},${m.y}`);
        assert.ok(clearStep(m.map, before[i], m), `${m.id} crossed an obstacle at ${m.x},${m.y}`);
      });
    },
  };
}
/** With every random number 0 the first monster appears in the very centre, and no other one finds room. */
const single = (over: Partial<MonsterCamp>) => {
  const w = world([camp(over)], () => 0);
  w.populate(0);
  assert.equal(w.mobs.length, 1);
  return { ...w, mob: w.mobs[0] };
};

test('monsters appear on free ground inside their camp, away from players, people and gates', () => {
  let spawned = 0;
  for (const map of new Set(MONSTERS.map(m => m.map))) {
    const { x, y } = MONSTERS.find(m => m.map === map)!, here = camp({ map, x, y });
    const players = [0, 1, 2, 3].map(i => ({ map, x: x + i * 30, y })), npcs = NPCS.filter(n => n.map === map);
    for (let seed = 1; seed <= 10; seed++) {
      const w = world([here], seeded(seed));
      for (let i = 0; i < 5; i++) w.populate(i * 1000, players, npcs);
      spawned += w.mobs.length;
      assert.ok(w.mobs.length <= here.count);
      for (const m of w.mobs) {
        const where = `${map} ${m.x},${m.y}`;
        assert.ok(canStand(map, m), `${where} is blocked`);
        assert.ok(gap(m, here) <= here.radius + 1e-6, `${where} is outside the camp`);
        for (const p of players) assert.ok(gap(m, p) >= SPAWN_CLEARANCE, `${where} is on top of a player`);
        for (const n of npcs) assert.ok(gap(m, n) >= MONSTER_SIGHT, `${where} is too close to ${n.id}`);
        for (const g of PORTALS) {
          if (g.map === map) assert.ok(gap(m, g) >= MONSTER_SIGHT, `${where} is too close to ${g.id}`);
          if (g.to === map) assert.ok(gap(m, { x: g.tx, y: g.ty }) >= MONSTER_SIGHT, `${where} is too close to the landing of ${g.id}`);
        }
      }
    }
  }
  assert.ok(spawned > 100, `only ${spawned} monsters found room`);
});

test('a camp holds more monsters, and brings them back sooner, the more people hunt there', () => {
  const times = Array.from({ length: 30 }, (_, hunters) => campRespawnMs(hunters));
  assert.equal(times[0], 20_000);
  assert.equal(Math.min(...times), 8_000);
  times.slice(1).forEach((ms, i) => assert.ok(ms <= times[i] && ms >= 8_000));
  assert.ok(campRespawnMs(3) < campRespawnMs(1));
  assert.deepEqual([0, 1, 4, 50].map(n => campPopulation(camp(), n)), [3, 4, 7, 7]);

  for (const [hunters, ms] of [[0, 20_000], [1, 17_000], [4, 8_000], [9, 8_000]]) {
    const w = world([camp()], seeded(7)), players = crowd(hunters, { map: 'village', x: 1000, y: 900 }), full = campPopulation(camp(), hunters);
    for (let i = 0; i < 10; i++) w.populate(i, players);
    assert.equal(w.alive().length, full);
    const mob = w.mobs[0];
    w.kill(mob, 1000);
    for (let i = 0; i < 10; i++) w.populate(1000 + ms - 1, players);
    assert.deepEqual([w.alive().length, mob.alive], [full - 1, false], `${hunters} hunters: too early`);
    for (let i = 0; i < 10; i++) w.populate(1000 + ms, players); // a try may find no room
    assert.deepEqual([w.alive().length, w.mobs.length, mob.alive, mob.hp], [full, full, true, mob.maxHp], `${hunters} hunters: the same monster is back`);
  }
});

test('a camp shrinks once nobody watches, but not below what a quiet camp holds', () => {
  const w = world([camp()], seeded(3)), players = crowd(4, { map: 'village', x: 1000, y: 900 });
  for (let i = 0; i < 10; i++) w.populate(i, players);
  assert.equal(w.alive().length, 7);
  const watching = [{ map: 'village', x: 1500, y: 900 }]; // too far to hunt here, near enough to see
  w.populate(100, watching);
  assert.equal(w.alive().length, 7);
  w.mobs.filter(m => m.id.endsWith(':0') || m.id.endsWith(':1')).forEach(m => w.kill(m, 200));
  const hurt = w.alive().at(-1)!; hurt.hp--;
  w.populate(300);
  assert.equal(w.alive().length, 3);
  assert.ok(hurt.alive, 'a hurt monster vanished');
  // Those sent away wait like the killed ones, so stepping in and out does not refill a camp.
  w.populate(400, players);
  assert.equal(w.alive().length, 3);
  for (let i = 0; i < 10; i++) w.populate(8_300 + i, players);
  assert.equal(w.alive().length, 7);
});

test('resting monsters stroll about inside the camp', () => {
  const w = world([camp()], seeded(5)), players = crowd(4, { map: 'village', x: 1000, y: 900 });
  for (let i = 0; i < 10; i++) w.populate(i, players);
  const start = w.mobs.map(m => ({ x: m.x, y: m.y })), far = w.mobs.map(() => 0);
  for (let i = 0; i < 1500; i++) {
    w.move();
    w.mobs.forEach((m, k) => {
      far[k] = Math.max(far[k], gap(m, start[k]));
      assert.ok(!m.returning && gap(m, camp()) <= camp().radius + 1e-6);
    });
  }
  assert.ok(far.every(d => d > 20), `they only fidget: ${far.map(Math.round)}`);
  assert.equal(w.resets.length, 0);
});

test('a monster goes round the town wall through the gate', () => {
  const w = single({ ...feet(930, 900), radius: 40 }), prey = { map: 'village', ...feet(1110, 900) };
  assert.ok(!clearStep('village', w.mob, prey), 'the wall must be in between');
  const near = () => gap(w.mob, prey) <= MELEE && clearStep('village', w.mob, prey);
  for (let i = 0; i < 100 && !near(); i++) { w.move([prey]); assert.ok(!w.mob.returning, 'gave up'); }
  assert.ok(near(), `stuck at ${w.mob.x},${w.mob.y}`);
  for (let i = 0; i < 100 && !w.resets.length; i++) w.move(); // and back the same way
  assert.deepEqual([w.mob.x, w.mob.y, !!w.mob.returning], [feet(930, 900).x, feet(930, 900).y, false]);
});

test('with a river in between and the bridge far away it returns to its camp and stays there for a while', () => {
  const home = feet(1800, 1810), w = single({ ...home, radius: 60 }), prey = { map: 'village', ...feet(1800, 2020) };
  assert.ok(gap(home, prey) < MONSTER_SIGHT);
  w.mob.hp = 10;
  let far = 0;
  for (let i = 0; i < 100 && !w.resets.length; i++) { w.move([prey]); far = Math.max(far, gap(w.mob, home)); }
  assert.ok(far > 0, 'it never tried');
  assert.deepEqual([w.mob.x, w.mob.y, w.mob.hp, w.resets.length], [home.x, home.y, w.mob.maxHp, 1]);
  for (let i = 0; i < 5; i++) { w.move([prey]); assert.deepEqual([w.mob.x, w.mob.y], [home.x, home.y]); }
  assert.equal(w.shots.length, 0, 'shot across the river');
});

test('running in circles never ends a chase; the leash does, and then the damage is forgotten', () => {
  const w = single({ map: 'open-field', x: 800, y: 600 }), prey = { map: 'open-field', x: 1000, y: 600 };
  w.mob.hp = 10;
  for (let i = 0; i < 300; i++) {
    prey.x = 800 + 200 * Math.cos(i / 6); prey.y = 600 + 200 * Math.sin(i / 6);
    w.move([prey]);
    assert.ok(!w.mob.returning && w.mob.hp === 10, `gave up after ${i} steps`);
  }
  for (let i = 0; i < 100 && !w.mob.returning; i++) { prey.x = w.mob.x + 100; prey.y = w.mob.y; w.move([prey]); }
  assert.ok(w.mob.returning && gap(w.mob, { x: 800, y: 600 }) > LEASH - 50);
  assert.equal(w.resets.length, 0);
  for (let i = 0; i < 100 && w.mob.returning; i++) w.move([prey]); // the prey is still there, but it goes home first
  assert.deepEqual([w.mob.x, w.mob.y, w.mob.hp, w.resets], [800, 600, w.mob.maxHp, [w.mob.id]]);
});

test('the live game has no camps yet: every monster keeps its id, its place and its 6 seconds', async () => {
  assert.deepEqual(MONSTER_CAMPS, []);
  assert.equal(MOB_RESPAWN_MS, 6_000);
  const { player, ws, close } = await boot();
  try {
    const room = await new Client(ws).joinOrCreate('world', { token: (await player()).token });
    room.onMessage('*', () => {});
    await waitFor(() => (room.state as any)?.players?.get(room.sessionId), 'join');
    const { monsters } = (matchMaker.getLocalRoomById(room.roomId) as any).state;
    for (const { id, map, name, x, y } of MONSTERS) {
      const m = monsters.get(id);
      assert.deepEqual([m?.map, m?.name, m?.spawnX, m?.spawnY], [map, name, x, y], id);
    }
    assert.ok(![...monsters.keys()].some(id => String(id).startsWith('camp:')));
    await room.leave();
  } finally { await close(); }
});
