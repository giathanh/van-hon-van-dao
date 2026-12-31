// Rewards of a monster several players fought: shared by damage, never more than one player alone would get.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);
const { splitReward } = await import('../dist-server/rules.js');
const { resolveDamage } = await import('../dist-server/damage-rules.js');

type Hero = Awaited<ReturnType<typeof player>>;
/** Layer 1 with starting gear: a normal strike deals 25. mob-0 is a Linh Thỏ, 55 HP, worth 8 stones and 35 cultivation. */
const hero = (kills = 0) => player({ x: 569, y: 817, spirit_stones: 0, cultivation: 0 }, { stats: { kills, herbs: 0 } });

/** Everybody joins a room of its own, whose server side is `world`. */
async function arena(heroes: Hero[]) {
  const rooms: any[] = [];
  for (const h of heroes) {
    const room: any = rooms.length ? await new Client(ws).joinById(rooms[0].roomId, { token: h.token }) : await new Client(ws).create('world', { token: h.token });
    room.onMessage('*', () => {});
    rooms.push(room);
    await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  }
  const world = matchMaker.getLocalRoomById(rooms[0].roomId) as any;
  const mob = [...world.state.monsters.values()].find((m: any) => m.id === 'mob-0');
  // Only mob-0 stays in the village, so every strike lands on it.
  for (const m of world.state.monsters.values()) if (m.map === 'village' && m !== mob) m.alive = false;
  const self = (i: number) => world.state.players.get(rooms[i].sessionId);
  const strike = async (i: number) => {
    const before = mob.hp;
    rooms[i].send('skill', 'normal');
    await waitFor(() => mob.hp < before, 'strike');
    await sleep(500); // cooldown
  };
  const paid = (i: number) => [self(i).spiritStones, self(i).cultivation, self(i).kills];
  const leave = () => Promise.all(rooms.map(r => r.leave()));
  return { rooms, world, mob, self, strike, paid, leave };
}
const bones = async (h: Hero) => (await h.me()).state.inventory['Thú Cốt'] ?? 0;

test('splitReward hands out exactly the total', () => {
  assert.deepEqual(splitReward(8, [50, 5]), [7, 1]);
  assert.deepEqual(splitReward(10, [1, 1, 1]), [4, 3, 3]);
  assert.deepEqual(splitReward(8, [55]), [8]);
  for (let n = 1; n < 40; n++) {
    const parts = splitReward(35, Array.from({ length: n }, (_, i) => i * i + 1));
    assert.equal(parts.reduce((a: number, b: number) => a + b, 0), 35);
  }
});

test('a stranger who dealt 50 of 55 damage is paid for it, and the kill counts for both', async () => {
  const [a, b] = [await hero(), await hero()];
  const fight = await arena([a, b]);
  await fight.strike(0); await fight.strike(0); await fight.strike(1);
  assert.equal(fight.mob.alive, false);
  assert.deepEqual([fight.paid(0), fight.paid(1)], [[7, 32, 1], [1, 3, 1]]);
  await fight.leave();
  for (const h of [a, b]) assert.equal((await h.me()).state.stats.kills, 1, 'saved');
});

test('the killing blow shows 25 but is paid for the 5 health that were left', async () => {
  const fight = await arena([await hero(), await hero()]);
  const shown: number[] = [];
  fight.rooms[1].onMessage('vfx', (v: any) => { if (v.fromKind === 'player') shown.push(v.dmg); });
  await fight.strike(0); await fight.strike(0);
  assert.equal(fight.mob.hp, 5);
  await fight.strike(1);
  await waitFor(() => shown.length === 3, 'every hit on screen');
  assert.deepEqual(shown, [25, 25, 25]);
  assert.deepEqual([fight.mob.alive, fight.mob.hp], [false, 0]);
  assert.deepEqual(fight.paid(1), [1, 3, 1]);
  assert.ok(Math.abs(fight.self(1).boneShare - 5 / 55) < 1e-9, 'a share of 5, not of 25');
  await fight.leave();
});

test('the skill sheet, from what the client was sent, says the number shown on the monster', async () => {
  const fight = await arena([await hero()]);
  const room = fight.rooms[0], shown = new Map<string, number>();
  room.onMessage('vfx', (v: any) => { if (v.fromId === room.sessionId) shown.set(v.skill, v.dmg); });
  fight.mob.hp = fight.mob.maxHp = 10_000;
  const me = room.state.players.get(room.sessionId);
  for (const [skill, dmg] of [['normal', 25], ['q', 33], ['w', 29], ['r', 61]] as const) {
    room.send('skill', skill);
    await waitFor(() => shown.has(skill), skill);
    assert.equal(shown.get(skill), dmg);
    assert.equal(resolveDamage({ weapon: me.weapon, skill, power: me.power, bonus: me.bonus }).finalDamage, dmg, `${skill} on the sheet`);
  }
  await fight.leave();
});

test('shared kills never drop more than one Thú Cốt per three monsters, and the fraction survives a new session', async () => {
  const [a, b] = [await hero(2), await hero(2)]; // both one monster short, as saved before kills were shared
  const first = await arena([a, b]);
  await first.strike(0); await first.strike(0); await first.strike(1);
  await first.leave();
  assert.deepEqual([await bones(a), await bones(b)], [0, 0], 'neither has a whole third monster yet');
  assert.ok(Math.abs((await a.me()).state.stats.boneShare - (2 + 50 / 55)) < 1e-9);
  const second = await arena([a, b]);
  await second.strike(0); await second.strike(0); await second.strike(1);
  await second.leave();
  assert.deepEqual([await bones(a), await bones(b)], [1, 0], 'two monsters gave one, not two');
});

test('damage is forgotten when the monster is back to full health', async () => {
  const [a, b] = [await hero(), await hero()];
  const fight = await arena([a, b]);
  await fight.strike(0);
  const { spawnX, spawnY } = fight.mob;
  fight.mob.x = spawnX + 20; fight.mob.y = spawnY; fight.mob.returning = true; // arriving home from a chase
  await waitFor(() => fight.mob.hp === fight.mob.maxHp, 'back to full');
  for (let i = 0; i < 3; i++) await fight.strike(1);
  assert.deepEqual([fight.paid(0), fight.paid(1)], [[0, 0, 0], [8, 35, 1]]);
  assert.equal(fight.world.monsterDamage.size, 0, 'nothing is left for the next life of the monster');
  await fight.leave();
});

test('damage of a player who left does not shrink the reward of the others', async () => {
  const [a, b] = [await hero(), await hero()];
  const fight = await arena([a, b]);
  await fight.strike(0);
  await fight.rooms[0].leave();
  await waitFor(() => fight.world.state.players.size === 1, 'left');
  await fight.strike(1); await fight.strike(1);
  assert.deepEqual(fight.paid(1), [8, 35, 1]);
  await fight.rooms[1].leave();
});
