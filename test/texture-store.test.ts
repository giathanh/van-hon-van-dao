import assert from 'node:assert/strict';
import test from 'node:test';
import { figureOriginY } from '../src/client/fx.ts';
import { TextureStore, type AtlasProvider, type ImageLike, type TextureBackend } from '../src/client/texture-store.ts';
import { dressedKey, readDressed } from '../src/client/wardrobe.ts';

function createHarness(opts: {
  atlases?: Record<string, { isMap: boolean; pages: string[]; frames: string[] }>;
  procedural?: string[];
  villageGround?: string[];
  noFile?: string[];
} = {}) {
  const atlasMap = opts.atlases ?? {
    chung: { isMap: false, pages: ['atlas/chung-0'], frames: ['hero', 'fx-hit'] },
    village: { isMap: true, pages: ['atlas/village-0'], frames: ['village/building3-1'] },
    sect: { isMap: true, pages: ['atlas/sect-0'], frames: ['building2-5'] },
  };
  const textures = new Set<string>(opts.procedural ?? []);
  const shown = new Set<string>();
  const queued: { texKey: string; url: string }[] = [];
  const sewWaiters = new Map<string, { resolve: () => void; reject: (err: Error) => void }>();
  let loading = false;
  let started = 0;

  const atlases: AtlasProvider = {
    has: g => Object.hasOwn(atlasMap, g),
    isMap: g => !!atlasMap[g]?.isMap,
    sharedOf: key => {
      for (const [g, info] of Object.entries(atlasMap)) {
        if (!info.isMap && info.frames.includes(key)) return g;
      }
      return undefined;
    },
    groupOf: (key, currentMap) => {
      for (const [g, info] of Object.entries(atlasMap)) {
        if (!info.isMap && info.frames.includes(key)) return g;
      }
      return atlasMap[currentMap]?.frames.includes(key) ? currentMap : undefined;
    },
    wanted: (g, currentMap) => !atlasMap[g]?.isMap || g === currentMap,
    pages: g => (atlasMap[g]?.pages ?? []).map(p => [p, `url:${p}`]),
    frames: g => atlasMap[g]?.frames ?? [],
    cut: (_g, made) => { for (const [, texKey] of made) textures.add(texKey); },
    dropGroup: (g, texKeys) => {
      for (const k of texKeys) textures.delete(k);
      for (const p of atlasMap[g]?.pages ?? []) textures.delete(p);
    },
  };

  const backend: TextureBackend = {
    exists: k => textures.has(k),
    remove: k => { textures.delete(k); },
    isLoading: () => loading,
    startLoad: () => { loading = true; started++; },
    loadImage: (texKey, url) => { queued.push({ texKey, url }); },
    sew: key => new Promise<void>((resolve, reject) => { sewWaiters.set(key, { resolve, reject }); }),
    isShown: texKey => shown.has(texKey),
    urlOf: key => `assets/${key}.png`,
    hasFile: key => !opts.noFile?.includes(key),
  };

  const store = new TextureStore(atlases, backend, {
    proceduralOnly: ['aura'],
    failed: ['nen/cave'],
    villageGround: opts.villageGround ?? ['village/ground', 'village/ground-east'],
    originY: figureOriginY,
    dressedOf: readDressed,
  });

  const finish = (texKey: string, ok = true) => {
    loading = false;
    if (ok) {
      textures.add(texKey);
      store.onFileLoaded(texKey);
    } else {
      store.onFileError(texKey);
    }
    store.flush();
  };

  const makeImage = (height = 246): ImageLike & { swaps: number } => {
    const data = new Map<string, unknown>();
    const img: ImageLike & { swaps: number } = {
      active: true,
      texture: { key: '__clear' },
      originY: 0.5,
      scaleX: 1,
      height,
      swaps: 0,
      setTexture(k) { this.swaps++; (this.texture as { key: string }).key = k; return this; },
      setOrigin(_x, y = 0.5) { (this as { originY: number }).originY = y; return this; },
      setScale(x) { (this as { scaleX: number }).scaleX = x; return this; },
      getData: k => data.get(k),
      setData: (k, v) => { data.set(k, v); return img; },
    };
    return img;
  };

  return { store, textures, shown, queued, sewWaiters, finish, makeImage, getStarted: () => started };
}

test('two callers asking for the same key share one load and both get notified', () => {
  const { store, queued, finish } = createHarness();
  const gotA: string[] = [], gotB: string[] = [];

  store.ensure('mob-wolf', k => gotA.push(k));
  store.ensure('mob-wolf', k => gotB.push(k));

  assert.equal(queued.length, 1);
  assert.equal(queued[0].texKey, 'mob-wolf');

  finish('mob-wolf', true);

  assert.deepEqual(gotA, ['mob-wolf']);
  assert.deepEqual(gotB, ['mob-wolf']);
  assert.equal(store.get('mob-wolf'), 'mob-wolf');
});

