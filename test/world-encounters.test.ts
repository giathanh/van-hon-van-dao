import assert from 'node:assert/strict';
import { after, test, type TestContext } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { kindPay } from '../dist-server/monster-kinds.js';
import { isDuelMap } from '../dist-server/duel-rules.js';
import { boot, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);
const { Monster } = await import('../dist-server/WorldRoom.js');
const place = { map: 'battlefield', x: 200, y: 550 };
async function enter(t: TestContext, roomId?: string) {
  const hero = await player(place);
  const client = new Client(ws), options = { token: hero.token };
  const room = roomId ? await client.joinById<any>(roomId, options) : await client.create<any>('world', options);
  const id = room.sessionId;
  const effects: any[] = [], calls: any[] = [], results: any[] = [];
  room.onMessage('*', () => {});
  room.onMessage('vfx', m => effects.push(m));
  room.onMessage('duelCall', m => calls.push(m));
  room.onMessage('result', m => results.push(m));
  t.after(async () => { await room.leave(); });
  const world: any = matchMaker.getLocalRoomById(room.roomId);
  await waitFor(() => room.state?.players?.get(id), 'join');
  const p = world.state.players.get(id);
  const command = (action: string, data: unknown, message = action) => {
    results.length = 0;
    room.send(message, data);
    return waitFor(() => results.find(m => m.action === action), action);
  };
  return { room, world, p, id, hero, effects, calls, command };
}

test('duels require consent, isolate simultaneous matches, restore both bodies and count each result once', async t => {
  const a = await enter(t), id = a.room.roomId, b = await enter(t, id), c = await enter(t, id), d = await enter(t, id);
  const { world } = a;
  const body = (p: any) => [p.map, p.x, p.y, p.hp, p.mp, p.spiritStones];
  const before = [body(a.p), body(b.p)];
  assert.equal((await a.command('duel', { action: 'invite', to: a.id })).ok, false);
  const challenge = async (one: typeof a, two: typeof b) => {
    assert.equal((await one.command('duel', { action: 'invite', to: two.id })).ok, true);
    return waitFor(() => two.calls.shift()?.id, 'invitation');
  };
  const invite = await challenge(a, b);
  assert.equal((await c.command('duel', { action: 'accept', id: invite })).ok, false);
  assert.equal((await b.command('duel', { action: 'accept', id: invite })).ok, true);
  assert.ok(isDuelMap(a.p.map));
  assert.equal((await a.command('r', 'r', 'skill')).ok, false);
  const other = await challenge(c, d);
  assert.equal((await d.command('duel', { action: 'accept', id: other })).ok, true);
  assert.notEqual(a.p.map, c.p.map);
  await world.savePlayer(a.id);
  const row = await a.hero.me(); // all that is left of the match if the server stops now
  assert.deepEqual([row.map, row.x, row.y, row.state.vitals.hp, row.state.vitals.mp, row.spirit_stones], before[0]);
  const match = world.duels.byCharacter.get(world.characterIds.get(a.id));
  match.startsAt = Date.now() - 1;
  b.p.hp = 1;
  b.p.x = a.p.x + 20;
  a.room.send('skill', 'normal');
  await waitFor(() => a.p.map === place.map, 'knockout');
  assert.deepEqual([body(a.p), body(b.p)], before);
  assert.equal(c.p.hp, c.p.maxHp);
  assert.equal(d.p.hp, d.p.maxHp);
  assert.ok(!c.effects.some(v => v.fromId === a.id));
  const second = world.duels.byCharacter.get(world.characterIds.get(c.id));
  second.endsAt = Date.now() - 1;
  world.duels.tick();
  world.duels.tick();
  await waitFor(() => !world.duels.recording.size, 'result writes');
  for (const [hero, result] of [[a.hero, 'wins'], [b.hero, 'losses'], [c.hero, 'draws'], [d.hero, 'draws']] as const) {
    const record = (await hero.me()).state.duel;
    assert.equal(record[result], 1);
    assert.equal(record.wins + record.draws + record.losses, 1);
  }
});

test('declined and expired invitations cannot be replayed', async t => {
  const a = await enter(t), b = await enter(t, a.room.roomId);
  for (const decline of [true, false]) {
    a.world.duels.invitedAt.clear();
    assert.equal((await a.command('duel', { action: 'invite', to: b.id })).ok, true);
    const id = await waitFor(() => b.calls.shift()?.id, 'invitation');
    if (decline) assert.equal((await b.command('duel', { action: 'refuse', id })).ok, true);
    else a.world.duels.tick(Date.now() + 31000);
    assert.equal((await b.command('duel', { action: 'accept', id })).ok, false);
    assert.equal(b.p.map, place.map);
  }
});

