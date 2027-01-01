import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { CAMPS, FIELD, POINT, SIDES } from '../dist-server/battlefield.js';
import { boot, waitFor } from './helpers.ts';

process.env.WORLD_CLOCK = '2027-01-01T20:59';
const { worldClock } = await import('../dist-server/clock.js');
const { player, ws, close, pool } = await boot();
after(close);

type Hero = Awaited<ReturnType<typeof player>>;
async function enter(hero: Hero, ticket?: string) {
  const client = new Client(ws);
  const room = ticket ? await client.reconnect<any>(ticket) : await client.joinOrCreate<any>('world', { token: hero.token });
  const world: any = matchMaker.getLocalRoomById(room.roomId);
  const chat: string[] = [], errors: string[] = [], notices: string[] = [];
  room.onMessage('*', () => {});
  room.onMessage('chat', m => chat.push(m.text));
  room.onMessage('result', m => { if (!m.ok) errors.push(m.action); });
  room.onMessage('toast', m => notices.push(m));
  await waitFor(() => room.state?.players?.get(room.sessionId), 'client joined');
  const p = world.state.players.get(room.sessionId);
  const leave = async () => {
    if (!world.state.players.has(room.sessionId)) return;
    await room.leave();
    // Ten saves share one database: a busy machine needs longer, and closing early would drop the database under them.
    await waitFor(() => !world.state.players.has(room.sessionId), 'departure saved', 30_000);
  };
  return { room, world, hero, p, chat, errors, notices, leave };
}