test('late arrival after leaving a map is discarded and not resolved', () => {
  const { store, textures, queued, finish } = createHarness();
  store.switchMap('village');

  const groundGot: string[] = [];
  const atlasGot: string[] = [];
  store.ensure('village/ground', k => groundGot.push(k));
  store.ensure('village/building3-1', k => atlasGot.push(k));

  assert.deepEqual(queued.map(q => q.texKey).sort(), ['atlas/village-0', 'village/ground']);

  // Player leaves village for sect before either finishes
  store.switchMap('sect');

  finish('village/ground', true);
  finish('atlas/village-0', true);

  assert.equal(groundGot.length, 0);
  assert.equal(atlasGot.length, 0);
  assert.equal(store.has('village/ground'), false);
  assert.equal(store.has('village/building3-1'), false);
  assert.equal(textures.has('village/ground'), false);
  assert.equal(textures.has('atlas/village-0'), false);
});

test('load failure marks the key failed, notifies waiters, and broken atlas falls back to single files', () => {
  const { store, queued, finish } = createHarness();
  store.switchMap('sect');

  const got: string[] = [];
  store.ensure('building2-5', k => got.push(k));
  assert.equal(queued[0].texKey, 'atlas/sect-0');

  // Atlas fails -> should fall back to single file for building2-5
  finish('atlas/sect-0', false);
  assert.equal(store.isAtlasBroken('sect'), true);
  assert.equal(queued[1].texKey, 'building2-5');

  // Single file also fails -> marked failed and waiter notified
  finish('building2-5', false);
  assert.equal(store.hasFailed('building2-5'), true);
  assert.deepEqual(got, ['building2-5']);
});

test('a sprite without a file of its own waits for the atlas of its map, and is never asked for as a file', () => {
  const { store, queued, finish } = createHarness({ noFile: ['building2-5'] });
  const got: string[] = [];
  store.ensure('building2-5', k => got.push(k)); // asked for one map too early
  assert.equal(queued.length, 0);
  assert.equal(store.hasFailed('building2-5'), false);
  store.switchMap('sect'); store.flush();
  finish('atlas/sect-0');
  assert.deepEqual(got, ['building2-5']);
  assert.deepEqual(queued.map(q => q.texKey), ['atlas/sect-0']);
});

test('a sprite without a file of its own fails when its atlas is broken', () => {
  const { store, queued, finish } = createHarness({ noFile: ['hero'] });
  const got: string[] = [];
  store.ensure('hero', k => got.push(k));
  finish('atlas/chung-0', false);
  assert.deepEqual(got, ['hero']);
  assert.equal(store.hasFailed('hero'), true);
  assert.deepEqual(queued.map(q => q.texKey), ['atlas/chung-0']);
});

test('a texture currently shown on screen is not released until it is no longer shown', () => {
  const { store, textures, shown } = createHarness();
  textures.add('village/ground');
  store.onFileLoaded('village/ground');

  shown.add('village/ground');
  assert.equal(store.release('village/ground'), false);
  assert.equal(store.has('village/ground'), true);
  assert.equal(textures.has('village/ground'), true);

  shown.delete('village/ground');
  assert.equal(store.release('village/ground'), true);
  assert.equal(store.has('village/ground'), false);
  assert.equal(textures.has('village/ground'), false);
});

test('unsew keeps dressed frames while shown on screen and drops them once off screen', async () => {
  const { store, textures, shown, sewWaiters } = createHarness();
  const key = dressedKey('c1', 'char-down-0');

  let ready = '';
  store.ensure(key, k => { ready = k; });
  textures.add(key);
  sewWaiters.get(key)!.resolve();
  await Promise.resolve();
  assert.equal(ready, key);

  shown.add(key);
  assert.equal(store.unsew('c1', false), false);
  assert.equal(store.has(key), true);

  shown.delete(key);
  assert.equal(store.unsew('c1', false), true);
  assert.equal(store.has(key), false);
  assert.equal(textures.has(key), false);
});

