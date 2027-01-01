import assert from 'node:assert/strict';
import { after, test, type TestContext } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { healSkill } from '../dist-server/rules.js';
import type { VfxMessage } from '../dist-server/vfx.js';
import { boot, waitFor } from './helpers.ts';

const { player, ws, pool, close } = await boot();
after(close);

const at = { map: 'battlefield', x: 200, y: 550 };
type Hero = Awaited<ReturnType<typeof player>>;
async function enter(t: TestContext, hero: Hero) {
  const room = await new Client(ws).joinOrCreate<any>('world', { token: hero.token });
  const id = room.sessionId, world: any = matchMaker.getLocalRoomById(room.roomId);
  const vfx: VfxMessage[] = [], timers: { ms: number; party?: boolean }[] = [];
  room.onMessage('*', () => {});
  room.onMessage('effect', m => timers.push(m));
  room.onMessage('vfx', m => vfx.push(m));
  const p = await waitFor(() => world.state.players.get(id), 'join');
  p.lastCombatAt = Date.now() + 60_000;
  let left = false;
  const leave = async () => {
    if (left) return;
    left = true;
    await room.leave();
    await waitFor(() => !world.state.players.has(id), 'left');
  };
  t.after(leave);
  const cast = async () => {
    world.sessions.cooldowns.get(id)?.delete('e');
    const n = vfx.length;
    room.send('skill', 'e');
    return waitFor(() => vfx.slice(n).find(v => v.fromId === id && v.skill === 'e'), 'cast E');
  };
  return { p, id, hero, room, world, vfx, timers, leave, cast, lastCast: () => world.sessions.cooldownAt(id, 'e') };
}

async function invite(leader: Hero, member: Hero, id: string) {
  assert.equal((await leader.post('/api/social/party/invite', { name: member.name })).status, 200);
  assert.equal((await member.post('/api/social/party/join', { id })).status, 200);
}

async function party(t: TestContext, ...weapons: string[]) {
  const heroes: Hero[] = [];
  for (const weapon of weapons) heroes.push(await player({ ...at, weapon }));
  const [leader, ...others] = heroes;
  const { data: { party: { id } } } = await leader.post('/api/social/party/create');
  for (const member of others) await invite(leader, member, id);
  const team = [];
  for (const hero of heroes) {
    const h = await enter(t, hero);
    Object.assign(h.p, { ...at, x: at.x + team.length * 20, hp: 10, maxHp: 100 });
    team.push(h);
  }
  return team;
}

test('Hưu Môn caps both health pools, sends actual gains to both screens and locks the recipient across logout', async t => {
  const [a, b, c] = await party(t, 'Bút', 'Bút', 'Kiếm');
  b.p.maxHp = 200;
  c.p.hp = 98;
  const cast = await a.cast();
  assert.deepEqual([a.p.hp, b.p.hp, c.p.hp], [28, 26, 100]);
  assert.equal(cast.dmg, -18);
  assert.deepEqual(cast.heals?.map(h => h.amount), [16, 2]);
  assert.deepEqual((await waitFor(() => b.vfx.find(v => v.fromId === a.id), 'ally heal')).heals, cast.heals);
  const until = a.lastCast() + 5000;
  assert.equal(c.p.brushHealUntil, until);
  c.p.hp = 10;
  await c.leave();
  const { id } = await c.hero.me();
  await waitFor(async () => !(await pool.query('select 1 from party_members where character_id=$1', [id])).rowCount, 'logout leaves party');
  await invite(a.hero, c.hero, a.p.partyId);
  const back = await enter(t, c.hero);
  assert.equal(back.p.partyId, a.p.partyId);
  assert.equal(back.p.brushHealUntil, until);
  Object.assign(back.p, { ...at, hp: 10, maxHp: 100 });
  b.p.hp = 199;
  await b.cast();
  assert.ok(b.lastCast() < until);
  assert.deepEqual([a.p.hp, b.p.hp, back.p.hp], [36, 200, 10]);
  await waitFor(() => Date.now() >= until, 'lock expired', 6000);
  await a.cast();
  assert.equal(back.p.hp, 18);
});

