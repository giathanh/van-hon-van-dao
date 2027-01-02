// The room clock is frozen after join. Tests drive wound and domain ticks explicitly.
import assert from 'node:assert/strict';
import { after, test, type TestContext } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { FIELD } from '../dist-server/battlefield.js';
import { duelMap } from '../dist-server/duel-rules.js';
import type { VfxMessage } from '../dist-server/vfx.js';
import type { TicksMessage } from '../dist-server/damage-over-time.js';
import { boot, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);

async function enter(t: TestContext, weapon: string, roomId?: string) {
  const hero = await player({ x: 569, y: 817, weapon, cultivation: 0, spirit_stones: 0 });
  const opts = { token: hero.token }, client = new Client(ws);
  const room = roomId ? await client.joinById(roomId, opts) : await client.create('world', opts);
  t.after(async () => { await room.leave(); });
  const vfx: VfxMessage[] = [], ticks: TicksMessage[] = [], results: { action: string; ok: boolean; text: string }[] = [];
  room.onMessage('*', () => {});
  room.onMessage('vfx', v => vfx.push(v));
  room.onMessage('ticks', m => ticks.push(m));
  room.onMessage('result', r => results.push(r));
  const id = room.sessionId, world: any = matchMaker.getLocalRoomById(room.roomId);
  await waitFor(() => room.state?.players?.get(id), 'joined');
  world.clock.clear();
  const p = world.state.players.get(id);
  const mobs = [...world.state.monsters.values()].slice(0, 8);
  const place = (count: number, hp: number) => {
    for (const m of world.state.monsters.values()) m.alive = false;
    for (const [i, m] of mobs.slice(0, count).entries()) Object.assign(m, {
      x: p.x + 30 + 10 * i, y: p.y, name: 'Linh Thỏ', level: 1, map: p.map, channel: p.channel,
      hp, maxHp: hp, alive: true, boss: false, returning: false,
    });
  };
  const strike = async (skill: string) => {
    const n = vfx.length;
    room.send('skill', skill);
    return waitFor(() => vfx.slice(n).find(v => v.fromId === id && v.skill === skill), skill);
  };
  return { id, room, world, p, mobs, place, vfx, ticks, results, strike };
}

test('a covered player only counters a recent attacker, even if another target is closer', async t => {
  const h = await enter(t, 'Kiếm'), ally = await enter(t, 'Kiếm', h.room.roomId);
  h.place(3, 200);
  const [idle, expired, attacker] = h.mobs;
  h.room.send('skill', 'counter');
  await h.strike('e'); // barrier after an ignored counter
  assert.deepEqual([idle.hp, expired.hp, attacker.hp, h.world.sessions.cooldownAt(h.id, 'normal')], [200, 200, 200, 0]);
  const struck: string[] = [];
  h.room.onMessage('struck', id => struck.push(id));
  h.world.monsterHit(expired, h.id, h.p);
  await h.p.hits;
  expired.fight.counterUntil.set(h.p, Date.now() - 1);
  h.world.monsterHit(attacker, h.id, h.p, undefined, h.p.channel);
  h.world.monsterHit(attacker, ally.id, ally.p);
  await Promise.all([h.p.hits, ally.p.hits]);
  await waitFor(() => struck.includes(attacker.id), 'ranged hit landed');
  h.room.send('skill', 'counter');
  await waitFor(() => attacker.hp < 200, 'counter hit');
  assert.deepEqual([idle.hp, expired.hp], [200, 200]);
  assert.ok(h.world.sessions.cooldownAt(h.id, 'normal') > 0);
});

test('an out-of-range cast costs no MP or cooldown, bow reaches a target at 230', async t => {
  const h = await enter(t, 'Quyền');
  h.place(1, 100);
  const mob = h.mobs[0], mp = h.p.mp;
  mob.x = h.p.x + 160;
  h.room.send('skill', 'q');
  assert.equal((await waitFor(() => h.results[0], 'miss')).ok, false);
  assert.deepEqual([mob.hp, h.p.mp, h.world.sessions.cooldownAt(h.id, 'q')], [100, mp, 0]);
  h.p.weapon = 'Cung';
  mob.x = h.p.x + 230;
  await h.strike('q');
  assert.ok(mob.hp < 100 && h.p.mp < mp);
});

test('a critical finisher is identical on both screens, with no credit for overkill or repeated deaths', async t => {
  const h = await enter(t, 'Kiếm'), friend = await enter(t, 'Kiếm', h.room.roomId);
  h.place(1, 30);
  const mob = h.mobs[0];
  await friend.strike('normal');
  const hp = mob.hp;
  h.world.roll = () => .995;
  const hit = await h.strike('normal');
  const seen = await waitFor(() => friend.vfx.find(v => v.fromId === h.id), 'nearby view');
  assert.deepEqual([hit.hitTier, hit.dmg, hit.hpDamage], ['super', 62, hp]);
  assert.deepEqual([seen.hitTier, seen.dmg, seen.hpDamage], [hit.hitTier, hit.dmg, hp]);
  h.world.killMonster(mob, h.id, Date.now());
  assert.equal(h.world.hitMonster(h.id, h.p, mob, 5000, Date.now()).hpDamage, 0);
  assert.ok(!h.world.monsterDamage.has(mob.id));
  assert.deepEqual([h.p.kills, friend.p.kills, h.p.spiritStones + friend.p.spiritStones, h.p.cultivation + friend.p.cultivation], [1, 1, 8, 35]);
  assert.equal((await h.strike('e')).hitTier, undefined);
});

