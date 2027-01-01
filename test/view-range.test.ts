// Within a map a client receives only who is near, plus its party and the world boss (src/server/view-range.ts).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';
import { VIEW_H, ZOOM_LEVELS, viewWidth } from '../src/client/view.ts';

const { player, ws, close } = await boot();
after(close);
const { HIDE_MARGIN, NearGrid, SCREEN, SHOW_MARGIN, inRange } = await import('../dist-server/view-range.js');
const { Monster } = await import('../dist-server/WorldRoom.js');
const { MONSTERS } = await import('../dist-server/world.js');
const { mapSize } = await import('../dist-server/map-size.js');
const PRIVATE = ['spiritStones', 'cultivation', 'huntUsed', 'artifact', 'honor', 'mp', 'maxMp', 'bonus', 'power', 'kills', 'sessionSeq', 'onboardingStep'];
// For somebody at the left edge of the village, where the window stops: from which x on others are not sent, or not any more.
const SHOW_X = SCREEN.width + SHOW_MARGIN, HIDE_X = SCREEN.width + HIDE_MARGIN;

type Thing = { id: string; map: string; x: number; y: number; partyId?: string; channel?: number };
const thing = (id: string, x: number, y = 0, more: Partial<Thing> = {}): Thing => ({ id, map: 'm', x, y, ...more });
/** One viewer on a grid: `look` runs a patch and says who appeared and who went. */
function viewer(me: Thing, others: Thing[], landmark?: Thing) {
  const grid = new NearGrid<Thing>(), seen = new Set<Thing>();
  const look = () => {
    const shown: string[] = [], hidden: string[] = [];
    grid.sync([me, ...others]);
    if (grid.stirred(me.map, me.channel)) grid.update(me, seen, landmark, e => { shown.push(e.id); }, e => { hidden.push(e.id); });
    grid.settle();
    return { shown: shown.sort(), hidden: hidden.sort() };
  };
  return { look, seen, grid };
}

test('the screen of the server is the largest one the client can show', () => {
  let widest = 0, highest = 0;
  for (const { zoom } of ZOOM_LEVELS) for (const [w, h] of [[812, 375], [1920, 1080], [3440, 1440], [7680, 1080]]) {
    widest = Math.max(widest, viewWidth(w, h, zoom, 1e6) / zoom); highest = Math.max(highest, VIEW_H / zoom);
  }
  assert.deepEqual(SCREEN, { width: Math.ceil(widest), height: Math.ceil(highest) });
  assert.ok(HIDE_MARGIN > SHOW_MARGIN && SHOW_MARGIN > 0);
});

test('whatever a window can show is sent, with room to spare, wherever its player stands', () => {
  const stop = (at: number, view: number, map: number) => map <= view ? map / 2 : Math.max(view / 2, Math.min(map - view / 2, at)); // the camera
  const spare = SHOW_MARGIN - 1;
  for (const map of ['village', 'cave']) {
    const { width, height } = mapSize(map);
    for (const { zoom } of ZOOM_LEVELS) for (const [w, h] of [[812, 375], [1024, 768], [1920, 1080], [7680, 1080]]) {
      const vw = viewWidth(w, h, zoom, width) / zoom, vh = VIEW_H / zoom;
      for (let x = 0; x <= width; x += 100) for (let y = 0; y <= height; y += 100) {
        const cx = stop(x, vw, width), cy = stop(y, vh, height);
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
          const corner = { x: cx + sx * (Math.min(vw, width) / 2 + spare), y: cy + sy * (Math.min(vh, height) / 2 + spare) };
          assert.ok(inRange({ map, x, y }, corner, false), `${map} ${w}x${h} at ${zoom}, player ${x},${y}`);
        }
      }
    }
  }
});

test('most of the village is not sent to somebody in the middle of it', () => {
  const { width, height } = mapSize('village'), me = { map: 'village', x: width / 2, y: height / 2 };
  let sent = 0, all = 0;
  for (let x = 25; x < width; x += 50) for (let y = 25; y < height; y += 50) { all++; if (inRange(me, { x, y }, false)) sent++; }
  assert.ok(sent / all < 0.45, `${Math.round(sent / all * 100)}% of the map`);
});