test('solo E keeps its self effects and provisional duel maps suppress ally support', async t => {
  const [a, b] = await party(t, 'Bút', 'Thương');
  for (const map of ['vankiemdai:1', 'bicanh:vankiemdai:1']) {
    a.p.map = b.p.map = map;
    for (const h of [a, b]) assert.equal(h.world.supportParty(h.p, healSkill(h.p.weapon), Date.now()), undefined);
  }
  a.p.map = b.p.map = at.map;
  assert.equal((await b.hero.post('/api/social/party/leave')).status, 200);
  const expected = [a, b].map((h, i) => h.p.hp + Math.round(h.p.maxHp * (i ? .16 : .18)));
  await a.cast();
  await b.cast();
  assert.deepEqual([a.p.hp, b.p.hp], expected);
  assert.equal(a.p.partyGuard, undefined);
  assert.equal(b.world.taken(b.p, 100), 85);
});

test('both weapons choose four nearest allies through 160px, skipping invalid targets first', async t => {
  const [a, b] = await party(t, 'Bút', 'Kiếm');
  // The social API caps a party at five. Inject additional members to exercise the targeting limit.
  const offsets = [160, 50, 30, 40, 161, 5, 6, 7, 8], extra: typeof a[] = [];
  for (const _ of offsets) extra.push(await enter(t, await player(at)));
  // Set everyone at once: on a slow machine the first to join would regenerate or be hit while the rest log in.
  Object.assign(b.p, { ...at, x: at.x + 20, hp: 10, maxHp: 100 });
  extra.forEach((h, i) => Object.assign(h.p, { ...at, x: at.x + offsets[i], partyId: a.p.partyId, hp: 10, maxHp: 100 }));
  const [edge, fifth, , , far, stranger, away, down, offline] = extra;
  stranger.p.partyId = 'other';
  stranger.p.guildId = a.p.guildId = 'same';
  away.p.map = 'sect';
  down.p.hp = 0;
  a.world.sessions.disconnectedAt.set(offline.id, Date.now());
  await a.cast();
  assert.deepEqual([b, ...extra].map(h => h.p.hp), [18, 10, 18, 18, 18, 10, 10, 10, 0, 10]);
  await a.cast();
  assert.equal(edge.p.hp, 18);
  assert.equal(far.p.hp, 10);
  a.p.weapon = 'Thương';
  b.p.hp = b.p.maxHp;
  await a.cast();
  assert.deepEqual([b, ...extra].filter(h => h.p.partyGuard).map(h => h.id), [b.id, fifth.id, extra[2].id, extra[3].id]);
  fifth.p.x = at.x + 170;
  await a.cast();
  assert.equal(edge.p.partyGuard.pct, 15);
  a.world.sessions.disconnectedAt.delete(offline.id);
  for (const h of extra) h.p.partyId = '';
});

test('Thiết Bích Trận refreshes four seconds without adding to another spear or Quyền', async t => {
  const [a, b, c] = await party(t, 'Thương', 'Thương', 'Quyền');
  const cast = await a.cast();
  assert.equal(a.p.hp, 26);
  assert.equal(a.world.taken(a.p, 100), 85);
  assert.deepEqual(cast.heals?.map(h => h.amount), [0, 0]);
  assert.deepEqual(await waitFor(() => c.timers[0], 'ally guard timer'), { ms: 4000, party: true });
  const first = c.p.partyGuard.until;
  assert.equal(first, a.lastCast() + 4000);
  await b.cast();
  const until = c.p.partyGuard.until;
  assert.ok(until > first);
  assert.equal(until, b.lastCast() + 4000);
  assert.equal(c.world.taken(c.p, 100, until - 1), 85);
  assert.equal(c.world.taken(c.p, 100, until), 100);
  await c.cast();
  assert.equal(c.world.taken(c.p, 100), 80);
  assert.equal((await c.hero.post('/api/social/party/leave')).status, 200);
  await waitFor(() => c.timers.some(m => m.party && !m.ms), 'party guard cancelled');
  assert.equal(c.p.partyGuard, undefined);
  assert.equal(c.world.taken(c.p, 100), 80);
  b.room.send('dungeon', 'enter');
  await waitFor(() => b.p.map.startsWith('bicanh:'), 'map change');
  assert.equal(b.world.taken(b.p, 100), 100);
  await a.leave();
  assert.equal(a.p.partyGuard, undefined);
  const back = await enter(t, a.hero);
  assert.equal(back.world.taken(back.p, 100), 100);
});

