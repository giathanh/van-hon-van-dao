// The tribulation as it is really played (#619): real lightning, the real 20 seconds and real messages. settleTrial() in trial-helper.ts skips all of these.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';
import { trialRing, trialRoute } from './trial-helper.ts';
import { isTribulation, TRIBULATION } from '../dist-server/tribulation-rules.js';

const { player, ws, close } = await boot();
after(close);

const home = { map: 'battlefield', x: 200, y: 550 }, full = 60_500, lost = 42_350;
let roomId = '';
/** A first attempt at R1 with a pill. The body stands where it was before, with the same health and spirit. */
async function attempt() {
  const hero = await player({ ...home, layer: 9, cultivation: full }, { soulRings: [trialRing()], inventory: { 'Ngưng Khí Đan': 1 } });
  const client = new Client(ws), options = { token: hero.token };
  const room = roomId ? await client.joinById<any>(roomId, options) : await client.create<any>('world', options);
  roomId = room.roomId;
  const warnings: any[] = [], ends: any[] = [], bolts: any[] = [], numbers: any[] = [];
  room.onMessage('*', () => {});
  room.onMessage('vfx', m => { if (m.skill === 'telegraph') warnings.push(m); else if (m.from === 'Thiên kiếp') bolts.push(m); });
  room.onMessage('shotHit', m => numbers.push(m));
  room.onMessage('tribulationEnd', m => ends.push(m));
  const world: any = matchMaker.getLocalRoomById(room.roomId), id = room.sessionId;
  await waitFor(() => room.state?.players?.get(id), 'join');
  const p = world.state.players.get(id), body = [p.map, p.x, p.y];
  assert.equal((await hero.post(trialRoute)).status, 200);
  assert.ok(isTribulation(p.map));
  const settled = () => waitFor(async () => !isTribulation((world.state.players.get(id) ?? home).map) && !(await hero.me()).state.tribulationTrial, 'settled', 30_000);
  const fell = () => waitFor(() => p.hp <= 0, 'fell', 20_000);
  return { hero, room, world, id, p, body, trial: { map: p.map as string, maxHp: p.maxHp as number }, warnings, bolts, numbers, ends, settled, fell };
}
type Attempt = Awaited<ReturnType<typeof attempt>>;

async function expectFailed({ hero, p, body }: Attempt) {
  const c = await hero.me();
  assert.deepEqual([c.realm, c.layer, c.cultivation, c.state.inventory['Ngưng Khí Đan']], ['Khai Hồn', 9, lost, 0]);
  assert.ok(c.state.woundUntil > Date.now());
  assert.deepEqual(c.state.soulRings, [trialRing()]);
  assert.deepEqual([p.map, p.x, p.y], body, 'not sent to the village');
}
async function expectUntouched({ hero }: Attempt) {
  const c = await hero.me();
  assert.deepEqual([c.realm, c.layer, c.cultivation, c.state.inventory['Ngưng Khí Đan']], ['Khai Hồn', 9, full, 1]);
  assert.ok(!c.state.woundUntil);
  assert.deepEqual(c.state.soulRings, [trialRing()]);
}

const idle = await attempt(), dodger = await attempt(), dropped = await attempt(), quitter = await attempt(), cutter = await attempt(), mover = await attempt();

// They share one room and run at the same time: one attempt takes 20 seconds.
test('a whole attempt with real lightning and the real clock', { concurrency: true }, async t => {
  await Promise.all([
    t.test('standing still ends in a failure that keeps the realm, the layer and the ring', async () => {
      await idle.settled();
      assert.equal((await waitFor(() => idle.ends[0], 'result')).success, false);
      await expectFailed(idle);
      const { trial, bolts, numbers, id } = idle, dmg = Math.round(trial.maxHp * TRIBULATION.boltDamagePct / 100);
      assert.ok(bolts.length > 0 && bolts.every(m => m.dmg === undefined), 'the bolt itself carries no number');
      assert.deepEqual(numbers, Array.from({ length: Math.ceil(trial.maxHp / dmg) }, () => ({ map: trial.map, targetId: id, dmg })), 'one number for each hit, the blow as it landed');
    }),
    t.test('walking out of every circle after 400 ms lasts the 20 seconds and breaks through', async () => {
      const { hero, room, p, warnings, ends } = dodger, started = Date.now();
      let seen = 0;
      const initial = await waitFor(() => room.state.players.get(room.sessionId)?.trialSeconds, 'owner sees trial countdown');
      assert.ok(initial > 0 && initial <= TRIBULATION.durationMs / 1000);
      while (isTribulation(p.map) && Date.now() - started < 30_000) {
        const strike = warnings[seen];
        if (!strike) { await sleep(20); continue; }
        seen++;
        await sleep(400);
        const way = p.x > 800 ? -1 : 1, until = Date.now() + strike.warningMs - 400;
        while (Date.now() < until && Math.abs(p.x - strike.tx) < strike.radius + 20) { room.send('move', { x: p.x + way * 40, y: p.y }); await sleep(50); }
      }
      await dodger.settled();
      await waitFor(() => room.state.players.get(room.sessionId)?.trialSeconds === 0, 'countdown cleared after the trial');
      assert.ok(Date.now() - started > 18_000);
      assert.equal((await waitFor(() => ends[0], 'result')).success, true);
      const c = await hero.me();
      assert.deepEqual([c.realm, c.layer, c.cultivation], ['Ngưng Hồn', 1, 0]);
      assert.deepEqual([c.state.soulRings, c.state.soulAbsorbed], [[], [trialRing()]]);
      assert.ok(dodger.bolts.length > 0);
      assert.deepEqual(dodger.numbers, [], 'a bolt that misses shows no number');
    }),
    t.test('a connection lost while still standing costs nothing and is no success', async () => {
      await waitFor(() => dropped.p.hp < dropped.p.maxHp, 'first hit', 10_000);
      dropped.room.reconnection.enabled = false;
      await dropped.room.leave(false);
      await dropped.settled();
      await expectUntouched(dropped);
    }),
    t.test('giving up after the fall is still a failure', async () => {
      await quitter.fell();
      quitter.room.send('tribulation', 'leave');
      await quitter.settled();
      await expectFailed(quitter);
    }),
    t.test('cutting the connection after the fall is still a failure', async () => {
      await cutter.fell();
      cutter.room.reconnection.enabled = false;
      await cutter.room.leave(false);
      await cutter.settled();
      await expectFailed(cutter);
    }),
    t.test('a login from another tab goes on with the same attempt, to its end', async () => {
      const { hero, world, room } = mover;
      await sleep(1000);
      room.reconnection.enabled = false;
      const again = await new Client(ws).joinById<any>(room.roomId, { token: hero.token });
      again.onMessage('*', () => {});
      const p = await waitFor(() => world.state.players.get(again.sessionId), 'taken over');
      assert.ok(isTribulation(p.map));
      const strikes: any[] = [], left: any[] = [];
      again.onMessage('vfx', m => strikes.push(m));
      again.onMessage('tribulation', m => left.push(m));
      await waitFor(() => !isTribulation(p.map), 'the end of the attempt', 20_000);
      await mover.settled();
      assert.ok(strikes.some(m => m.skill === 'telegraph'));
      const c = await hero.me();
      assert.deepEqual([c.realm, c.layer, c.cultivation], ['Khai Hồn', 9, lost]);
      await again.leave();
    }),
  ]);
  for (const { room } of [idle, dodger]) await room.leave();
});
