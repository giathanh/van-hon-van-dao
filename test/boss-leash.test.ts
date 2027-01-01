// A new character must still beat the monsters outside the village (issue #224), and a boss drawn too far goes home. See also boss-kite.test.ts.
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
/** What a new player gets for free: the first yi jing and three origins. */
const FREE = { yiJing: 'Sinh Tử', origins: ['Kim', 'Mộc', 'Thủy'] };

async function enter(at: { map: string } & Point, state: object = FREE) {
  const account = await player(at, state), room = await new Client(ws).joinOrCreate('world', { token: account.token });
  room.onMessage('*', () => {});
  const self = () => room.state?.players?.get(room.sessionId);
  await waitFor(self, 'join');
  return { room, self, mob: (id: string) => [...room.state.monsters.values()].find((m: any) => m.id === id) as any };
}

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
  Object.assign(boss, { map, channel: 0, x: 1000, y: 550, spawnX: 480, spawnY: 550, hp: 10 });
  Object.assign(world.state.players.get(room.sessionId), { map, x: 1200, y: 550 });
  await waitFor(() => self().map === map && mob('mob-8')?.x < 520, 'the boss at home', 6000);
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
  assert.equal([...(room.state as any).portals].find((p) => p.to === 'dapthien').realm, 'Chí Tôn');
  await room.leave();
  assert.equal(realmOfMap('village', MONSTERS), 'Khai Hồn');
  assert.equal(realmOfMap('sect', MONSTERS), 'Ngưng Hồn');
  assert.equal(realmOfMap('dapthien', MONSTERS), 'Chí Tôn');
  assert.equal(realmOfMap('nongtrai', MONSTERS), '');
  assert.ok(isBelow('Khai Hồn', 'Ngưng Hồn') && !isBelow('Ngưng Hồn', 'Ngưng Hồn'));
});