test('apply() sets texture, figureOriginY and scale on ready, fallback, and lazy paths, and ignores stale wantKey', () => {
  const { store, textures, finish, makeImage } = createHarness({ procedural: ['cast-thien-attack-0'] });

  // 1. Lazy path (cast frame on taller 320px canvas -> originY moves)
  const imgLazy = makeImage(320);
  store.apply(imgLazy, 'cast-thien-attack-1', 0.34);
  assert.equal(imgLazy.swaps, 0);
  finish('cast-thien-attack-1', true);
  assert.equal(imgLazy.swaps, 1);
  assert.equal(imgLazy.texture.key, 'cast-thien-attack-1');
  assert.equal(imgLazy.originY, figureOriginY('cast-thien-attack-1', 320));
  assert.equal(imgLazy.scaleX, 0.34);

  // 2. Ready path
  const imgReady = makeImage(320);
  store.apply(imgReady, 'cast-thien-attack-1', 0.34);
  assert.equal(imgReady.swaps, 1);
  assert.equal(imgReady.originY, figureOriginY('cast-thien-attack-1', 320));
  assert.equal(imgReady.scaleX, 0.34);

  // 3. Fallback path (failed key with procedural texture present)
  textures.add('cast-thien-attack-0');
  store.onFileError('cast-thien-attack-0');
  const imgFallback = makeImage(320);
  store.apply(imgFallback, 'cast-thien-attack-0', 0.34);
  assert.equal(imgFallback.swaps, 1);
  assert.equal(imgFallback.texture.key, 'cast-thien-attack-0');
  assert.equal(imgFallback.originY, figureOriginY('cast-thien-attack-0', 320));
  assert.equal(imgFallback.scaleX, 0.34);

  // 4. Stale wantKey: image asked for A, then switched to B before A finished -> A must not overwrite
  const imgStale = makeImage(246);
  store.apply(imgStale, 'mob-a', 0.5);
  store.apply(imgStale, 'mob-b', 0.5);
  finish('mob-a', true);
  assert.equal(imgStale.swaps, 0);
  finish('mob-b', true);
  assert.equal(imgStale.swaps, 1);
  assert.equal(imgStale.texture.key, 'mob-b');
});

test('sew finishing after unsew is discarded and not leaked in resolved or textures', async () => {
  const { store, textures, sewWaiters } = createHarness();
  const key = dressedKey('old-look', 'char-down-0');

  let called = false;
  store.ensure(key, () => { called = true; });
  assert.equal(store.unsew('old-look', false), true);

  textures.add(key);
  sewWaiters.get(key)!.resolve();
  await Promise.resolve();

  assert.equal(called, false);
  assert.equal(store.has(key), false);
  assert.equal(textures.has(key), false);
});

test('~hd stand-in loads under key~hd and maps errors back to the original key', () => {
  const { store, textures, queued, finish } = createHarness({ procedural: ['mob-wolf', 'mob-fox'] });

  const wolfGot: string[] = [];
  store.ensure('mob-wolf', k => wolfGot.push(k));
  assert.equal(queued[0].texKey, 'mob-wolf~hd');
  finish('mob-wolf~hd', true);
  assert.deepEqual(wolfGot, ['mob-wolf~hd']);
  assert.equal(store.get('mob-wolf'), 'mob-wolf~hd');

  const foxGot: string[] = [];
  store.ensure('mob-fox', k => foxGot.push(k));
  assert.equal(queued[1].texKey, 'mob-fox~hd');
  finish('mob-fox~hd', false);
  assert.equal(store.hasFailed('mob-fox'), true);
  assert.deepEqual(foxGot, ['mob-fox']);
  assert.equal(textures.has('mob-fox'), true);
});

test('switchMap unloads old map and skill atlases while keeping shared atlases', () => {
  const { store, textures, finish } = createHarness({
    atlases: {
      chung: { isMap: false, pages: ['atlas/chung-0'], frames: ['hero'] },
      village: { isMap: true, pages: ['atlas/village-0'], frames: ['village/building3-1'] },
      'chieu-kiem': { isMap: false, pages: ['atlas/chieu-kiem-0'], frames: ['kiem-0'] },
      sect: { isMap: true, pages: ['atlas/sect-0'], frames: ['building2-5'] },
    },
  });

  store.ensure('hero');
  finish('atlas/chung-0', true);

  store.switchMap('village');
  store.ensure('village/building3-1');
  finish('atlas/village-0', true);

  store.ensure('kiem-0');
  finish('atlas/chieu-kiem-0', true);

  assert.equal(store.has('hero'), true);
  assert.equal(store.has('village/building3-1'), true);
  assert.equal(store.has('kiem-0'), true);

  const lost = store.switchMap('sect');
  assert.equal(lost.has('village/building3-1'), true);
  assert.equal(lost.has('kiem-0'), true);
  assert.equal(lost.has('hero'), false);

  assert.equal(store.has('hero'), true);
  assert.equal(textures.has('hero'), true);
  assert.equal(store.has('village/building3-1'), false);
  assert.equal(store.has('kiem-0'), false);
});
