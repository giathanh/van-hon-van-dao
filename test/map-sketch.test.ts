import test from 'node:test';
import assert from 'node:assert/strict';
import { mapPoint, mapTransform, sketch } from '../src/client/map-sketch.ts';
import { mapSize } from '../src/server/map-size.ts';

test('the large map fits both axes and centres the town on screens with a different aspect ratio', () => {
  const town = mapSize('village');
  const { k, ox, oy } = mapTransform(880, 540, town);
  assert.deepEqual(mapPoint(880, 540, town, 440, 270), { x: 2200, y: 1250 });
  assert.equal(mapPoint(880, 540, town, 440, 19), undefined);
  assert.deepEqual(mapPoint(1000, 550, mapSize('sect'), 150, 400), { x: 100, y: 800 });
  assert.equal(mapPoint(1000, 550, mapSize('sect'), 950, 400), undefined);
  assert.equal(ox, 0);
  assert.equal(oy, 20);
  assert.equal(ox + town.width * k, 880);
  assert.equal(oy + town.height * k, 520);
  assert.deepEqual(mapTransform(800, 550, mapSize('sect')), { k: 0.5, ox: 0, oy: 0 });
});

test('the minimap stays on the player in the eastern forest', () => {
  const player = { x: 3920, y: 980 };
  const { k, ox, oy } = mapTransform(172, 172, mapSize('village'), player);
  assert.equal(ox + player.x * k, 86);
  assert.equal(oy + player.y * k, 86);
});

test('one small overview is stretched over the whole map', () => {
  const calls: unknown[][] = [];
  const pen = new Proxy<Record<string | symbol, unknown>>({
    drawImage: (...args: unknown[]) => calls.push(args),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (target, key) => target[key] ?? (() => {}) });
  const global = globalThis as { document?: unknown };
  global.document = { createElement: () => ({ getContext: () => pen }) };
  try {
    const overview = { width: 880, height: 500 } as HTMLImageElement;
    sketch(1200, 682, mapSize('village'), '#333333', [], [overview]);
    assert.deepEqual(calls, [[overview, 0, 0, 4400, 2500]]);
  } finally { delete global.document; }
});

test('the eastern ground stays in its half even when the west is still loading', () => {
  const calls: unknown[][] = [];
  const pen = new Proxy<Record<string | symbol, unknown>>({
    drawImage: (...args: unknown[]) => calls.push(args),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (target, key) => target[key] ?? (() => {}) });
  const global = globalThis as { document?: unknown };
  global.document = { createElement: () => ({ getContext: () => pen }) };
  try {
    const east = {} as HTMLImageElement;
    sketch(880, 500, mapSize('village'), '#333333', [], [undefined, east]);
    assert.deepEqual(calls, [[east, 2200, 0, 2200, 2500]]);
  } finally { delete global.document; }
});