test('a guarded ally takes 15% less from melee, shot and boss blast, then full damage', async t => {
  const [a, b] = await party(t, 'Thương', 'Kiếm');
  const { world, p, id, vfx } = b;
  const boss: any = [...world.state.monsters.values()].find((m: any) => m.boss && m.map !== at.map);
  const original = { map: boss.map, x: boss.x, y: boss.y, spawnX: boss.spawnX, spawnY: boss.spawnY, hit: boss.hit, alive: boss.alive };
  t.after(() => { Object.assign(boss, original); });
  for (const guarded of [true, false]) {
    p.maxHp = p.hp = a.p.maxHp = a.p.hp = 10000;
    vfx.length = 0;
    world.mapUltReadyAt.delete(at.map + '#1');
    world.bossUltReadyAt.delete(boss.id);
    world.bossShotReadyAt.delete(boss.id);
    Object.assign(boss, { ...at, spawnX: at.x, spawnY: at.y, alive: true, hit: 100 });
    await waitFor(() => vfx.some(v => v.fromId === boss.id && v.skill === 'telegraph'), 'boss warning');
    // Keep the scheduled blast in place and isolate the next two hits from automatic attacks.
    boss.x = boss.spawnX = 2000;
    await world.waitForCombat(p);
    if (guarded) await a.cast();
    const hit = guarded ? 85 : 100, before = p.hp;
    world.monsterHit(boss, id, p);
    await world.waitForCombat(p);
    assert.equal(before - p.hp, hit);
    world.shoot(boss, id, p);
    const shot = await waitFor(() => vfx.find(v => v.skill === 'shot' && v.targetId === id), 'shot');
    assert.equal(shot.dmg, hit);
    await waitFor(() => before - p.hp === 2 * hit, 'shot landed');
    const blast = await waitFor(() => vfx.find(v => v.fromId === boss.id && v.skill === 'r'), 'boss blast');
    assert.equal(blast.guarded?.[id] ?? blast.dmg, 3 * hit);
    await world.waitForCombat(p);
    assert.equal(before - p.hp, 5 * hit);
    if (guarded) await waitFor(() => Date.now() >= p.partyGuard.until, 'guard expired');
  }
});

test('a shield raised in flight changes the shot damage shown on both screens', async t => {
  const [spear, ally] = await party(t, 'Thương', 'Kiếm');
  const { world, p, id } = ally;
  const hits: number[][] = [[], []];
  for (const [i, h] of [spear, ally].entries()) {
    h.room.onMessage('shotHit', m => { if (m.targetId === id && m.map === at.map) hits[i].push(m.dmg); });
  }
  p.hp = p.maxHp = 1000;
  const { Monster } = await import('../dist-server/WorldRoom.js');
  const boss = Object.assign(new Monster(), { ...at, id: 'test-shot', name: 'Tháp Linh', hit: 100 });
  world.shoot(boss, id, p);
  // Put the shield up synchronously after launch, without relying on the client's network latency.
  world.supportParty(spear.p, healSkill('Thương'), Date.now());
  await waitFor(() => p.hp < 1000, 'shot landed');
  assert.equal(p.hp, 915);
  assert.equal(ally.vfx.find(v => v.skill === 'shot' && v.targetId === id)?.dmg, 100);
  await waitFor(() => hits.every(list => list.length), 'confirmed shot damage on both screens', 1500);
  assert.deepEqual(hits, [[85], [85]]);
});
