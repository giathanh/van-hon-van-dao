import assert from 'node:assert/strict';
import { after, test, type TestContext } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { COOLDOWN_MS, SKILLS } from '../dist-server/rules.js';
import type { VfxMessage } from '../dist-server/vfx.js';
import { boot, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);

async function enter(t: TestContext, token: string) {
  const room = await new Client(ws).joinOrCreate<any>('world', { token });
  const id = room.sessionId, world: any = matchMaker.getLocalRoomById(room.roomId);
  const answers: { ok: boolean; text: string }[] = [], effects: VfxMessage[] = [];
  room.onMessage('*', () => {});
  room.onMessage('result', m => { if (m.action === 'r') answers.push(m); });
  room.onMessage('vfx', v => { if (v.skill === 'r') effects.push(v); });
  const p = await waitFor(() => world.state.players.get(id), 'join');
  p.lastCombatAt = Date.now() + 60_000; // keep passive regeneration out of the HP assertions
  let left = false;
  const leave = async () => {
    if (left) return;
    left = true;
    p.partyId = ''; // the synthetic parties below have no row in PostgreSQL
    await room.leave();
    await waitFor(() => !world.state.players.has(id), 'saved');
  };
  t.after(leave);
  const cast = async () => {
    const n = answers.length;
    room.send('skill', 'r');
    return waitFor(() => answers[n], 'staff R result');
  };
  return { room, id, p, world, token, effects, cast, leave, lastCast: () => world.sessions.cooldownAt(id, 'r') };
}

async function party(t: TestContext, count: number) {
  const team: Awaited<ReturnType<typeof enter>>[] = [];
  for (let i = 0; i < count; i++) {
    const member = await enter(t, (await player({ weapon: 'Trượng' })).token);
    Object.assign(member.p, { x: 2200 + i * 30, y: 980, partyId: 'team', hp: 10, maxHp: 100 });
    team.push(member);
  }
  return team;
}

test('one cast heals three different health pools, broadcasts the actual gains and costs 24 MP without a monster', async t => {
  const [a, b, c] = await party(t, 3);
  b.p.maxHp = 200;
  c.p.hp = 95;
  assert.ok((await a.cast()).ok);
  assert.deepEqual([a.p.hp, b.p.hp, c.p.hp], [35, 60, 100]);
  assert.ok(a.p.mp >= a.p.maxMp - 24 && a.p.mp <= a.p.maxMp - 22); // a regeneration tick can return 2
  for (const h of [a, b, c]) {
    const v = await waitFor(() => h.effects[0], 'one heal on every screen');
    assert.deepEqual(v.heals?.map(x => x.amount), [25, 50, 5]);
    assert.equal(v.targetKind, undefined);
  }
  await waitFor(() => a.room.state.players?.get(b.id)?.staffHealState === 'waiting', 'teammate marker');
  assert.equal(c.p.staffHealUntil, 0);
  c.p.hp = 10;
  assert.ok((await b.cast()).ok);
  assert.deepEqual([a.p.hp, b.p.hp, c.p.hp], [35, 60, 35], 'a small heal does not consume the next rescue');
});

test('a full party and invalid recipients never consume the cast', async t => {
  const team = await party(t, 6);
  const [a, stranger, far, away, down, offline] = team;
  for (const h of team) h.p.hp = 100;
  assert.equal((await a.cast()).ok, false);
  assert.deepEqual([a.p.mp, a.lastCast()], [a.p.maxMp, 0]);
  for (const h of team.slice(1)) h.p.hp = 10;
  stranger.p.partyId = 'another';
  stranger.p.guildId = a.p.guildId = 'same';
  far.p.x = a.p.x + 261;
  away.p.map = 'sect';
  down.p.hp = 0;
  a.world.sessions.disconnectedAt.set(offline.id, Date.now());
  assert.equal((await a.cast()).ok, false);
  assert.deepEqual(team.map(h => h.p.hp), [100, 10, 10, 10, 0, 10]);
  assert.deepEqual([a.p.mp, a.lastCast()], [a.p.maxMp, 0]);
  a.world.sessions.disconnectedAt.delete(offline.id);
});

