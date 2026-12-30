import test from 'node:test';
import assert from 'node:assert/strict';
import { DIM_MAX, DIM_MS, UltBeat, dimFor, dims, swell, type Blow } from '../src/client/ult-beat.ts';

const OWN: Blow = { own: true, tier: 4, lean: false, calm: false, warned: false };
/** A scene that keeps what is drawn on it. */
function stage() {
  const drawn: any[] = [];
  const shape = () => { const o: any = { alpha: 1, depth: 0 }; for (const k of ['alpha', 'depth', 'scrollFactor']) o[`set${k[0].toUpperCase()}${k.slice(1)}`] = (v: number) => { o[k] = v; return o; }; o.destroy = () => drawn.splice(drawn.indexOf(o), 1); drawn.push(o); return o; };
  return { drawn, scene: { scale: { width: 1280, height: 800 }, add: { rectangle: shape } } as any };
}

test('only the own ultimate dims the scene, and not with less motion, reduced effects or a boss warning', () => {
  assert.equal(dims(OWN), true);
  for (const change of [{ own: false }, { lean: true }, { calm: true }, { warned: true }]) assert.equal(dims({ ...OWN, ...change }), false, JSON.stringify(change));
});

test('the dark stays within 30% and is lighter at night and in a storm', () => {
  assert.ok(DIM_MAX <= 0.3 && DIM_MS <= 300);
  const day = dimFor([1, 1, 0.93]), night = dimFor([0.41, 0.46, 0.75]), storm = dimFor([0.25, 0.31, 0.61]);
  assert.ok(day <= DIM_MAX && night < day * 0.6 && storm < night);
  assert.equal(dimFor([2, 2, 2]), DIM_MAX);
});

test('a beat rises, falls and is over at its last millisecond', () => {
  assert.deepEqual([swell(-5, 300), swell(0, 300), swell(300, 300), swell(1e9, 300)], [0, 0, 0, 0]);
  const curve = Array.from({ length: 301 }, (_, t) => swell(t, 300)), top = curve.indexOf(Math.max(...curve));
  assert.ok(Math.max(...curve) <= 1 && curve[top] > 0.99);
  curve.forEach((v, t) => { if (t) assert.ok(t <= top ? v >= curve[t - 1] : v <= curve[t - 1]); });
});

test('casts in a row do not add up, and nothing is left afterwards', () => {
  const { scene, drawn } = stage(), beat = new UltBeat(scene);
  for (let t = 0; t < 1000; t += 10) {
    if (t < 600) beat.start(t, 0.28, 15);
    beat.update(t);
    assert.ok(drawn.length <= 1 && (drawn[0]?.alpha ?? 0) <= 0.28);
  }
  assert.equal(drawn.length, 0);
  beat.start(2000, 0.28, 15); beat.update(2070); assert.ok(drawn[0].alpha > 0.27);
  beat.stop(); assert.equal(drawn.length, 0);
});

test('the dark lies under names and warnings, and under a blast that stands on the ground', () => {
  const { scene, drawn } = stage(), beat = new UltBeat(scene);
  beat.start(0, 0.28, 15); assert.ok(drawn[0].depth > 8 && drawn[0].depth < 8.2); beat.stop();
  beat.start(0, 0.28, 5.2); assert.ok(drawn[0].depth < 5.2); beat.stop();
});
