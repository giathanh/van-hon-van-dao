// Meditation recovers health and spirit power and pays a little cultivation, up to a daily cap (issue #236).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';
import { MEDITATE_PAY_MS, meditationDailyCap, meditationGain, tribulationNeed } from '../dist-server/rules.js';
import { REALMS } from '../dist-server/stats.js';

const { player, pool, ws, close } = await boot();
after(close);

type Hero = Awaited<ReturnType<typeof player>>;
/** Joins `h`; `self` is the player on the server, `seen(room)` the one a client was told about. */
async function enter(h: Hero, roomId?: string) {
  const client = new Client(ws);
  const room: any = roomId ? await client.joinById(roomId, { token: h.token }) : await client.create('world', { token: h.token });
  const toasts: string[] = [];
  room.onMessage('*', () => {}); room.onMessage('toast', (m: any) => toasts.push(String(m)));
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  const world = matchMaker.getLocalRoomById(room.roomId) as any;
  for (const m of world.state.monsters) m.alive = false; // nobody interrupts unless the test does
  const self = world.state.players.get(room.sessionId);
  const sit = async () => { room.send('meditate', true); await waitFor(() => self.meditating, 'sitting'); };
  return { room, world, self, toasts, sit };
}
const hurt = (over = {}) => ({ vitals: { hp: 10, mp: 0, lastCombatAt: 0, ...over } });

test('the rate is 1% of the next tribulation a minute and the cap 10% a day, in whole points at every realm', () => {
  for (const realm of REALMS) {
    const need = tribulationNeed(REALMS.indexOf(realm));
    assert.equal(meditationGain(realm) * 60_000 / MEDITATE_PAY_MS, Math.round(need / 500) * 5, realm);
    assert.equal(meditationDailyCap(realm), Math.floor(need / 10), realm);
    assert.ok(Number.isInteger(meditationGain(realm)));
  }
});

test('sitting recovers faster than standing, and others see it', async () => {
  const one = await enter(await player({}, hurt())), two = await enter(await player({}, hurt()), one.room.roomId);
  await one.sit();
  one.self.hp = two.self.hp = 10; one.self.mp = two.self.mp = 0;
  await waitFor(() => two.self.mp > 0, 'a tick');
  assert.equal(one.self.mp, two.self.mp * 3);
  assert.equal(one.self.hp - 10, (two.self.hp - 10) * 2);
  await waitFor(() => two.room.state.players.get(one.room.sessionId)?.meditating, 'the other client sees it');
  assert.equal(two.room.state.players.get(two.room.sessionId).meditating, false);
  await one.room.leave(); await two.room.leave();
});

test('a hit, a step, a skill, a treasure, a gate and the secret realm end it; only `true` starts it', async () => {
  const { room, world, self, sit } = await enter(await player({}, hurt({ hp: 100, mp: 80 })));
  const stands = (why: string) => waitFor(() => !self.meditating, why);
  await sit();
  await world.damage(room.sessionId, self, 5);
  assert.equal(self.meditating, false);
  // Sitting down again right after a hit gives nothing until the fight is over.
  await sit();
  const { hp } = self; self.mp = 0; self.meditatedMs = MEDITATE_PAY_MS - 1;
  const { cultivation } = self;
  await waitFor(() => self.mp > 0, 'a tick');
  assert.deepEqual([self.hp, self.mp, self.cultivation], [hp, 2, cultivation]);

  await sleep(100);
  room.send('move', { x: self.x + 10, y: self.y }); await sleep(100); // the first one only starts the clock of the distance allowed
  room.send('move', { x: self.x + 10, y: self.y }); await stands('move');
  self.mp = 80; await sit();
  room.send('skill', 'e'); await stands('skill');
  await sit();
  room.send('artifact'); await stands('artifact');
  self.visitedMaps.add('sect'); await sit();
  room.send('teleport', 'sect'); await stands('teleport');
  assert.equal(self.map, 'sect');
  await sit();
  room.send('dungeon', 'enter'); await stands('secret realm');
  await sit();
  room.send('dungeon', 'leave'); await stands('way out');
  for (const bad of [1, 'true', {}, null]) room.send('meditate', bad);
  await sleep(150);
  assert.equal(self.meditating, false);
  self.hp = 0; room.send('meditate', true);
  await sleep(150);
  assert.equal(self.meditating, false, 'nobody sits while down');
  await room.leave();
});

test('cultivation stops at the daily cap, also after joining again, and the next day starts over', async () => {
  const hero = await player({ cultivation: 0 }), cap = meditationDailyCap('Khai Hồn');
  const one = await enter(hero);
  await one.sit();
  const pay = (p: any, world: any, id: string) => { p.meditatedMs = MEDITATE_PAY_MS; world.meditate(id, p); };
  const each = meditationGain('Khai Hồn');
  for (let i = 0; i < cap / each - 1; i++) pay(one.self, one.world, one.room.sessionId);
  assert.equal(one.self.cultivation, cap - each);
  one.self.meditatedMs = MEDITATE_PAY_MS - 1; // the last payment comes from the room's own tick
  await waitFor(() => one.self.cultivation === cap, 'the tick pays');
  for (let i = 0; i < 5; i++) pay(one.self, one.world, one.room.sessionId);
  assert.equal(one.self.cultivation, cap);
  await waitFor(() => one.toasts.some(t => t.includes(`đủ ${cap.toLocaleString('vi')} tu vi`)), 'the player is told');
  assert.equal(one.toasts.filter(t => t.includes('thiền định')).length, 1);
  await one.room.leave();
  await waitFor(async () => (await hero.me()).state.meditation?.gained === cap, 'saved');
  assert.equal((await hero.me()).cultivation, cap);

  const two = await enter(hero);
  pay(two.self, two.world, two.room.sessionId);
  assert.equal(two.self.cultivation, cap, 'joining again does not reset the day');
  // A second login takes the character over with what this session earned but has not saved.
  two.self.meditation = { ...two.self.meditation, gained: cap - 1 };
  const three = await enter(hero, two.room.roomId);
  pay(three.self, three.world, three.room.sessionId); pay(three.self, three.world, three.room.sessionId);
  assert.equal(three.self.cultivation, cap + 1);
  await three.room.leave();
  await waitFor(async () => (await hero.me()).cultivation === cap + 1, 'saved again');

  await pool.query("update characters set state=jsonb_set(state, '{meditation,day}', '\"2000-01-01\"') where name=$1", [hero.name]);
  const four = await enter(hero);
  pay(four.self, four.world, four.room.sessionId);
  assert.equal(four.self.cultivation, cap + 1 + each);
  await four.room.leave();
});