test('splash rolls independently, charges once and pays exactly once per slain target', async t => {
  const h = await enter(t, 'Kiếm');
  h.place(8, 100);
  for (const m of h.mobs.slice(0, 3)) m.hp = 1;
  const rolls = [0, .91, .99, 0, 0], before = h.p.mp;
  h.world.roll = () => rolls.shift() ?? 0;
  const hit = await h.strike('w');
  assert.deepEqual([hit, ...hit.others!].map(v => v.hitTier), ['normal', 'crit', 'super', 'normal', 'normal']);
  assert.deepEqual(h.mobs.map(m => m.hp), [0, 0, 0, 81, 81, 100, 100, 100]);
  assert.equal(h.p.mp, before - h.world.castStats(h.p, 'w').mp);
  assert.ok(h.world.sessions.cooldownAt(h.id, 'w') > 0);
  assert.deepEqual([h.p.kills, h.p.spiritStones, h.p.cultivation], [3, 24, 105]);
});

test('wound ticks ignore critical tier and equipment changes, stay batched, and stop on a kill', async t => {
  const h = await enter(t, 'Quạt');
  h.place(2, 1000);
  const [a, b] = h.mobs;
  const cast = h.world.castStats(h.p, 'w');
  const ordinary = h.world.strikeOn(h.p, a, 'w', cast);
  h.world.roll = () => .999;
  const critical = h.world.strikeOn(h.p, a, 'w', cast);
  assert.ok(critical.dmg > ordinary.dmg);
  assert.deepEqual(critical.ticks, ordinary.ticks);
  const now = Date.now() - 1100;
  h.world.woundMonster(h.id, h.p, a, 'w', critical.ticks, now);
  h.world.woundMonster(h.id, h.p, b, 'w', [3], now, true);
  h.p.bonus = 999;
  a.hp = 1;
  h.world.tickWounds();
  h.world.tickWounds();
  const batch = await waitFor(() => h.ticks[0], 'ticks');
  assert.deepEqual(batch.hits.map(v => [v.dmg, v.hpDamage, !!v.side]), [[ordinary.ticks[0], 1, false], [3, 3, true]]);
  assert.deepEqual([h.ticks.length, a.alive, a.wounds, b.hp, h.p.kills], [1, false, '', 997, 1]);
  h.world.wounds.start(b, h.id, 'bleed', [1, 2, 3], Date.now());
  b.hp = h.world.strikeOn(h.p, b, 'r', h.world.castStats(h.p, 'r')).dmg + 1;
  const hit = await h.strike('r');
  assert.deepEqual([hit.burst?.dmg, hit.burst?.hpDamage, h.p.kills, b.alive, b.wounds], [12, 1, 2, false, '']);
});

test('direct domain messages enforce the realm and both arena exclusions, cooldown and expiry', async t => {
  const h = await enter(t, 'Kiếm');
  const open = async () => {
    const n = h.results.length;
    h.room.send('domain');
    return waitFor(() => h.results.slice(n).find(r => r.action === 'domain'), 'domain answer');
  };
  assert.equal((await open()).ok, false);
  h.p.realm = 'Thiên Tượng';
  for (const map of [FIELD, duelMap('test')]) {
    h.p.map = map;
    assert.equal((await open()).ok, false);
    assert.ok(!h.p.inDomain);
  }
  h.p.map = 'village';
  const answer = await open();
  assert.ok(answer.ok);
  assert.match(answer.text, /Chưa chọn Ý Cảnh/);
  assert.deepEqual([h.p.inDomain, h.p.domainRadius, h.p.domainFamily], [true, 220, 'slow']);
  assert.equal((await open()).ok, false);
  h.world.tickDomains(h.p.domainUntil);
  assert.deepEqual([h.p.inDomain, h.p.domainRadius, h.p.domainUntil], [false, 0, 0]);
});

test('R8 ultimate pulls through open ground, respecting the river bank, tether and boss immunity', async t => {
  const h = await enter(t, 'Kiếm');
  h.place(3, 1000);
  const [ordinary, tethered, boss] = h.mobs;
  Object.assign(h.p, { realm: 'Động Hư', x: 600, y: 817, inDomain: true, domainRadius: 220, domainUntil: Date.now() + 8000 });
  for (const m of [ordinary, tethered, boss]) Object.assign(m, { x: 700, y: 817, spawnX: 700, spawnY: 817 });
  tethered.spawnX = 1200;
  boss.boss = true;
  await h.strike('r');
  assert.deepEqual([ordinary.x, tethered.x, boss.x], [620, 700, 700]);
  Object.assign(h.p, { x: 1800, y: 1938 });
  Object.assign(ordinary, { x: 1800, y: 1818, spawnX: 1800, spawnY: 1818 });
  h.world.pullInDomain(h.p, Date.now());
  assert.equal(ordinary.y, 1818);
  h.world.endEffect(h.id, h.p);
  assert.ok(!h.p.inDomain);
});

test('channel changes, the homeward run and a fallen attacker all discard pending wounds', async t => {
  const h = await enter(t, 'Bút');
  h.place(3, 100);
  const [away, home, other] = h.mobs;
  for (const m of [away, home, other]) h.world.wounds.start(m, h.id, 'death', [50], Date.now() - 1100);
  away.channel = 2;
  home.returning = true;
  other.map = 'sea';
  h.world.tickWounds();
  for (const m of [away, home, other]) assert.deepEqual([m.hp, m.wounds], [100, '']);
  away.channel = h.p.channel;
  h.world.wounds.start(away, h.id, 'death', [50], Date.now() - 1100);
  h.world.endEffect(h.id, h.p);
  h.world.tickWounds();
  assert.deepEqual([away.hp, away.wounds], [100, '']);
});
