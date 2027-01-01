import test from 'node:test';
import assert from 'node:assert/strict';
import { cull, IDLE_TWEEN } from '../src/client/offscreen.ts';
import type { Decor } from '../src/client/offscreen.ts';

const camera = { id: 1, worldView: { x: 0, y: 0, width: 800, height: 400 } };

function thing(x: number, y: number, more: Partial<Decor> = {}) {
  let paused = false;
  const tween = { isPaused: () => paused, pause: () => { paused = true; }, resume: () => { paused = false; } };
  const o: Decor = { type: 'Image', x, y, displayWidth: 100, displayHeight: 100, cameraFilter: 0, getData: (k) => (k === IDLE_TWEEN ? tween : undefined), ...more };
  return { o, tween };
}

test('what the camera cannot see is not drawn and stops moving, then comes back', () => {
  const near = thing(850, 200), far = thing(1600, 200), below = thing(400, 900);
  cull([near.o, far.o, below.o], camera, false);
  assert.deepEqual([near.o.cameraFilter, far.o.cameraFilter, below.o.cameraFilter], [0, 1, 1]);
  assert.deepEqual([near.tween.isPaused(), far.tween.isPaused(), below.tween.isPaused()], [false, true, true]);
  cull([far.o], { id: 1, worldView: { x: 1200, y: 0, width: 800, height: 400 } }, false);
  assert.equal(far.o.cameraFilter, 0);
  assert.equal(far.tween.isPaused(), false);
});

test('reduced motion keeps tweens still on screen, and other cameras keep their filter', () => {
  const near = thing(400, 200, { cameraFilter: 2 });
  cull([near.o], camera, true);
  assert.equal(near.tween.isPaused(), true);
  assert.equal(near.o.cameraFilter, 2);
});

test('a huge ground, a parallax layer, a name tag and a text are never hidden by mistake', () => {
  const ground = thing(0, 0, { displayWidth: 3200, displayHeight: 2200 });
  const layer = thing(5000, 5000, { scrollFactorX: 0.5 });
  const tag = thing(5000, 5000, { type: 'Container' }), text = thing(5000, 5000, { type: 'Text' });
  cull([ground.o, layer.o, tag.o, text.o], { id: 1, worldView: { x: 2000, y: 1500, width: 800, height: 400 } }, false);
  assert.deepEqual([ground.o, layer.o, tag.o, text.o].map((o) => o.cameraFilter), [0, 0, 0, 0]);
});
