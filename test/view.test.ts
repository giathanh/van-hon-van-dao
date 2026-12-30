// The size of the canvas and what fixed things may assume about it: pure numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOSE_ZOOM, MAX_VIEW_W, VIEW_H, WORLD_ZOOM, fixedView, sharpness, viewWidth, worldZoom } from '../src/client/view.ts';

test('the canvas has one pixel per screen pixel, up to a cap that is lower for phones', () => {
  assert.equal(sharpness(1920, 1080, 1, false), 1.35);
  assert.deepEqual([viewWidth(1920, 1080) * 1.35, VIEW_H * 1.35].map(Math.round), [1920, 1080]);
  assert.equal(sharpness(1700, 956, 2, false), 2);
  assert.equal(sharpness(1024, 768, 3, true), 1.5);
  assert.ok(Math.abs(sharpness(812, 375, 3, true) - 375 * 3 / VIEW_H) < 0.001);
  assert.equal(sharpness(900, 600, 1, false), 1, 'a small window keeps the 800 lines of the view');
  assert.ok(Math.abs(sharpness(900, 1200, 2, false) - 900 * 2 / 1280) < 0.001, 'a tall window is limited by its width');
});

test('no window shows more than the narrowest map', () => {
  for (const [w, h] of [[812, 375], [3440, 1080], [1920, 1080], [600, 900]]) assert.ok(viewWidth(w, h) / WORLD_ZOOM <= 1600 + 0.5, `${w}x${h}`);
  assert.equal(viewWidth(3440, 1080), Math.round(MAX_VIEW_W));
});

test('fixedView is the part of an unscrolled layer that lands on the screen', () => {
  const cam = { width: 1920, height: 1080, zoom: 1.35 * WORLD_ZOOM }, view = fixedView(cam);
  const onScreen = (v: number, size: number) => size / 2 + (v - size / 2) * cam.zoom; // how the camera draws it
  assert.ok(Math.abs(onScreen(view.x, cam.width)) < 1e-9 && Math.abs(onScreen(view.y, cam.height)) < 1e-9);
  assert.ok(Math.abs(onScreen(view.x + view.width, cam.width) - 1920) < 1e-9 && Math.abs(onScreen(view.y + view.height, cam.height) - 1080) < 1e-9);
});

test('only the V4 drafts are seen from close by', () => {
  for (const search of ['', '?art=v3', '?art=v45', '?v4']) assert.equal(worldZoom(search), WORLD_ZOOM, search);
  assert.equal(worldZoom('?x=1&art=v4'), CLOSE_ZOOM);
  assert.equal(Math.round(82 * CLOSE_ZOOM / VIEW_H * 100), 24, 'a figure is 82 px tall');
});