test('Huyết Sa signs up, fights, restores players and settles each result once', async t => {
  let start = Date.parse('2027-01-01T21:00:00+07:00'), now = start - 60_000;
  t.mock.method(worldClock, 'now', () => now);
  const roster: Awaited<ReturnType<typeof enter>>[] = [];
  t.after(async () => { await Promise.all(roster.map(h => h.leave())); });
  for (let i = 0; i < 10; i++) {
    const hero = await player(i ? {} : { weapon: 'Trượng', realm: 'Chí Tôn' },
      { honor: 17, inventory: { 'Hồi Xuân Đan': 1, 'Ngưng Khí Đan': 1 } });
    roster.push(await enter(hero));
  }
  const [a, b, witness] = roster, { world } = a;
  assert.ok(roster.every(h => h.world === world));
  const tick = (offset: number) => { now = start + offset; world.tickField(); };
  const signup = async () => {
    tick(-60_000);
    for (const h of roster) h.room.send('battlefield', true);
    await waitFor(() => world.signups.size === 10, 'signups');
  };
  const settle = async () => {
    assert.equal(world.fighters.size, 0);
    assert.equal(world.sessions.dungeonReturn.size, 0);
    return Promise.all(roster.map(h => waitFor(async () => {
      const row = await h.hero.me();
      return row.state.battlefield?.turn === start + 900_000 && row;
    }, 'record')));
  };

  await signup();
  b.room.send('battlefield', false);
  await waitFor(() => world.signups.size === 9, 'withdraw');
  tick(0);
  await waitFor(() => a.notices.some(m => m.includes('Hủy trận')), 'cancellation');
  assert.equal(world.fighters.size, 0);
  assert.equal(world.signups.size, 0);

  start += 86400_000;
  await signup();
  tick(0);
  tick(900_000);
  for (const row of await settle()) assert.equal(row.state.battlefield.draws, 1);

  start += 86400_000;
  assert.equal((await a.hero.post('/api/moderation/block', { name: b.hero.name })).status, 200);
  await signup();
  const before = roster.map(({ p }) => {
    Object.assign(p, { hp: 45, mp: 12, lastCombatAt: Date.now() });
    return [p.map, p.x, p.y, p.hp, p.mp, p.spiritStones, p.cultivation, p.honor];
  });
  tick(0);
  for (const h of roster) {
    await waitFor(() => h.room.state.players.get(h.room.sessionId)?.map === FIELD, 'field visible');
    assert.deepEqual([h.p.hp, h.p.maxHp, h.p.mp, h.p.maxMp, h.p.power, h.p.bonus], [8000, 8000, 400, 400, 100, 0]);
  }
  const side = SIDES.indexOf(a.p.banner), other = 1 - side;
  const team = roster.filter(h => h.p.banner === SIDES[side]), enemies = roster.filter(h => h.p.banner === SIDES[other]);
  assert.deepEqual([team.length, enemies.length], [5, 5]);
  const ally = team[1], foe = enemies[0];
  b.room.send('chat', 'blocked');
  await waitFor(() => witness.chat.includes('blocked'), 'observer heard');
  witness.room.send('chat', 'visible');
  await waitFor(() => a.chat.includes('visible'), 'marker');
  assert.ok(!a.chat.includes('blocked'));

  a.room.send('skill', 'normal');
  await waitFor(() => a.notices.includes('Rời trại để tấn công'), 'camp refusal');
  Object.assign(a.p, CAMPS[other], { x: CAMPS[other].x + 120 });
  a.room.send('skill', 'q');
  await waitFor(() => a.errors.includes('q'), 'enemy camp protected');
  assert.equal(a.p.mp, 400);
  Object.assign(a.p, POINT, { x: POINT.x - 10, lastMove: Date.now() - 500, hp: 5000 });
  a.room.send('move', POINT);
  await waitFor(() => a.p.x === POINT.x, 'entered point');
  a.room.send('artifact');
  a.room.send('meditate', true);
  await waitFor(() => a.errors.includes('artifact'), 'artifact blocked');
  assert.equal(a.p.meditating, false);
  for (const pill of ['Hồi Xuân Đan', 'Ngưng Khí Đan']) {
    assert.equal((await a.hero.post('/api/life/alchemy/use', { pill })).status, 400, pill);
    assert.equal((await a.hero.me()).state.inventory[pill], 1);
  }
  a.room.send('skill', 'e');
  await waitFor(() => a.p.hp === 5400, 'staff E');
  a.room.send('skill', 'r');
  await waitFor(() => a.p.hp === 5720, 'staff R');
  const score = () => [world.fieldScore[side], world.fieldScore[other]];
  tick(5000);
  assert.deepEqual(score(), [1, 0]);
  Object.assign(ally.p, POINT);
  Object.assign(foe.p, POINT, { x: POINT.x + 10 });
  // Huyết Sa uses the unsplit W, without monster defences, tiers or ticks.
  world.roll = () => .999;
  const casts: { skill: string; dmg: number; hitTier?: string }[] = [];
  a.room.onMessage('vfx', v => { if (v.fromId === a.room.sessionId) casts.push(v); });
  a.room.send('skill', 'w');
  const strike = await waitFor(() => casts.find(v => v.skill === 'w'), 'staff W');
  assert.deepEqual([strike.dmg, strike.hitTier, foe.p.hp], [155, undefined, 7845]);
  foe.p.hp = 1;
  tick(10000);
  assert.deepEqual(score(), [1, 0]);
  a.room.send('skill', 'normal');
  await waitFor(() => foe.p.hp === 0, 'enemy defeated');
  assert.equal(ally.p.hp, 8000);
  assert.deepEqual(score(), [6, 0]);
  tick(14999);
  assert.equal(foe.p.hp, 0);
  tick(15000);
  assert.deepEqual([foe.p.hp, foe.p.x, foe.p.y], [8000, CAMPS[other].x, CAMPS[other].y]);
  const ticket = ally.room.reconnectionToken;
  ally.room.reconnection.enabled = false;
  await ally.room.leave(false);
  Object.assign(ally, await enter(ally.hero, ticket));
  assert.deepEqual([ally.p.banner, ally.p.x], [SIDES[side], POINT.x]);
  const lastR = world.sessions.cooldownAt(a.room.sessionId, 'r');
  assert.ok(lastR > 0);
  await a.leave();
  const saved = await a.hero.me();
  assert.deepEqual([saved.map, saved.x, saved.y, saved.state.vitals.hp, saved.state.vitals.mp], before[0].slice(0, 5));
  Object.assign(a, await enter(a.hero));
  assert.deepEqual([a.p.banner, a.p.hp, a.p.x], [SIDES[side], 5720, POINT.x]);
  assert.equal(world.sessions.cooldownAt(a.room.sessionId, 'r'), lastR, 'a fresh login cannot reset the ultimate');
  tick(900_000);
  tick(901_000);
  roster.forEach(({ p }, i) => {
    assert.equal(p.banner, '');
    assert.deepEqual([p.map, p.x, p.y, p.hp, p.mp, p.spiritStones, p.cultivation, p.honor], before[i]);
  });
  const rows = await settle();
  rows.forEach(({ state, spirit_stones, cultivation }, i) => {
    assert.deepEqual([spirit_stones, cultivation, state.honor], before[i].slice(5));
    const r = state.battlefield;
    assert.deepEqual([r.wins, r.losses, r.draws], team.includes(roster[i]) ? [1, 0, 1] : [0, 1, 1]);
    assert.equal(!!r.medal, i === 0);
  });

  start += 86400_000;
  await signup();
  tick(0);
  const leaving = roster.filter(h => h.p.banner === SIDES[0]);
  // A final save can fail and be retried after endField has removed every fighter.
  const offline = leaving[0], id = world.characterIds.get(offline.room.sessionId);
  const prior = world.fighters.get(id).before;
  await world.savePlayer(offline.room.sessionId);
  const retry = t.mock.method(world, 'retryUnsaved', async () => {});
  await pool.query("create function fail_departure() returns trigger language plpgsql as $$ begin raise exception 'simulated outage'; end $$");
  await pool.query(`create trigger outage before update on characters for each row when (old.id = '${id}') execute function fail_departure()`);
  offline.p.lastCombatAt = Date.now() + 1000; // force a write even when the pre-match vitals are unchanged
  await offline.leave();
  await pool.query('drop trigger outage on characters');
  assert.equal(retry.mock.callCount(), 1);
  retry.mock.restore();
  await Promise.all(leaving.slice(1).map(h => h.leave()));
  tick(1000);
  (await settle()).forEach((row, i) => {
    const key = leaving.includes(roster[i]) ? 'losses' : 'wins';
    assert.equal(row.state.battlefield[key], rows[i].state.battlefield[key] + 1);
  });
  await world.writeUnsaved(id);
  const restored = await offline.hero.me();
  assert.deepEqual([restored.map, restored.x, restored.y, restored.state.vitals.hp, restored.state.vitals.mp],
    [prior.map, prior.x, prior.y, prior.hp, prior.mp]);
});
