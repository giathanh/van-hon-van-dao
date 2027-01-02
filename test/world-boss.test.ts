// The world boss comes by the world clock, grows with the people who fight it and pays once per appearance.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, pool, ws, close } = await boot();
after(close);
const { worldClock } = await import('../dist-server/clock.js');
const { WORLD_BOSS_ID, bossTurn } = await import('../dist-server/world-boss.js');
const { forgetSlain, slainTurn } = await import('../dist-server/scheduled-monster.js');

const at = (time: string) => Date.parse(`2026-12-${time}:00+07:00`);
const setClock = (time: string) => { const start = at(time), boot = Date.now(); worldClock.now = () => start + Date.now() - boot; };
const fighter = () => player({ realm: 'Chí Tôn', map: 'sea', x: 800, y: 560, spirit_stones: 0, cultivation: 0 });

async function enter(token?: string, roomId?: string) {
  const options = { token: token ?? (await player()).token };
  const room: any = roomId ? await new Client(ws).joinById(roomId, options) : await new Client(ws).create('world', options);
  const toasts: string[] = [], gains: any[] = [];
  room.onMessage('*', () => {});
  room.onMessage('toast', (m: any) => toasts.push(String(m)));
  room.onMessage('result', (m: any) => toasts.push(m.text));
  room.onMessage('gain', (m: any) => gains.push(m));
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  const world = matchMaker.getLocalRoomById(room.roomId) as any;
  const boss = () => [...world.state.monsters.values()].find((m: any) => m.id === 'world-boss');
  const self = () => world.state.players.get(room.sessionId);
  /** One plain strike; everything else on the map is out of the way and nobody can die. */
  const strike = async () => {
    for (const m of world.state.monsters.values()) if (m.map === 'sea' && m.id !== 'world-boss') m.alive = false;
    const me = self(), dealt = () => world.monsterDamage.get('world-boss')?.get(room.sessionId) ?? 0, before = dealt();
    me.hp = me.maxHp = 1e6; me.map = 'sea'; me.x = boss().x; me.y = boss().y;
    world.cooldowns.clear();
    room.send('skill', 'normal');
    await waitFor(() => !boss()?.alive || dealt() > before, 'strike');
  };
  return { room, world, toasts, gains, boss, self, strike };
}

test('the schedule: 12, 20 and 22 o\'clock, announced 10 minutes ahead, gone after 30', () => {
  for (const hour of [12, 20, 22]) {
    const start = at(`24T${hour}:00`);
    assert.equal(bossTurn(start - 10 * 60_000 - 1), undefined);
    assert.deepEqual(bossTurn(start - 10 * 60_000), { at: start, here: false });
    assert.deepEqual(bossTurn(start - 1), { at: start, here: false });
    for (let ms = 0; ms < 30 * 60_000; ms += 997) assert.deepEqual(bossTurn(start + ms), { at: start, here: true });
    assert.equal(bossTurn(start + 30 * 60_000), undefined);
  }
});

test('it is announced, comes, and leaves by the clock; nobody can call it', async () => {
  setClock('01T11:49');
  const guest = await enter();
  guest.room.send('worldBoss');
  await waitFor(() => guest.toasts.some(t => t.includes('12, 20 và 22 giờ')), 'refusal');
  assert.equal(guest.boss(), undefined);
  setClock('01T11:50');
  await waitFor(() => guest.toasts.some(t => t.includes('sau 10 phút')), 'announcement');
  assert.equal(guest.boss(), undefined);
  const late = await enter(undefined, guest.room.roomId);
  await waitFor(() => late.toasts.some(t => t.includes('sau 10 phút')), 'told on joining');
  setClock('01T12:00');
  await waitFor(() => guest.boss()?.alive, 'boss');
  assert.deepEqual([guest.boss().hp, guest.boss().maxHp], [18_000, 18_000]);
  await waitFor(() => guest.room.state.bossHere, 'the village is told');
  assert.equal(guest.room.state.monsters.has('world-boss'), false, 'but does not receive the monster');
  setClock('01T12:30');
  await waitFor(() => !guest.boss() && guest.toasts.some(t => t.includes('đã rời đi')), 'gone');
  await waitFor(() => !guest.room.state.bossHere, 'the village is told again');
  assert.equal(guest.toasts.filter(t => t.includes('sẽ xuất hiện')).length, 1, 'announced once');
  await Promise.all([guest.room.leave(), late.room.leave()]);
});

test('every fighter after the first adds 9,000 HP once, even after leaving and coming back', async () => {
  setClock('02T12:00');
  const [a, b] = [await fighter(), await fighter()];
  const one = await enter(a.token);
  await waitFor(() => one.boss()?.alive, 'boss');
  const lost = () => one.boss().maxHp - one.boss().hp;
  await one.strike();
  const hit = lost();
  assert.ok(hit > 0);
  assert.equal(one.boss().maxHp, 18_000);
  let two = await enter(b.token, one.room.roomId);
  assert.equal(one.boss().maxHp, 18_000, 'watching does not count');
  await two.strike(); await two.strike(); await one.strike();
  assert.deepEqual([one.boss().maxHp, lost()], [27_000, hit * 4], 'both current and maximum HP grew');
  await two.room.leave();
  await waitFor(() => one.world.state.players.size === 1, 'left');
  two = await enter(b.token, one.room.roomId);
  await two.strike();
  assert.equal(one.boss().maxHp, 27_000);
  await Promise.all([one, two].map(p => p.room.leave()));
});

