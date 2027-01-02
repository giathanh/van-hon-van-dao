// Events of the world clock and the weather (issue #241): the storm beast and the midnight herb.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, pool, ws, close } = await boot();
after(close);
const { worldClock } = await import('../dist-server/clock.js');
const { HERB_STAY_MS, NIGHT_HERB, STORM_BEAST, STORM_HOURS, herbTurn, stormTurn } = await import('../dist-server/world-events.js');
const { SPELL_MS, weatherAt } = await import('../dist-server/weather.js');
const { canStand } = await import('../dist-server/terrain.js');
const { forgetSlain, slainTurn } = await import('../dist-server/scheduled-monster.js');
const { MONSTERS, NPCS, PORTALS } = await import('../dist-server/world.js');
const { SCENERY } = await import('../dist-server/scenery.js');

const setClock = (ms: number) => { const boot = Date.now(); worldClock.now = () => ms + Date.now() - boot; };
const MIDNIGHT = Date.parse('2026-12-25T00:00:00+07:00');
const wet = (ms: number) => weatherAt(STORM_BEAST.map, ms) === 'giong';
const hourOf = (ms: number) => new Date(ms + 7 * 3600_000).getUTCHours();
const inHours = (ms: number) => hourOf(ms) >= STORM_HOURS.from && hourOf(ms) < STORM_HOURS.to;
const firstSpell = (wanted: (at: number) => boolean) => {
  let at = Date.parse('2026-12-24T00:00:00+07:00');
  while (!wanted(at)) at += SPELL_MS;
  return at;
};
/** The first storm of the beast's hours after a calm spell and followed by one, so that it can be watched from the warning to the end. */
const STORM = firstSpell(at => inHours(at) && !wet(at - SPELL_MS) && wet(at) && !wet(at + SPELL_MS));

async function enter(token?: string, roomId?: string) {
  const options = { token: token ?? (await player()).token };
  const room: any = roomId ? await new Client(ws).joinById(roomId, options) : await new Client(ws).create('world', options);
  const toasts: string[] = [], results: any[] = [];
  room.onMessage('*', () => {});
  room.onMessage('toast', (m: any) => toasts.push(String(m)));
  room.onMessage('result', (m: any) => results.push(m));
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  const world = matchMaker.getLocalRoomById(room.roomId) as any;
  const self = () => world.state.players.get(room.sessionId);
  const beast = () => world.state.monsters.get(STORM_BEAST.id);
  const pick = async () => { const n = results.length; room.send('pickHerb'); return waitFor(() => results[n], 'answer'); };
  const standAt = (x: number, y: number, map = NIGHT_HERB.map) => Object.assign(self(), { map, x, y });
  /** One plain strike on the beast, with nothing else in reach. */
  const strike = async () => {
    for (const m of world.state.monsters.values()) if (m.map === STORM_BEAST.map && m.id !== STORM_BEAST.id) m.alive = false;
    for (const p of world.state.players.values()) if (p !== self()) p.x = 1500;
    const me = self(), before = beast().hp;
    me.hp = me.maxHp = 1e6; standAt(beast().x, beast().y, STORM_BEAST.map);
    world.cooldowns.clear();
    room.send('skill', 'normal');
    await waitFor(() => !beast()?.alive || beast().hp < before, 'strike');
  };
  return { room, world, toasts, self, beast, pick, standAt, strike };
}

test('the times: the herb for half an hour after midnight, the beast in a thunderstorm, both announced ahead', () => {
  assert.equal(herbTurn(MIDNIGHT - 10 * 60_000 - 1), undefined);
  assert.deepEqual(herbTurn(MIDNIGHT - 10 * 60_000), { at: MIDNIGHT, here: false });
  assert.deepEqual(herbTurn(MIDNIGHT), { at: MIDNIGHT, here: true });
  assert.deepEqual(herbTurn(MIDNIGHT + HERB_STAY_MS - 1), { at: MIDNIGHT, here: true });
  assert.equal(herbTurn(MIDNIGHT + HERB_STAY_MS), undefined);
  assert.equal(stormTurn(STORM - 5 * 60_000 - 1), undefined);
  assert.deepEqual(stormTurn(STORM - 5 * 60_000), { at: STORM, here: false });
  assert.deepEqual(stormTurn(STORM + SPELL_MS - 1), { at: STORM, here: true });
  assert.equal(stormTurn(STORM + SPELL_MS), undefined);
  const outside = firstSpell(at => !inHours(at) && !wet(at - SPELL_MS) && wet(at));
  assert.equal(stormTurn(outside - 60_000), undefined, 'a storm at another hour is not announced');
  assert.equal(stormTurn(outside), undefined, 'and brings nothing');
  for (let at = Date.parse('2026-12-01T00:00:00+07:00'), end = at + 30 * 24 * 3600_000; at < end; at += SPELL_MS) {
    assert.equal(!!stormTurn(at)?.here, wet(at) && inHours(at), new Date(at).toISOString());
  }
});

