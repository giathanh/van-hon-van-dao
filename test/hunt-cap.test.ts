// Cultivation from fighting is paid in full up to a daily cap that only the server counts (issue #428).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, waitFor } from './helpers.ts';
import { huntDailyCap, splitReward } from '../dist-server/rules.js';

const { player, pool, ws, close } = await boot();
after(close);
const { periodStamps } = await import('../dist-server/character.js'); // after boot(), which names the database

type Hero = Awaited<ReturnType<typeof player>>;
const CAP = huntDailyCap('Khai Hồn');
const hunted = (gained: number, day = periodStamps().daily) => ({ hunt: { day, gained } });
const hero = (gained: number, day?: string, set = {}) => player({ x: 569, y: 817, spirit_stones: 0, cultivation: 0, ...set }, hunted(gained, day));
async function enter(h: Hero, roomId?: string) {
  const room: any = roomId ? await new Client(ws).joinById(roomId, { token: h.token }) : await new Client(ws).create('world', { token: h.token });
  const toasts: string[] = [], gains: any[] = [];
  room.onMessage('*', () => {}); room.onMessage('toast', (m: string) => toasts.push(m)); room.onMessage('gain', (m: any) => gains.push(m));
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  const world = matchMaker.getLocalRoomById(room.roomId) as any, self = world.state.players.get(room.sessionId);
  /** The reward of mob-0, a Linh Thỏ worth 8 stones and 35 cultivation, shared by these damages. */
  const kill = (dealt: [string, number][]) => world.payKill(world.state.monsters.get('mob-0'), dealt[0][0], new Map(dealt));
  return { room, world, self, toasts, gains, kill };
}
const told = (toasts: string[]) => toasts.filter((t) => t.includes('Hôm nay đã săn đủ')).length;

test('crossing the cap is told once, and only cultivation shrinks after it', async () => {
  const one = await enter(await hero(CAP - 15)), id = one.room.sessionId;
  one.kill([[id, 55]]);
  assert.deepEqual([one.self.cultivation, one.self.spiritStones, one.self.huntUsed], [15 + 5, 8, CAP]);
  one.kill([[id, 55]]);
  assert.deepEqual([one.self.cultivation, one.self.spiritStones, one.self.kills], [20 + 9, 16, 2]);
  await waitFor(() => one.gains.length === 2, 'gains');
  assert.deepEqual(one.gains.map((g) => g.cultivation), [20, 9], 'the auto-farm totals show what was paid');
  assert.equal(told(one.toasts), 1);
  await waitFor(() => one.room.state.players.get(id).huntUsed === CAP, 'the player sees the count');
  await one.room.leave();
});

test('neither joining again, nor a second login, nor a new realm starts the day over', async () => {
  const h = await hero(CAP - 35), one = await enter(h);
  one.kill([[one.room.sessionId, 55]]);
  assert.equal(one.self.huntUsed, CAP);
  const two = await enter(h, one.room.roomId); // takes over what the first session had not saved
  assert.equal(two.self.huntUsed, CAP);
  await two.room.leave();
  await waitFor(async () => (await h.me()).state.hunt.gained === CAP, 'saved');

  await pool.query("update characters set realm='Ngưng Hồn', layer=1 where name=$1", [h.name]);
  const three = await enter(h), before = three.self.cultivation;
  assert.equal(three.self.huntUsed, CAP);
  three.kill([[three.room.sessionId, 55]]);
  assert.deepEqual([three.self.cultivation - before, three.self.huntUsed], [35, CAP + 35], 'only the larger cap of the new realm is left');
  await three.room.leave();
});

test('a new day in Vietnam starts over, for a player who stays online too', async () => {
  const one = await enter(await hero(CAP, '2000-01-01'));
  assert.equal(one.self.huntUsed, 0);
  one.self.huntDay = '2000-01-01'; one.self.huntUsed = CAP;
  one.kill([[one.room.sessionId, 55]]);
  assert.deepEqual([one.self.cultivation, one.self.huntUsed], [35, 35]);
  await one.room.leave();
});

test('a shared monster is split as before, then each share meets its own cap and level', async () => {
  const a = await enter(await hero(0)), roomId = a.room.roomId;
  const b = await enter(await hero(CAP), roomId), c = await enter(await hero(0, undefined, { realm: 'Chí Tôn', layer: 9 }), roomId);
  a.kill([[a.room.sessionId, 20], [b.room.sessionId, 20], [c.room.sessionId, 15]]);
  // 35 is split 13 + 13 + 9 (or the like) before anything is taken off.
  const [x, y, z] = splitReward(35, [20, 20, 15]);
  assert.equal(x + y + z, 35);
  assert.deepEqual([a.self.cultivation, b.self.cultivation, c.self.cultivation], [x, Math.round(y / 4), Math.round(z / 10)]);
  assert.equal(a.self.spiritStones + b.self.spiritStones + c.self.spiritStones, 8);
  await waitFor(() => c.toasts.some((t) => t.includes('tu vi còn 10%')), 'the strong one is told why');
  for (const r of [a, b, c]) await r.room.leave();
});

test('an old character keeps its realm, layer, cultivation and bag', async () => {
  const h = await player({ realm: 'Khai Hồn', layer: 9, cultivation: 1000 }, { inventory: { 'Linh Thảo': 7 } });
  const one = await enter(h);
  assert.deepEqual([one.self.realm, one.self.layer, one.self.cultivation], ['Khai Hồn', 9, 1000]);
  await one.room.leave();
  const c = await h.me();
  assert.deepEqual([c.realm, c.layer, c.cultivation, c.state.inventory['Linh Thảo']], ['Khai Hồn', 9, 1000, 7]);
});
