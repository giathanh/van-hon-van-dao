import test from 'node:test';
import assert from 'node:assert/strict';
import { mapTransform, sketch } from '../src/client/map-sketch.ts';
import { mapSize } from '../src/server/map-size.ts';

test('the large map fits both axes and centres the town on screens with a different aspect ratio', () => {
  const town = mapSize('village');
  const { k, ox, oy } = mapTransform(880, 540, town);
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