test('four nearest eligible allies plus the caster, skipping a waiting ally before the limit', async t => {
  // The social API currently admits five people total. Exercise one extra directly in the room.
  const team = await party(t, 6);
  const [a, far, near] = team;
  far.p.x = a.p.x + 260;
  assert.ok((await a.cast()).ok);
  assert.deepEqual(team.map(h => h.p.hp), [35, 10, 35, 35, 35, 35]);
  for (const h of team) if (h !== near) h.p.staffHealUntil = 0;
  a.world.sessions.cooldowns.get(a.id).delete('r');
  assert.ok((await a.cast()).ok);
  assert.deepEqual(team.map(h => h.p.hp), [60, 35, 35, 60, 60, 60]);
});

test('five casters cannot stack rescues and another source still heals', async t => {
  const team = await party(t, 5);
  const [a, b] = team;
  assert.ok((await a.cast()).ok);
  for (const h of team.slice(1)) {
    const answer = await h.cast();
    assert.equal(answer.ok, false);
    assert.match(answer.text, /[1-9] giây/);
    assert.deepEqual([h.p.mp, h.lastCast()], [h.p.maxMp, 0]);
  }
  assert.deepEqual(team.map(h => h.p.hp), [35, 35, 35, 35, 35]);
  b.room.send('skill', 'e');
  await waitFor(() => b.p.hp === 53, 'staff E still works');
  assert.equal(a.p.hp, 35);
});

test('a ten percent rescue still counts after changing party and map', async t => {
  const [a, b] = await party(t, 2);
  b.p.hp = 90;
  assert.ok((await a.cast()).ok);
  assert.equal(b.p.staffHealUntil, a.lastCast() + COOLDOWN_MS.r);
  Object.assign(b.p, { hp: 20, map: 'sect', partyId: 'another' });
  assert.equal((await b.cast()).ok, false);
  assert.equal(b.p.hp, 20);
  assert.equal(b.lastCast(), 0);
});

test('solo heals use the exact server cooldown and persist across logout', async t => {
  const [a] = await party(t, 1);
  a.p.partyId = '';
  assert.equal(COOLDOWN_MS.r, 9000);
  for (const expected of [35, 60, 85]) {
    if (a.lastCast()) {
      const now = Date.now();
      a.world.sessions.setCooldown(a.id, 'r', now - 9000);
      a.p.staffHealUntil = now;
    }
    assert.ok((await a.cast()).ok);
    assert.equal(a.p.hp, expected);
    assert.equal(a.p.staffHealUntil, a.lastCast() + 9000);
  }
  const until = a.p.staffHealUntil;
  await a.leave();
  const back = await enter(t, a.token);
  assert.equal(back.p.staffHealUntil, until);
  assert.equal((await back.cast()).ok, false);
  assert.equal(back.lastCast(), 0);
});

test('staff R spares a nearby monster while the other seven ultimates still hit it', async t => {
  const [a] = await party(t, 1);
  const mob = a.world.state.monsters.get('mob-0');
  Object.assign(mob, { x: a.p.x, y: a.p.y, spawnX: a.p.x, spawnY: a.p.y, hp: 10000, maxHp: 10000 });
  assert.ok((await a.cast()).ok);
  assert.equal(mob.hp, 10000);
  assert.equal(a.world.monsterDamage.has(mob.id), false);
  for (const weapon of Object.keys(SKILLS).filter(w => w !== 'Trượng')) {
    a.p.weapon = weapon;
    a.p.mp = a.p.maxMp;
    a.world.sessions.cooldowns.get(a.id).delete('r');
    const before = mob.hp;
    a.room.send('skill', 'r');
    await waitFor(() => mob.hp < before, weapon);
  }
});
