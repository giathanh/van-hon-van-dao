// The size of the canvas and what fixed things may assume about it: pure numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_VIEW_W, MIN_VIEW_W, VIEW_H, ZOOM_LEVELS, fixedView, sharpness, viewWidth, zoomLevel } from '../src/client/view.ts';

test('the canvas has one pixel per screen pixel, up to a cap that is lower for phones', () => {
  assert.equal(sharpness(1920, 1080, 1, false), 1.35);
  assert.deepEqual([viewWidth(1920, 1080) * 1.35, VIEW_H * 1.35].map(Math.round), [1920, 1080]);
  assert.equal(sharpness(1700, 956, 2, false), 2);
  assert.equal(sharpness(1024, 768, 3, true), 1.5);
  assert.ok(Math.abs(sharpness(812, 375, 3, true) - 375 * 3 / VIEW_H) < 0.001);
  assert.equal(sharpness(900, 600, 1, false), 1, 'a small window keeps the 800 lines of the view');
  assert.equal(sharpness(900, 1200, 2, false), 2, 'a large portrait window reaches the desktop cap');
  assert.equal(sharpness(450, 900, 2, false), 450 * 2 / MIN_VIEW_W, 'a narrower window is limited by its width');
});

test('tablets and small windows are filled from top to bottom in both orientations', () => {
  for (const [w, h] of [[1024, 768], [1180, 820], [1133, 744], [768, 1024], [640, 800]])
    assert.ok(Math.abs(viewWidth(w, h) / VIEW_H - w / h) < 0.001, `${w}x${h}`);
});

test('no window shows more than the map, at any zoom level', () => {
  for (const { zoom } of ZOOM_LEVELS) for (const [w, h] of [[812, 375], [3440, 1080], [1920, 1080], [600, 900]]) {
    assert.ok(viewWidth(w, h, zoom) / zoom <= 1600 + 0.5, `${w}x${h} @${zoom}`);
    assert.ok(VIEW_H / zoom <= 1100, `height @${zoom}`);
  }
  assert.equal(viewWidth(3440, 1080, 1.2), MAX_VIEW_W);
  assert.equal(viewWidth(1920, 1080, 0.85, 4400), 1422, 'the wide village is not cut');
});

test('fixedView is the part of an unscrolled layer that lands on the screen', () => {
  const cam = { width: 1920, height: 1080, zoom: 1.35 * 1.2 }, view = fixedView(cam);
  const onScreen = (v: number, size: number) => size / 2 + (v - size / 2) * cam.zoom; // how the camera draws it
  assert.ok(Math.abs(onScreen(view.x, cam.width)) < 1e-9 && Math.abs(onScreen(view.y, cam.height)) < 1e-9);
  assert.ok(Math.abs(onScreen(view.x + view.width, cam.width) - 1920) < 1e-9 && Math.abs(onScreen(view.y + view.height, cam.height) - 1080) < 1e-9);
});

test('the player picks one of three zoom levels, and a bad saved value falls back to the middle one', () => {
  assert.deepEqual(ZOOM_LEVELS.map(l => Math.round(82 * l.zoom / VIEW_H * 100)), [9, 10, 12], 'a figure is 82 px tall');
  assert.equal(zoomLevel('Gần'), 2);
  assert.equal(zoomLevel(null), 1);
  assert.equal(zoomLevel('constructor'), 1);
});
