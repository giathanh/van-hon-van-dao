import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UseLog } from '../src/client/frame-cache.ts';
import { TextureStore, type AtlasProvider, type ImageLike, type TextureBackend } from '../src/client/texture-store.ts';

test('idle entries go only once the cache is crowded', () => {
  const log = new UseLog(2, 10, 100);
  log.touch('a', 0); log.touch('b', 0);
  assert.deepEqual(log.trim(500), []); // not crowded: keep them
  log.touch('c', 0);
  assert.deepEqual(log.trim(500).sort(), ['a', 'b', 'c']);
});

test('a hard limit drops the least recently used first, even when nothing is old', () => {
  const log = new UseLog(100, 3, 1e9);
  for (const [i, k] of ['a', 'b', 'c', 'd', 'e'].entries()) log.touch(k, i);
  log.touch('a', 5); // a is fresh again, so b and c are the oldest
  assert.deepEqual(log.trim(6), ['b', 'c']);
  assert.deepEqual([...log.keys()], ['d', 'e', 'a']);
  assert.equal(log.size, 3);
});

test('frames shown at the trim time are never dropped, even above the hard limit', () => {
  const log = new UseLog(1, 1, 10);
  for (const k of ['a', 'b', 'c', 'd']) log.touch(k, 50);
  assert.deepEqual(log.trim(50), []);
  assert.equal(log.size, 4);
  log.touch('a', 60);
  assert.deepEqual(log.trim(60).sort(), ['b', 'c', 'd']); // only the one in use stays
});

test('what the previous update showed stays when the trim runs before the next one is shown', () => {
  const log = new UseLog(1, 1, 10);
  log.touch('old', 0); log.touch('a', 100); log.touch('b', 100);
  assert.deepEqual(log.trim(5000, 100), ['old']); // a long pause: a and b are idle by the clock, but on screen
  assert.deepEqual([...log.keys()], ['a', 'b']);
});

test('delete forgets a key', () => {
  const log = new UseLog(1, 2, 10);
  log.touch('a', 0); assert.equal(log.delete('a'), true); assert.equal(log.has('a'), false);
});

test('a walking figure with the same frame is not re-placed', () => {
  const textures = new Set<string>(['char-down-0']);
  const atlases: AtlasProvider = {
    has: () => false, groupOf: () => undefined, wanted: () => true, isMap: () => false,
    sharedOf: () => undefined, pages: () => [], frames: () => [], cut: () => {}, dropGroup: () => {},
  };
  const backend: TextureBackend = {
    exists: k => textures.has(k), remove: k => { textures.delete(k); }, isLoading: () => false,
    startLoad: () => {}, loadImage: () => {}, sew: async () => {}, isShown: () => false, urlOf: k => k,
  };
  const store = new TextureStore(atlases, backend);
  store.onFileLoaded('char-down-0');
  let setTextureCalls = 0;
  const data = new Map<string, unknown>();
  const img: ImageLike = {
    active: true, texture: { key: '__clear' }, originY: 0.5, scaleX: 1, height: 246,
    setTexture(k) { setTextureCalls++; (this.texture as { key: string }).key = k; return this; },
    setOrigin(_x, y = 0.5) { (this as { originY: number }).originY = y; return this; },
    setScale(x) { (this as { scaleX: number }).scaleX = x; return this; },
    getData: k => data.get(k),
    setData: (k, v) => { data.set(k, v); return img; },
  };
  store.apply(img, 'char-down-0', 0.34);
  store.apply(img, 'char-down-0', 0.34);
  store.apply(img, 'char-down-0', 0.34);
  assert.equal(setTextureCalls, 1);
});