test('both stand on open ground, away from scenery, gates, people and other monsters', () => {
  for (const spot of [NIGHT_HERB, STORM_BEAST]) {
    assert.ok(canStand(spot.map, spot));
    for (const o of [...PORTALS, ...NPCS, ...MONSTERS].filter(o => o.map === spot.map)) assert.ok(Math.hypot(o.x - spot.x, o.y - spot.y) > 150);
    for (const m of MONSTERS.filter(m => m.map === spot.map)) assert.ok(Math.hypot(m.x - spot.x, m.y - spot.y) > 340, `${m.name} sees it from home`);
    for (const [art, x, foot] of SCENERY[spot.map]) assert.ok(Math.hypot(x - spot.x, foot - 60 - spot.y) >= 110, `${art} at ${x},${foot} hides it`); // art stands up from its foot
  }
});

test('the midnight herb: everybody sees it at the same time and picks it once a night', async () => {
  setClock(MIDNIGHT - 60_000);
  const a = await player(), had = (await a.me()).state.inventory['Linh Thảo'] ?? 0;
  const one = await enter(a.token), guest = await enter(undefined, one.room.roomId);
  await waitFor(() => guest.room.state.events.includes(`${NIGHT_HERB.name} sau 1 phút`), 'announced on screen');
  one.standAt(NIGHT_HERB.x, NIGHT_HERB.y);
  assert.equal((await one.pick()).ok, false, 'not yet');
  setClock(MIDNIGHT);
  await waitFor(() => one.room.state.nightHerb && guest.room.state.nightHerb, 'grown');
  await waitFor(() => one.toasts.some(t => t.includes('đang mọc')) && guest.toasts.some(t => t.includes('đang mọc')), 'both told');
  assert.match((await guest.pick()).text, /lại gần/);
  one.standAt(NIGHT_HERB.x + NIGHT_HERB.reach + 5, NIGHT_HERB.y);
  assert.equal((await one.pick()).ok, false, 'too far');
  one.standAt(NIGHT_HERB.x, NIGHT_HERB.y);
  one.room.send('pickHerb'); // twice at once
  assert.ok(await one.pick());
  const herbs = async () => { const { state } = await a.me(); return [state.inventory['Linh Thảo'] - had, state.stats.herbs]; };
  await waitFor(async () => (await herbs())[0] === NIGHT_HERB.herbs, 'saved');
  await sleep(300);
  assert.deepEqual(await herbs(), [NIGHT_HERB.herbs, NIGHT_HERB.herbs]);
  await Promise.all([one.room.leave(), guest.room.leave()]);

  const again = await enter(a.token); // a new room, as after a restart: only the database remembers
  await waitFor(() => again.room.state.nightHerb, 'still growing');
  again.standAt(NIGHT_HERB.x, NIGHT_HERB.y);
  assert.match((await again.pick()).text, /đã hái/);
  assert.equal((await herbs())[0], NIGHT_HERB.herbs);
  setClock(MIDNIGHT + 24 * 3600_000);
  await waitFor(() => again.room.state.nightHerb, 'the next night');
  assert.equal((await again.pick()).ok, true);
  await again.room.leave();
  assert.equal((await herbs())[0], 2 * NIGHT_HERB.herbs);
});

