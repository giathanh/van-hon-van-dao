// #411. Use the real skill handler, AI ticks and the status seen through StateView.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { TestContext } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import type { WorldRoom } from '../dist-server/WorldRoom.js';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);

async function arena(t: TestContext, weapon: string) {
  const { token } = await player({ weapon });
  const room = await new Client(ws).create('world', { token });
  t.after(async () => { await room.leave(); });
  room.onMessage('*', () => {});
  const self = () => room.state?.players?.get(room.sessionId);
  await waitFor(self, 'join');
  const world = matchMaker.getLocalRoomById(room.roomId) as WorldRoom;
  const hero = world.state.players.get(room.sessionId)!;
  const mob = world.state.monsters.get('mob-0')!;
  const map = 'arena-control';
  Object.assign(mob, { map, channel: 0, x: 800, y: 550, spawnX: 800, spawnY: 550, hp: 500, maxHp: 500 });
  Object.assign(hero, { map, x: 940, y: 550 });
  const seen = () => room.state.monsters.get(mob.id);
  await waitFor(() => self().map === map && seen()?.map === map, 'arena');
  const strike = async (skill: string) => {
    const before = seen().hp;
    room.send('skill', skill);
    await waitFor(() => seen().hp < before, skill + ' hit');
  };
  return { room, hero, mob, seen, self, strike };
}

for (const missing of [1, 30]) {
  test('Đao R drains only remaining HP and respects the HP cap, missing ' + missing, async t => {
    const { hero, mob, self, seen, strike } = await arena(t, 'Đao');
    hero.lastCombatAt = Date.now();
    hero.hp = hero.maxHp - missing;
    mob.hp = mob.maxHp = 29;
    await waitFor(() => seen().hp === 29 && self().hp === hero.hp, 'wounded');
    await strike('r');
    assert.equal(seen().alive, false);
    assert.equal(self().hp, hero.maxHp - missing + Math.min(missing, 2));
  });
}

test('Bút Q holds a monster in place without suppressing melee, then it chases again', async t => {
  const { hero, mob, self, seen, strike } = await arena(t, 'Bút');
  await strike('q');
  assert.equal(seen().status, 'Trói');
  const x = mob.x;
  hero.x = x + 30;
  await waitFor(() => self().hp < self().maxHp, 'rooted melee');
  assert.equal(seen().status, 'Trói');
  hero.x = x + 160;
  await waitFor(() => seen().status === '' && seen().x > x, 'chase after root');
});

test('leashing clears a stun and prevents slow on the way home', async t => {
  const { hero, mob, seen, strike } = await arena(t, 'Quyền');
  await strike('w');
  assert.equal(seen().status, 'Choáng');
  const x = mob.x;
  await sleep(200);
  assert.equal(mob.x, x);
  Object.assign(mob, { spawnX: x - 600 });
  hero.x = x;
  await waitFor(() => mob.returning && seen().status === '', 'return');
  await strike('q');
  assert.equal(mob.returning, true);
  assert.equal(seen().status, '');
  assert.equal(mob.control.immuneUntil, 0);
});

test('death and respawn clear control and allow a new hold', async t => {
  const { hero, mob, seen, strike } = await arena(t, 'Quyền');
  await strike('w');
  assert.equal(seen().status, 'Choáng');
  mob.hp = 1;
  await waitFor(() => seen().hp === 1, 'finisher range');
  await strike('normal');
  assert.equal(seen().alive, false);
  assert.equal(seen().status, '');
  assert.equal(mob.control.immuneUntil, 0);
  hero.x = 940;
  await waitFor(() => seen().alive, 'respawn', 8000);
  assert.equal(seen().status, '');
  await strike('w');
  assert.equal(seen().status, 'Choáng');
});

for (const boss of [false, true]) {
  test((boss ? 'low level boss' : 'level 21 monster') + ' ignores holds and fires while slowed', async t => {
    const { room, hero, mob, seen, strike } = await arena(t, 'Bút');
    hero.x = mob.x + 30;
    Object.assign(mob, { boss, level: boss ? 5 : 21 });
    await strike('q');
    assert.equal(seen().status, '');
    hero.weapon = 'Quyền';
    await strike('w');
    assert.equal(seen().status, '');
    await waitFor(() => Date.now() - hero.lastCombatAt >= 950, 'Q ready');
    await strike('q');
    assert.equal(seen().status, 'Chậm');
    assert.equal(mob.movementFactor(Date.now()), 0.85);
    let fired = false;
    room.onMessage('vfx', v => { if (v.skill === 'shot' && v.from === mob.name) fired = true; });
    hero.x = mob.x + 200;
    await waitFor(() => fired, 'shot');
    assert.equal(seen().status, 'Chậm');
  });
}
