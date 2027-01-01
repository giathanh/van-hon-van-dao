import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { MOUNT_ART, MOUNT_MOTION } from '../src/client/looks.ts';
import { mountFrames, V4Preview } from '../src/client/v4-preview.ts';

for (const art of Object.values(MOUNT_ART)) {
  const flying = MOUNT_MOTION[art].hover > 0;
  const base = 'map/' + art, clip = base + (art === 'mount-fox' ? '-run-' : '-fly-');
  test(art + ' selects only contiguous clips of two to four frames', () => {
    for (const indices of [[], [0], [1, 2], [0, 2], [0, 1, 3], [0, 1], [0, 1, 2], [0, 1, 2, 3]]) {
      const files = indices.map(i => clip + i);
      const listed = new Set(files.map(f => f + '.webp'));
      const expected = indices.length >= 2 && indices.every((n, i) => n === i) ? files : [];
      assert.deepEqual(mountFrames(art, flying, f => listed.has(f)), expected);
    }
  });

  test(art + ' waits for both frames, loops and restores the still image for reduced motion', async t => {
    const manifest = [base, clip + '0', clip + '1'].map(f => f + '.webp');
    t.mock.method(globalThis, 'fetch', async () => Response.json(manifest));
    class Picture {
      width = 64; height = 64;
      async decode() {}
    }
    Object.assign(globalThis, { Image: Picture });
    t.after(() => { Reflect.deleteProperty(globalThis, 'Image'); });
    const scene = { textures: { exists: () => true } };
    const data = new Map<string, unknown>([['art', art]]);
    const img = {
      type: 'Image', width: 64, height: 64, texture: { key: '' }, data,
      setTexture(key: string) { this.texture.key = key; },
      setData(key: string, value: unknown) { data.set(key, value); },
      setFlipX() {},
    };
    const preview = new V4Preview();
    await preview.whenListed();
    preview.sweep(scene as never, [img as never]);
    await setImmediate();
    preview.sweep(scene as never, [img as never]);
    const ride = (phase?: number) => {
      preview.ride(scene as never, img as never, art, flying, phase);
      return img.texture.key;
    };
    assert.equal(ride(0), 'v4/' + base);
    await setImmediate();
    assert.equal(ride(0), 'v4/' + clip + '0');
    assert.equal(ride(Math.PI), 'v4/' + clip + '1');
    assert.equal(ride(2 * Math.PI), 'v4/' + clip + '0');
    assert.equal(ride(), 'v4/' + base);
  });
}