test('the storm beast: comes with the storm, pays once even across a restart, gone when the sky clears', async () => {
  setClock(STORM - 60_000);
  const a = await player({ realm: 'Chí Tôn', map: STORM_BEAST.map, x: 800, y: 560, spirit_stones: 0, cultivation: 0 });
  const one = await enter(a.token), guest = await enter(undefined, one.room.roomId);
  await waitFor(() => guest.room.state.events.includes(`${STORM_BEAST.name} sau 1 phút`), 'announced on screen');
  assert.equal(one.beast(), undefined);
  setClock(STORM);
  await waitFor(() => one.beast()?.alive && guest.room.state.events.includes(`${STORM_BEAST.name} ở`), 'came out');
  await waitFor(() => one.toasts.some(t => t.includes('xuất hiện ở')), 'told');
  assert.equal(one.beast().hp, STORM_BEAST.hp);
  one.beast().hp = 1;
  one.world.wounds.start(one.beast(), one.room.sessionId, 'poison', [900, 900], Date.now() - 2100);
  one.world.tickWounds();
  one.world.killMonster(one.beast(), one.room.sessionId, Date.now());
  await waitFor(async () => (await a.me()).spirit_stones === STORM_BEAST.level * 8 * STORM_BEAST.crowd, 'paid and saved');
  assert.equal((await a.me()).cultivation, (25 + STORM_BEAST.level * 10) * STORM_BEAST.crowd);
  await sleep(1200);
  assert.equal(one.beast().alive, false, 'does not respawn');
  await Promise.all([one.room.leave(), guest.room.leave()]);

  forgetSlain(STORM_BEAST.id); // a restarted server remembers nothing but the database
  const again = await enter(a.token);
  await waitFor(() => slainTurn(STORM_BEAST.id) === STORM, 'looked up');
  assert.equal(again.beast(), undefined);
  again.world.stormBeast.spawn(STORM); // even a copy that is somehow still standing pays nothing
  forgetSlain(STORM_BEAST.id);
  again.beast().hp = 1;
  await again.strike();
  await sleep(500);
  assert.equal(again.self().spiritStones, STORM_BEAST.level * 8 * STORM_BEAST.crowd);
  assert.equal((await pool.query('select 1 from storm_beast_kills')).rowCount, 1);

  forgetSlain(STORM_BEAST.id);
  await pool.query('delete from storm_beast_kills');
  again.world.state.monsters.delete(STORM_BEAST.id); // the dead one would otherwise lie there until the storm ends
  await waitFor(() => again.beast()?.alive, 'standing');
  setClock(STORM + SPELL_MS);
  await waitFor(() => !again.beast() && again.toasts.some(t => t.includes('lẩn mất')), 'gone');
  await again.room.leave();
});

test('killing the storm beast right before the sky clears while the database is slow still pays in full', async () => {
  const nextStorm = firstSpell(at => at > STORM + SPELL_MS && inHours(at) && !wet(at - SPELL_MS) && wet(at) && !wet(at + SPELL_MS));
  setClock(nextStorm);
  const a = await player({ realm: 'Chí Tôn', map: STORM_BEAST.map, x: 800, y: 560, spirit_stones: 0, cultivation: 0 });
  const one = await enter(a.token);
  await waitFor(() => one.beast()?.alive, 'beast');
  one.beast().hp = 1;
  let releaseDb!: () => void;
  const dbGate = new Promise<void>(resolve => { releaseDb = resolve; });
  const origQuery = pool.query.bind(pool);
  pool.query = (async (sql: any, params?: any) => {
    if (typeof sql === 'string' && sql.includes('insert into "storm_beast_kills"')) await dbGate;
    return origQuery(sql, params);
  }) as any;
  try {
    await one.strike();
    setClock(nextStorm + SPELL_MS); // the storm clears before the DB write finishes
    await waitFor(() => !one.beast(), 'removed on schedule');
    releaseDb();
    const expectedStones = STORM_BEAST.level * 8 * STORM_BEAST.crowd;
    await waitFor(() => one.self().spiritStones === expectedStones, 'paid in full despite slow DB');
    await waitFor(async () => (await a.me()).spirit_stones === expectedStones, 'saved');
  } finally {
    releaseDb();
    pool.query = origQuery;
  }
  await one.room.leave();
});

test('a wounded storm beast stays across consecutive storms with its lost HP intact', async () => {
  const doubleStorm = firstSpell(at => inHours(at) && wet(at) && wet(at + SPELL_MS));
  setClock(doubleStorm);
  const a = await player({ realm: 'Chí Tôn', map: STORM_BEAST.map, x: 800, y: 560, spirit_stones: 0, cultivation: 0 });
  const one = await enter(a.token);
  await waitFor(() => one.beast()?.alive, 'beast');
  await one.strike();
  const woundedHp = one.beast().hp;
  assert.ok(woundedHp > 0 && woundedHp < STORM_BEAST.hp);
  setClock(doubleStorm + SPELL_MS);
  await sleep(1200);
  assert.equal(one.beast()?.alive, true);
  assert.equal(one.beast().hp, woundedHp);
  await one.room.leave();
});
