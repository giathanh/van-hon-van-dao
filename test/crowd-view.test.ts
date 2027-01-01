import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { castInView, clearPeople, crowdStep, otherLook, otherPlan, shownStep, touchPoint } from '../src/client/crowd-view.ts';
import { planFor } from '../src/client/skill-tiers.ts';

test('the crowd budget has hysteresis and never lets another cast occupy the whole screen', () => {
  assert.deepEqual([4, 5, 13, 25].map(n => crowdStep(n, 0)), [0, 1, 2, 3]);
  assert.deepEqual([3, 2].map(n => crowdStep(n, 1)), [1, 0]);
  const own = planFor('r', 4);
  for (const step of [0, 1, 2, 3] as const) {
    const auto = otherLook('auto', step, false);
    assert.ok(otherLook('full', step, false).size > auto.size);
    assert.equal(shownStep('auto', step, true), Math.min(3, step + 1));
    assert.equal(shownStep('full', step, true), shownStep('full', step, false));
    assert.ok(shownStep('lean', step, false) >= 2);
    const p = otherPlan(own, auto);
    assert.deepEqual([p.domain, p.rocks, p.bolts, p.trail], [0, 0, 0, false]);
    if (step === 3) assert.deepEqual([p.ring, p.phantoms, p.spirit, p.sigil], [0, 0, 0, false]);
  }
  assert.ok(own.domain > 0);
});

test('thirty clear figures plus party, with 70 pixels of slack', () => {
  const people = Array.from({ length: 32 }, (_, i) => ({ id: String(i), party: i === 31, distance: i * 100 }));
  const before = clearPeople(people, new Set());
  assert.equal(before.size, 31);
  assert.ok(before.has('31') && !before.has('30'));
  people[30].distance = 2900 - 69;
  assert.deepEqual(clearPeople(people, before), before);
  people[30].distance -= 2;
  assert.ok(!clearPeople(people, before).has('29'));
});

test('either end of the cast may be near the camera and contact stops short of the centre', () => {
  const view = { x: 0, y: 0, width: 100, height: 100 };
  for (const [x, tx, visible] of [[0, 500, 1], [500, 0, 1], [500, 500, 0]]) {
    assert.equal(castInView(view, { x, y: 0, tx, ty: 0 }), !!visible);
  }
  for (const [tx, x] of [[0, 0], [12, 6], [100, 66]]) assert.deepEqual(touchPoint({ x: 0, y: 0, tx, ty: 0 }), { x, y: 0 });
});

registerHooks({ resolve: (s, ctx, next) => next(s === './offscreen' ? './offscreen.ts' : s, ctx) });
const { CrowdLayers } = await import('../src/client/crowd-layers.ts');
test('every other player layer stays below the warning even when created during it', () => {
  class Layer {
    depth = 0; scene = true;
    add() {}
    setDepth(d: number) { this.depth = d; return this; }
    setAlpha() { return this; }
  }
  const layers: Layer[] = [];
  const crowd = new CrowdLayers({ add: { layer() { const l = new Layer(); layers.push(l); return l; } } } as any);
  crowd.put({} as any, 'air');
  assert.equal(layers[0].depth, 12.9);
  crowd.update(1, true, 1);
  assert.equal(layers[0].depth, 2.35);
  layers[0].scene = false;
  crowd.put({} as any, 'air');
  assert.equal(layers[1].depth, 2.35);
  crowd.update(1, false, 1);
  assert.equal(layers[1].depth, 12.9);
  const fx = readFileSync('src/client/skill-fx.ts', 'utf8');
  const edge = Number(fx.match(/WARN_EDGE_DEPTH = (\d+)/)?.[1]);
  assert.ok(edge > 16 && edge < 20);
});
