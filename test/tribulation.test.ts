// The tribulation scene (issue #248): timing limits and what the HUD may show before the result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdOf, maskPlayer, tribulationPlan, type Held } from '../src/client/tribulation.ts';

const every = [true, false].flatMap(success => [true, false].flatMap(lean => [true, false].map(calm => ({ lean, calm, plan: tribulationPlan(success, lean, calm) }))));

test('the whole scene takes at most 3 seconds and tells the result after the last strike', () => {
  for (const { plan } of every) {
    assert.ok(plan.totalMs <= 3000);
    assert.ok(plan.revealAt < plan.totalMs);
    for (const at of plan.strikes) assert.ok(plan.revealAt >= at + 250, 'the last bolt has faded');
  }
});

test('the screen never lights up more than 3 times within a second', () => {
  for (const { plan } of every) {
    // The burst of the result counts as a flash too.
    const flashes = plan.flash ? [...plan.strikes, ...(plan.success ? [plan.revealAt] : [])] : [];
    for (const from of flashes) assert.ok(flashes.filter(t => t >= from && t < from + 1000).length <= 3, String(flashes));
  }
});

test('lean effects draw fewer bolts and particles; reduced motion has no bolts, flash, shake or particles', () => {
  const full = tribulationPlan(true, false, false), lean = tribulationPlan(true, true, false), calm = tribulationPlan(true, false, true);
  assert.ok(lean.strikes.length < full.strikes.length && lean.motes < full.motes);
  assert.deepEqual([calm.strikes, calm.flash, calm.shake, calm.motes], [[], false, false, 0]);
});

const before: Held = { realm: 'Ngưng Khí', layer: 15, cultivation: 500, maxHp: 100, maxMp: 50, hp: 60, mp: 20 };

test('the HUD keeps the old realm until the reveal', () => {
  const me = { ...before, realm: 'Trúc Cơ', layer: 1, cultivation: 0, maxHp: 200, maxMp: 90, hp: 200, mp: 90, name: 'A' };
  const shown = maskPlayer(me, holdOf(before));
  assert.deepEqual([shown.realm, shown.layer, shown.cultivation, shown.maxHp, shown.maxMp], ['Ngưng Khí', 15, 500, 100, 50]);
  assert.deepEqual([shown.hp, shown.mp], [60, 20], 'the refill of a new realm would give the result away');
  assert.equal(shown.name, 'A');
  me.hp = 30;
  assert.equal(shown.hp, 30, 'damage still shows');
  assert.equal(maskPlayer(me, undefined), me);
});

test('health stays live when the realm does not change', () => {
  const me = { ...before, cultivation: 350 };
  const shown = maskPlayer(me, holdOf(before));
  me.hp = 90;
  assert.deepEqual([shown.hp, shown.cultivation], [90, 500]);
});
