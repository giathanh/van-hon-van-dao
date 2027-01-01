// A new character must not beat a high boss by keeping its distance (issue #224). The rest of the issue is in boss-leash.test.ts:
// node runs files side by side, and these fights take 50 seconds of real time.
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
const { Monster } = await dist('WorldRoom.js');
const { MONSTERS } = await dist('world.js');

type Point = { x: number; y: number };
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** What a new player gets for free: the first yi jing and three origins. */
const FREE = { yiJing: 'Sinh Tử', origins: ['Kim', 'Mộc', 'Thủy'] };

async function enter(at: { map: string } & Point, state: object = FREE, weapon = 'Kiếm') {
  const account = await player({ ...at, weapon }, state), room = await new Client(ws).joinOrCreate('world', { token: account.token });
  room.onMessage('*', () => {});
  const self = () => room.state?.players?.get(room.sessionId);
  await waitFor(self, 'join');
  return { room, self, mob: (id: string) => [...room.state.monsters.values()].find((m: any) => m.id === id) as any };
}

/** Plays as well as anybody can: runs round and round, wide enough never to be caught and close enough for the plain attack to reach (240 px with a bow). Strikes and heals the moment anything is ready. Each fight has open ground of its own, without houses or other bosses. */
async function kite(source: string, seconds: number, weapon = 'Kiếm') {
  const id = weapon === 'Kiếm' ? source : source + '-' + weapon;
  const den = { x: 800, y: 550 }, map = 'arena-' + id;
  const bow = weapon === 'Cung';
  let radius = bow ? 295 : 245;
  const at = (angle: number) => ({ x: den.x + Math.cos(angle) * radius, y: den.y + Math.sin(angle) * radius });
  const { room, self, mob } = await enter({ map: 'village', x: 2200, y: 986 }, FREE, weapon);
  const world = matchMaker.getLocalRoomById(room.roomId) as any, boss = [...world.state.monsters.values()].find((m) => m.id === id);
  if (!boss) world.state.monsters.set(id, Object.assign(new Monster(), MONSTERS.find((m: any) => m.id === source), { id }));
  Object.assign(world.state.monsters.get(id), { map, channel: 0, ...den, spawnX: den.x, spawnY: den.y });
  Object.assign(world.state.players.get(room.sessionId), { map, ...at(0) });
  await waitFor(() => self().map === map && mob(id)?.map === map, 'the arena');
  const start = Date.now(), full = self().hp;
  let taken = 0, last = full, tick = 0;
  while (Date.now() - start < seconds * 1000 && self().hp > 0 && mob(id).alive) {
    const me = { x: self().x, y: self().y };
    radius = Math.max(60, Math.min(bow ? 300 : 250, radius + (gap(me, mob(id)) > (bow ? 230 : 180) ? -4 : 4)));
    room.send('move', at(Math.atan2(me.y - den.y, me.x - den.x) + 0.35));
    if (tick++ % 2 === 0) {
      if (self().hp <= full - 25) { room.send('skill', 'e'); room.send('artifact'); }
      for (const s of ['r', 'normal']) room.send('skill', s);
      if (self().mp > 50) room.send('skill', weapon === 'Thương' ? 'w' : 'q');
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
  const extra = [true, false].flatMap(boss => {
    const target = high.filter((m: any) => m.boss === boss).sort((a: any, b: any) => a.maxHp - b.maxHp)[0];
    return ['Bút', 'Thương', 'Cung'].map(weapon => kite(target.id, 50, weapon));
  });
  const fights = await Promise.all([...high.map((m: any) => kite(m.id, 50)), ...extra]);
  for (const f of fights) assert.ok(!f.won, `${f.id} was beaten in ${f.seconds} s, ${f.taken} damage taken`);
});