test('channel copies take separate hits and publish effects only to their own channel', async t => {
  const a = await enter(t), b = await enter(t, a.room.roomId), { world } = a;
  const sixty = Array.from({ length: 60 }, () => ({ map: place.map, channelMap: place.map, channel: 1, partyId: '' }));
  assert.equal(world.channels.enter(b.p, sixty).opened, true);
  world.stockChannel(place.map, b.p.channel);
  for (const m of world.state.monsters.values()) if (m.map === place.map) m.alive = false;
  const copies = [1, 2].map(channel => Object.assign(new Monster(), {
    ...place, x: place.x + 25, id: 'target-' + channel, channel, hp: 1, maxHp: 1, role: 'armoured' as const, facing: 0,
  }));
  copies.forEach(m => world.addMonster(m));
  b.p.portalSafeMap = place.map;
  b.p.portalSafeUntil = Date.now() + 5000;
  const hidden = Object.assign(new Monster(), { ...place, id: 'hidden', channel: 1, hidden: true });
  world.addMonster(hidden);
  await waitFor(() => b.room.state.players.get(b.id)?.channel === 2 && !b.room.state.players.has(a.id), 'private channel');
  a.room.send('skill', 'normal');
  const hit = await waitFor(() => a.effects.find(v => v.fromId === a.id), 'hit');
  assert.equal(hit.targetId, copies[0].id);
  assert.equal(hit.hpDamage, 1);
  assert.ok(hit.dmg > 1 && hit.behind);
  assert.ok(copies[1].alive && hidden.alive);
  assert.equal((await a.command('switchChannel', 2)).ok, false);
  assert.equal((await b.command('switchChannel', '1')).ok, false);
  assert.ok(!b.effects.some(v => v.fromId === a.id));
  copies[1].alive = false;
  b.p.portalSafeUntil = 0;
  const before = b.p.hp;
  world.shoot(Object.assign(new Monster(), { ...place, channel: 2, id: 'shot', hit: 5 }), b.id, b.p);
  world.switchChannel(world.clients.getById(b.id), b.p, 1);
  assert.equal(b.p.channel, 1);
  await waitFor(() => b.p.hp === before - 5, 'a shot in flight survives channel arrival grace');
  b.p.lastCombatAt = 0;
  assert.equal((await b.command('switchChannel', 2)).ok, false);
});

test('shield-only damage earns a share, thorns batch once and a terminal strike never reflects', async t => {
  const a = await enter(t), b = await enter(t, a.room.roomId), { world } = a;
  const now = Date.now(), chief = Object.assign(new Monster(), { ...place, id: 'chief', tier: 'chieftain' as const, hp: 60, maxHp: 100 });
  chief.defenseClock.advance(chief, now - 1100);
  const before = [a.p.spiritStones, b.p.spiritStones];
  const first = world.hitMonster(a.id, a.p, chief, 20, now);
  assert.deepEqual([first.absorbedByShield, first.hpDamage, chief.shield], [20, 0, 0]);
  assert.equal(world.reflections.get(a.p).damage, 20);
  world.hitMonster(b.id, b.p, chief, 60, now, undefined, 0, true);
  assert.ok(!world.reflections.has(b.p));
  world.killMonster(chief, b.id, now);
  world.killMonster(chief, b.id, now);
  assert.ok(a.p.spiritStones > before[0]);
  assert.equal(a.p.spiritStones + b.p.spiritStones - before[0] - before[1], Math.round(8 * kindPay(chief)));
  assert.equal(a.p.honor + b.p.honor, 0);
  assert.equal(a.p.boneShare + b.p.boneShare, kindPay(chief));
  chief.resetFight();
  assert.deepEqual([chief.shield, chief.spikes, chief.defenseClock.uses], [0, '', 0]);
});

test('a disconnected fighter loses only after the grace period and is saved at home', async t => {
  const a = await enter(t), b = await enter(t, a.room.roomId), { world } = a;
  const before = await b.hero.me();
  await a.command('duel', { action: 'invite', to: b.id });
  const id = await waitFor(() => b.calls.shift()?.id, 'invitation');
  assert.equal((await b.command('duel', { action: 'accept', id })).ok, true);
  const ticket = b.room.reconnectionToken;
  b.room.reconnection.enabled = false;
  await b.room.leave(false);
  await waitFor(() => world.sessions.disconnectedAt.has(b.id), 'lost connection');
  const match = world.duels.byCharacter.get(world.characterIds.get(a.id));
  const absent = match.sides[1];
  assert.ok(isDuelMap(a.p.map));
  absent.awayMs = 10000;
  world.duels.tick();
  await waitFor(() => !world.duels.recording.size, 'result writes');
  const saved = await b.hero.me();
  assert.equal(saved.state.duel.losses, 1);
  assert.equal((await a.hero.me()).state.duel.wins, 1);
  assert.deepEqual([saved.map, saved.x, saved.y, saved.spirit_stones, saved.state.inventory],
    [before.map, before.x, before.y, before.spirit_stones, before.state.inventory]);
  const back = await new Client(ws).reconnect(ticket);
  back.onMessage('*', () => {});
  await waitFor(() => back.state?.players?.get(b.id)?.map === place.map, 'back outside arena');
  await back.leave();
});

test('four seconds of thorns enqueue at most four damage checkpoints per attacker', async t => {
  const { world, id, p } = await enter(t);
  const chief = Object.assign(new Monster(), { ...place, id: 'spiny', tier: 'chieftain' as const, hp: 8000, maxHp: 10000 });
  const timers: (() => void)[] = [];
  const clock = t.mock.method(world.clock, 'setTimeout', (fn: () => void, delay: number) => {
    assert.equal(delay, 1000);
    timers.push(fn);
  });
  const damage = t.mock.method(world, 'damage', () => {});
  chief.defenseClock.advance(chief, 0);
  for (let second = 1; second <= 4; second++) {
    for (let n = 0; n < 10; n++) world.hitMonster(id, p, chief, 10, second * 1000 + 100 * n);
    assert.equal(timers.length, 1);
    timers.shift()!();
  }
  clock.mock.restore();
  assert.equal(damage.mock.calls.length, 4);
  for (const call of damage.mock.calls) {
    const args = call.arguments as unknown[];
    assert.equal(args[2], Math.min(10, Math.floor(p.maxHp * 0.03)));
    assert.equal(args[5], true);
  }
});