test('somebody walking to and fro at the edge appears once and goes once', () => {
  const map = 'village', me = thing('me', 0, 0, { map }), other = thing('other', SHOW_X + 1, 0, { map }), { look } = viewer(me, [other]);
  assert.deepEqual(look(), { shown: [], hidden: [] });
  other.x = SHOW_X - 1;
  assert.deepEqual(look(), { shown: ['other'], hidden: [] });
  for (const x of [SHOW_X + 50, SHOW_X - 50, HIDE_X - 1, SHOW_X + 1]) { other.x = x; assert.deepEqual(look(), { shown: [], hidden: [] }, String(x)); }
  other.x = HIDE_X + 1;
  assert.deepEqual(look(), { shown: [], hidden: ['other'] });
  for (const x of [HIDE_X - 50, SHOW_X + 1, HIDE_X + 50]) { other.x = x; assert.deepEqual(look(), { shown: [], hidden: [] }, String(x)); }
});

test('the grid finds exactly those a comparison of every pair finds', () => {
  let seed = 7; const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 * n;
  const others = Array.from({ length: 300 }, (_, i) => thing(`t${i}`, random(8192), random(5120), { map: i % 5 ? 'village' : 'n' }));
  const me = thing('me', 4000, 2500, { map: 'village' }), { look, seen } = viewer(me, others), want = new Set<Thing>();
  for (let turn = 0; turn < 40; turn++) {
    for (const e of [me, ...others]) { e.x = Math.max(0, Math.min(8192, e.x + random(800) - 400)); e.y = Math.max(0, Math.min(5120, e.y + random(800) - 400)); }
    if (turn === 20) me.map = 'n';
    look();
    for (const e of others) if (e.map === me.map && inRange(me, e, want.has(e))) want.add(e); else want.delete(e);
    assert.deepEqual([...seen].map(e => e.id).sort(), [...want].map(e => e.id).sort(), `turn ${turn}`);
  }
});

test('the party and the landmark are seen from anywhere on the map, and only there', () => {
  const me = thing('me', 0, 0, { partyId: 'p' }), mate = thing('mate', 9000, 0, { partyId: 'p' }), boss = thing('boss', 9000), stranger = thing('stranger', 9000, 0, { partyId: 'q' });
  const { look } = viewer(me, [mate, boss, stranger], boss);
  assert.deepEqual(look(), { shown: ['boss', 'mate'], hidden: [] });
  mate.partyId = '';
  assert.deepEqual(look(), { shown: [], hidden: ['mate'] }, 'left the party');
  mate.partyId = 'p'; mate.map = 'n';
  assert.deepEqual(look(), { shown: [], hidden: [] }, 'on another map');
  mate.map = 'm'; boss.map = 'n';
  assert.deepEqual(look(), { shown: ['mate'], hidden: ['boss'] });
  me.partyId = '';
  assert.deepEqual(look(), { shown: [], hidden: ['mate'] }, 'we left it');
});

test('who is deleted is forgotten without being hidden, and a still map costs nothing', () => {
  const me = thing('me', 0), gone = thing('gone', 10), others = [gone, thing('stays', 20)], { look, seen, grid } = viewer(me, others);
  look();
  grid.sync([me, ...others]);
  assert.equal(grid.stirred('m'), false);
  others.shift();
  assert.deepEqual(look(), { shown: [], hidden: [] });
  assert.deepEqual([...seen].map(e => e.id), ['stays']);
});

