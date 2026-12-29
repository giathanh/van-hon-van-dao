// A new character must not beat a high boss by keeping its distance (issue #224), and must still beat the monsters outside the village.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);
const dist = (file: string) => import(pathToFileURL(path.resolve(process.env.TEST_DIST || 'dist-server', file)).href);
const { MONSTERS } = await dist('world.js'), { isBelow, realmOfMap } = await dist('stats.js');

type Point = { x: number; y: number };
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** What a new player gets for free: the first yi jing and three origins. */
const FREE = { yiJing: 'Sinh Tử', origins: ['Kim', 'Mộc', 'Thủy'] };

async function enter(at: { map: string } & Point, state: object = FREE) {
  const account = await player(at, state), room = await new Client(ws).joinOrCreate('world', { token: account.token });
  room.onMessage('*', () => {});
  const self = () => room.state?.players?.get(room.sessionId);
  await waitFor(self, 'join');
  return { room, self, mob: (id: string) => [...room.state.monsters.values()].find((m: any) => m.id === id) as any };
}

/** Plays as well as anybody can: runs round and round, wide enough never to be caught and close enough for the plain attack to reach (190 px). Strikes and heals the moment anything is ready. Each fight has open ground of its own, without houses or other bosses. */
async function kite(id: string, seconds: number) {
  const den = { x: 800, y: 550 }, map = 'arena-' + id;
  let radius = 245;
  const at = (angle: number) => ({ x: den.x + Math.cos(angle) * radius, y: den.y + Math.sin(angle) * radius });
  const { room, self, mob } = await enter({ map: 'village', x: 2200, y: 986 });
  const world = matchMaker.getLocalRoomById(room.roomId) as any, boss = [...world.state.monsters.values()].find((m) => m.id === id);
  Object.assign(boss, { map, ...den, spawnX: den.x, spawnY: den.y });
  Object.assign(world.state.players.get(room.sessionId), { map, ...at(0) });
  await waitFor(() => self().map === map && mob(id).map === map, 'the arena');
  const start = Date.now(), full = self().hp;
  let taken = 0, last = full, tick = 0;
  while (Date.now() - start < seconds * 1000 && self().hp > 0 && mob(id).alive) {
    const me = { x: self().x, y: self().y };
    radius = Math.max(60, Math.min(250, radius + (gap(me, mob(id)) > 180 ? -4 : 4)));
    room.send('move', at(Math.atan2(me.y - den.y, me.x - den.x) + 0.35));
    if (tick++ % 2 === 0) {
      if (self().hp <= full - 25) { room.send('skill', 'e'); room.send('artifact'); }
      for (const s of ['r', 'normal']) room.send('skill', s);
      if (self().mp > 50) room.send('skill', 'q');
    }
    if (self().hp < last) taken += last - self().hp;
    last = self().hp;
    await sleep(40);
  }
  const result = { id, won: !mob(id).alive, seconds: (Date.now() - start) / 1000, taken };
  await room.leave();
  return result;
}

test('keeping its distance does not let a new character beat a monster above level 20', async () => {
  const high = MONSTERS.filter((m: any) => m.level > 20);
  assert.ok(high.some((m: any) => m.boss) && high.some((m: any) => !m.boss));
  const fights = await Promise.all(high.map((m: any) => kite(m.id, 50)));
  for (const f of fights) assert.ok(!f.won, `${f.id} was beaten in ${f.seconds} s, ${f.taken} damage taken`);
});

for (const [kind, at] of [['rabbits', { x: 640, y: 960 }], ['foxes', { x: 3740, y: 1010 }]] as const) {
  test(`the ${kind} outside the village stay a fair fight for a new character`, async () => {
    const { room, self } = await enter({ map: 'village', ...at }, {}); // where the road from the gate meets them (three foxes come into reach), with the starting gear only
    const alive = new Map<string, boolean>(), start = Date.now();
    let kills = 0;
    while (Date.now() - start < 15_000) {
      room.send('skill', 'normal'); if (self().hp < 100) room.send('skill', 'e');
      for (const m of [...room.state.monsters.values()] as any[]) { if (alive.get(m.id) && !m.alive) kills++; alive.set(m.id, m.alive); }
      assert.ok(self().hp > 0, `down after ${kills} kills`);
      await sleep(60);
    }
    assert.ok(kills >= 3, `only ${kills} kills`);
    await room.leave();
  });
}

test('a boss drawn too far runs home, heals and leaves people alone on the way', async () => {
  const { room, self, mob } = await enter({ map: 'village', x: 2200, y: 986 }), shots: any[] = [];
  room.onMessage('vfx', (v) => { if (v.skill === 'shot') shots.push(v); });
  const world = matchMaker.getLocalRoomById(room.roomId) as any, boss = [...world.state.monsters.values()].find((m) => m.id === 'mob-8'), map = 'arena-leash';
  Object.assign(boss, { map, x: 1000, y: 550, spawnX: 480, spawnY: 550, hp: 10 });
  Object.assign(world.state.players.get(room.sessionId), { map, x: 1200, y: 550 });
  await waitFor(() => self().map === map && mob('mob-8').x < 520, 'the boss at home', 6000);
  await waitFor(() => mob('mob-8').hp === mob('mob-8').maxHp, 'full health');
  assert.deepEqual([shots.length, self().hp], [0, self().maxHp]);

  // Back in sight: the shot names both ends, so the client can draw where it came from.
  Object.assign(world.state.players.get(room.sessionId), { x: 780, y: 550 });
  const shot = await waitFor(() => shots[0], 'a shot');
  assert.equal(shot.from, boss.name);
  assert.ok(shot.x < shot.tx && shot.dmg === 4 + boss.level * 2 && self().hp === self().maxHp, 'announced before it lands');
  await waitFor(() => self().hp < self().maxHp, 'the hit', 1500);
  await room.leave();
});

test('every map names the realm of its weakest monster, and a client learns it for maps whose monsters it never receives', async () => {
  const { room } = await enter({ map: 'village', x: 2200, y: 986 });
  assert.equal([...(room.state as any).portals].find((p) => p.to === 'dapthien').realm, 'Đạp Thiên');
  await room.leave();
  assert.equal(realmOfMap('village', MONSTERS), 'Ngưng Khí');
  assert.equal(realmOfMap('sect', MONSTERS), 'Kết Đan');
  assert.equal(realmOfMap('dapthien', MONSTERS), 'Đạp Thiên');
  assert.equal(realmOfMap('nongtrai', MONSTERS), '');
  assert.ok(isBelow('Ngưng Khí', 'Kết Đan') && !isBelow('Kết Đan', 'Kết Đan'));
});
