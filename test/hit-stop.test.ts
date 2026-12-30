import test from 'node:test';
import assert from 'node:assert/strict';
import { PUSH_MS, PUSH_PX, STOP_MS, hitBy, poseTime, pushOf, stops, type Hit } from '../src/client/hit-stop.ts';
import type { Blow } from '../src/client/ult-beat.ts';

const OWN: Blow = { own: true, tier: 0, lean: false, calm: false, warned: false };
const far = (p: { x: number; y: number }) => Math.hypot(p.x, p.y);

test('only the own ultimate stops the figures, and not with less motion or reduced effects', () => {
  assert.equal(stops(OWN), true); assert.equal(stops({ ...OWN, warned: true }), true);
  for (const change of [{ own: false }, { lean: true }, { calm: true }]) assert.equal(stops({ ...OWN, ...change }), false, JSON.stringify(change));
});

test('a monster is thrown away from the attacker, at most 12 px, and is back in 0.2 s', () => {
  const hit = hitBy(undefined, 1000, { x: 100, y: 100 }, { x: 160, y: 180 }, true);
  assert.ok(PUSH_PX <= 12 && PUSH_MS <= 200);
  const path = Array.from({ length: 400 }, (_, t) => pushOf(hit, 1000 + t));
  assert.ok(Math.max(...path.map(far)) <= 12 && Math.max(...path.map(far)) > 11);
  assert.ok(path.every((p) => p.x >= 0 && p.y >= 0));
  assert.ok(path.slice(0, STOP_MS).every((p) => far(p) === 0), 'holds still first');
  assert.ok(path.slice(PUSH_MS).every((p) => p.x === 0 && p.y === 0), 'exactly back');
  assert.deepEqual(pushOf(undefined, 5), { x: 0, y: 0 });
});

test('a boss is not pushed, and neither is a target on top of the attacker', () => {
  for (const hit of [hitBy(undefined, 0, { x: 0, y: 0 }, { x: 50, y: 0 }, false), hitBy(undefined, 0, { x: 9, y: 9 }, { x: 9, y: 9 }, true)])
    for (let t = 0; t < 300; t++) assert.equal(far(pushOf(hit, t)), 0);
});

test('blows in a row do not add up', () => {
  let hit: Hit | undefined;
  for (let t = 0; t < 2000; t += 10) { hit = hitBy(hit, t, { x: 0, y: 0 }, { x: 40, y: 30 }, true); assert.ok(far(pushOf(hit, t)) <= 12); }
  const first = hitBy(undefined, 0, { x: 0, y: 0 }, { x: 40, y: 0 }, true);
  assert.equal(hitBy(first, PUSH_MS - 1, { x: 0, y: 0 }, { x: -40, y: 0 }, true), first);
  assert.notEqual(hitBy(first, PUSH_MS, { x: 0, y: 0 }, { x: -40, y: 0 }, true), first);
});

test('a pose holds for 50 to 80 ms and then goes on where it was', () => {
  assert.ok(STOP_MS >= 50 && STOP_MS <= 80);
  const hit: Hit = { at: 1000, x: 0, y: 0 };
  for (const start of [900, 1000, 1010]) { // before the hit, with it, and a frame later
    const act = { pose: 'hurt' as const, start }, at = (now: number) => poseTime(now, hit, act) - start, from = Math.max(start, hit.at);
    assert.equal(at(hit.at + STOP_MS), from - start);
    assert.equal(at(hit.at + STOP_MS + 40), from - start + 40);
  }
  assert.equal(poseTime(5000, hit, { pose: 'attack', start: 4000 }), 5000, 'a later pose is not touched');
  assert.equal(poseTime(5000, hit), 5000 - STOP_MS); // breathing goes on without a jump
});

test('the wind-up of a boss keeps real time', () => {
  for (let t = 1000; t < 1300; t += 10) assert.equal(poseTime(t, { at: 1000, x: 0, y: 0 }, { pose: 'charge', start: 800 }), t);
});