async function enter(token: string) {
  const watch = (room: any) => {
    const leaks: string[] = [];
    let key = '', seen = '', flips = 0; // how often `key` came or went
    room.onMessage('*', () => {});
    const self = () => room.state?.players?.get(room.sessionId);
    const person = (id: string) => room.state.players.get(id), mob = (id: string) => room.state.monsters.get(id);
    room.onStateChange(() => {
      room.state.players?.forEach((p: any, id: string) => {
        if (id !== room.sessionId) for (const field of PRIVATE) if (p[field] !== undefined) leaks.push(`${field} of ${p.name}`);
      });
      const now = key && String(!!(mob(key) ?? person(key)));
      if (now !== seen) { seen = now; flips++; }
    });
    const count = (id: string) => { key = id; seen = String(!!(mob(id) ?? person(id))); flips = 0; return () => flips; };
    return { room, id: room.sessionId as string, self, person, mob, leaks, count };
  };
  const w = watch(await new Client(ws).joinOrCreate('world', { token }));
  await waitFor(w.self, 'join');
  const world = matchMaker.getLocalRoomById(w.room.roomId) as any;
  return { ...w, world, watch, at: (x: number, y = 2300, map = 'village') => Object.assign(world.state.players.get(w.id), { map, x, y }) };
}
/** Longer than a few patches, for what must not happen. */
const settle = () => sleep(250);

test('a monster out of range is not sent, does not flicker at the edge and returns as it is now', async () => {
  const a = await enter((await player()).token), mob = a.world.state.monsters.get('mob-2');
  const put = (x: number) => Object.assign(mob, { x, y: 2300, spawnX: x, spawnY: 2300, returning: false });
  a.at(200); put(HIDE_X + 40);
  await waitFor(() => !a.mob('mob-2'), 'out of range');
  for (const m of a.world.state.monsters.values()) if (m.map === 'village' && !inRange({ map: 'village', x: 200, y: 2300 }, m, true)) assert.equal(a.mob(m.id), undefined, m.id);

  put(SHOW_X - 40);
  await waitFor(() => a.mob('mob-2'), 'in range');
  const flips = a.count('mob-2');
  for (let i = 0; i < 8; i++) { put(SHOW_X + (i % 2 ? -40 : 40)); await sleep(70); }
  put(HIDE_X - 40); await settle();
  assert.equal(flips(), 0, 'it stayed all the while');
  assert.ok(Math.abs(a.mob('mob-2').x - (HIDE_X - 40)) < 0.01, 'and its steps still arrive');

  put(HIDE_X + 40);
  await waitFor(() => !a.mob('mob-2'), 'gone');
  mob.hp = 7; put(SHOW_X + 40); await settle();
  assert.equal(a.mob('mob-2'), undefined, 'not back before it is really near');
  put(SHOW_X - 40);
  await waitFor(() => a.mob('mob-2'), 'back');
  assert.deepEqual([a.mob('mob-2').hp, a.mob('mob-2').alive, a.mob('mob-2').maxHp], [7, true, mob.maxHp]);

  // It dies out of sight, and rises out of sight. This time it is the player who walks away.
  put(SHOW_X - 40); mob.alive = false; mob.hp = 0;
  await waitFor(() => a.mob('mob-2')?.alive === false, 'seen dead');
  a.at(200, 600);
  await waitFor(() => !a.mob('mob-2'), 'the player went away');
  mob.hp = mob.maxHp; mob.alive = true; a.at(200);
  await waitFor(() => a.mob('mob-2'), 'the player is back');
  assert.deepEqual([a.mob('mob-2').hp, a.mob('mob-2').alive], [mob.maxHp, true]);
  a.at(200, 600);
  await waitFor(() => !a.mob('mob-2'), 'away again');
  mob.hp = 0; mob.alive = false; a.at(200);
  await waitFor(() => a.mob('mob-2'), 'back at a dead one');
  assert.deepEqual([a.mob('mob-2').hp, a.mob('mob-2').alive], [0, false]);
  await a.room.leave();
});