test('a newcomer cannot finish a boss with less health than one blow: joining raises its health first', async () => {
  setClock('06T12:00');
  const [a, b] = [await fighter(), await fighter()];
  const one = await enter(a.token), two = await enter(b.token, one.room.roomId);
  await waitFor(() => one.boss()?.alive, 'boss');
  await one.strike();
  const hit = 18_000 - one.boss().hp; // both fighters strike equally hard
  assert.ok(hit > 5);
  one.boss().hp = 5;
  await two.strike();
  assert.equal(one.boss().alive, true);
  assert.deepEqual([one.boss().hp, one.boss().maxHp], [9_005 - hit, 27_000]);
  assert.equal(one.world.monsterDamage.get('world-boss').get(two.room.sessionId), hit, 'credited with the full hit, not with the 5 that were left');
  await Promise.all([one, two].map(p => p.room.leave()));
});

test('the reward is shared by damage as before, and neither a new room nor a restart brings the boss back', async () => {
  setClock('03T20:00');
  const [a, b] = [await fighter(), await fighter()];
  const one = await enter(a.token), two = await enter(b.token, one.room.roomId);
  const other = await enter(); // another room has its own copy of the boss
  await waitFor(() => one.boss()?.alive && other.boss()?.alive, 'boss');
  await one.strike(); await one.strike(); await one.strike(); await two.strike();
  one.boss().hp = 1;
  const dealt = one.world.monsterDamage.get('world-boss');
  dealt.set(one.room.sessionId, 7499); dealt.set(two.room.sessionId, 2500);
  // A capped tick takes only the last point. A second tick and duplicate death cannot pay again.
  one.world.wounds.start(one.boss(), one.room.sessionId, 'bleed', [900, 900], Date.now() - 2100);
  one.world.tickWounds();
  one.world.killMonster(one.boss(), one.room.sessionId, Date.now());
  await waitFor(() => one.self().spiritStones > 0 && two.self().spiritStones > 0, 'paid');
  // Level 18: 144 stones and 205 cultivation, plus 600 and 300 for the world boss.
  assert.deepEqual([one.self().spiritStones, two.self().spiritStones], [108 + 450, 36 + 150]);
  assert.deepEqual([one.self().cultivation, two.self().cultivation], [154 + 225, 51 + 75]);
  assert.deepEqual([one.self().honor, two.self().honor], [23, 8]);
  await waitFor(() => one.gains.length === 2, 'gains'); // the player is told exactly what was paid
  assert.deepEqual([one.gains.reduce((s, m) => s + m.stones, 0), one.gains.filter(m => m.kill).length], [558, 1]);
  await waitFor(async () => (await a.me()).spirit_stones === 558 && (await b.me()).spirit_stones === 186, 'saved at once');
  await waitFor(() => !other.boss(), 'gone from the other room too');
  await Promise.all([one, two, other].map(p => p.room.leave()));

  forgetSlain(WORLD_BOSS_ID); // a restarted server remembers nothing but the database
  const again = await enter(a.token);
  await waitFor(() => slainTurn(WORLD_BOSS_ID) === at('03T20:00'), 'looked up');
  await sleep(1200);
  assert.equal(again.boss(), undefined);
  // Even a copy that is somehow still standing pays nothing.
  again.world.worldBoss.spawn(at('03T20:00'));
  forgetSlain(WORLD_BOSS_ID);
  again.boss().hp = 1;
  await again.strike();
  await sleep(500);
  assert.equal(again.self().spiritStones, 558);
  assert.equal((await pool.query('select 1 from world_boss_kills')).rowCount, 1);
  setClock('03T22:00');
  await waitFor(() => again.boss()?.alive, 'the next appearance comes as usual');
  await again.room.leave();
});

test('killing the world boss right before it leaves while the database is slow still pays in full', async () => {
  setClock('05T12:00');
  const a = await fighter(), one = await enter(a.token);
  await waitFor(() => one.boss()?.alive, 'boss');
  one.boss().hp = 1;
  let releaseDb!: () => void;
  const dbGate = new Promise<void>(resolve => { releaseDb = resolve; });
  const origQuery = pool.query.bind(pool);
  pool.query = (async (sql: any, params?: any) => {
    if (typeof sql === 'string' && sql.includes('insert into "world_boss_kills"')) await dbGate;
    return origQuery(sql, params);
  }) as any;
  try {
    await one.strike();
    setClock('05T12:30'); // the boss's time is up before the DB write finishes
    await waitFor(() => !one.boss(), 'removed on schedule');
    releaseDb();
    await waitFor(() => one.self().spiritStones === 144 + 600, 'paid in full despite slow DB');
    await waitFor(async () => (await a.me()).spirit_stones === 744, 'saved');
  } finally {
    releaseDb();
    pool.query = origQuery;
  }
  await one.room.leave();
});

test('a restart before the kill lets the same appearance go on, and it can still be paid once', async () => {
  setClock('04T12:10');
  const a = await fighter(), one = await enter(a.token);
  await waitFor(() => one.boss()?.alive, 'boss');
  await one.room.leave(); // the empty room is gone, as after a restart
  const two = await enter(a.token);
  await waitFor(() => two.boss()?.alive, 'boss again');
  two.boss().hp = 1;
  await two.strike();
  await waitFor(() => two.self().spiritStones === 744, 'paid');
  await two.room.leave();
});