test('far players are hidden, the party and the world boss are not, and nobody gets private numbers', async () => {
  const a = await enter((await player({ spirit_stones: 777 })).token), b = await enter((await player()).token);
  const { world } = a, party = (id: string, partyId: string) => { world.state.players.get(id).partyId = partyId; };
  a.at(100); b.at(4300);
  await waitFor(() => !a.person(b.id) && !b.person(a.id), 'too far apart');
  party(a.id, 'one'); party(b.id, 'two'); await settle();
  assert.equal(a.person(b.id), undefined, 'another party');
  party(b.id, 'one');
  await waitFor(() => a.person(b.id) && b.person(a.id), 'the same party');
  b.at(4300, 2200);
  await waitFor(() => a.person(b.id).y === 2200, 'and its steps arrive');
  party(b.id, '');
  await waitFor(() => !a.person(b.id) && !b.person(a.id), 'left the party');

  world.worldBoss.tick = async () => {}; // the schedule would send it away at this hour
  world.addMonster(Object.assign(new Monster(), { id: 'world-boss', name: 'Cổ Lôi Giao', map: 'village', x: 4300, y: 2300, hp: 50, maxHp: 50, boss: true }));
  world.state.players.get(b.id).map = 'cave'; // out of its reach
  await waitFor(() => a.mob('world-boss'), 'the world boss');
  world.state.monsters.get('world-boss').hp = 40;
  await waitFor(() => a.mob('world-boss').hp === 40, 'its health');
  assert.equal(b.mob('world-boss'), undefined, 'not on another map');
  world.state.monsters.delete('world-boss');
  await waitFor(() => !a.mob('world-boss'), 'it is over');

  b.at(300);
  await waitFor(() => a.person(b.id) && b.person(a.id), 'neighbours');
  await settle();
  assert.equal(a.self().spiritStones, 777, 'the owner still gets them');
  assert.deepEqual([...a.leaks, ...b.leaks], []);
  await Promise.all([a.room.leave(), b.room.leave()]);
});

test('a teleport, a new map, a new login and a reconnection show who is near the new place', async () => {
  const a = await enter((await player()).token), b = await enter((await player()).token), { world } = a;
  const near = (w: typeof a) => {
    const me = world.state.players.get(w.id), ids: string[] = [];
    for (const m of world.state.monsters.values()) if (m.map === me.map && inRange(me, m, false)) ids.push(m.id);
    return ids.sort().join();
  };
  const got = (room: any) => [...room.state.monsters.keys()].sort().join();
  b.at(4300);
  a.at(800, 620, 'sect');
  await waitFor(() => a.self().map === 'sect' && got(a.room) === near(a) && !a.person(b.id), 'the sect');
  assert.equal(a.room.state.monsters.size, MONSTERS.filter((m: any) => m.map === 'sect').length, 'a map of the usual size is sent whole');
  a.room.send('teleport', 'village');
  await waitFor(() => a.self().map === 'village' && got(a.room) === near(a), 'the village');
  assert.equal(a.person(b.id), undefined, 'b stands far from the gate');
  a.at(4200);
  await waitFor(() => a.person(b.id) && b.person(a.id), 'beside b');
  a.at(100);
  await waitFor(() => !a.person(b.id) && !b.person(a.id), 'across the map in one patch');

  const c = await enter((await player({ map: 'village', x: 4300, y: 2200 })).token);
  await waitFor(() => c.person(b.id) && b.person(c.id), 'the newcomer and its neighbour');
  await settle();
  assert.deepEqual([c.person(a.id), a.person(c.id)], [undefined, undefined]);

  const token = a.room.reconnectionToken;
  a.room.reconnection.enabled = false;
  await a.room.leave(false);
  const back = a.watch(await new Client(ws).reconnect(token));
  await waitFor(() => back.self()?.map === 'village' && got(back.room) === near(a), 'reconnected');
  await settle();
  assert.equal(back.person(b.id), undefined);
  a.at(4200);
  await waitFor(() => back.person(b.id) && b.person(a.id), 'and the view still follows');
  assert.deepEqual([...a.leaks, ...b.leaks, ...c.leaks, ...back.leaks], []);
  await Promise.all([back.room.leave(), b.room.leave(), c.room.leave()]);
});

test('a channel move swaps even party members and keeps a shared boss', () => {
  const me = thing('me', 0, 0, { map: 'village', channel: 1, partyId: 'team' });
  const { look } = viewer(me, [
    { ...me, id: 'first' }, { ...me, id: 'second', channel: 2 },
    { ...me, id: 'boss', channel: 0, partyId: '' },
  ]);
  assert.deepEqual(look(), { shown: ['boss', 'first'], hidden: [] });
  me.channel = 2;
  assert.deepEqual(look(), { shown: ['second'], hidden: ['first'] });
});
