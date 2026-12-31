// Map backgrounds cut into tiles: which ones are kept around the camera, and that late or failed downloads harm nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { GroundTiles, TILE_SIZE, groundWindow, tilesIn } from '../src/client/ground-tiles.ts';
import type { GroundTile } from '../src/client/ground-tiles.ts';
import { mapSize } from '../src/server/map-size.ts';

const VILLAGE = mapSize('village'), HUNT = { width: 8192, height: 5120 };
const CAMERA = { width: 1600, height: 800, zoom: 1 };
const settle = () => new Promise(done => setImmediate(done));

/** One download. The test decides when, and whether, it arrives. */
class FakePicture {
  tile: GroundTile;
  stopped = false;
  fetchPriority: HTMLImageElement['fetchPriority'] = 'auto';
  arrive!: () => void;
  fail!: () => void;
  private answer = new Promise<void>((resolve, reject) => { this.arrive = resolve; this.fail = () => reject(new Error('download failed')); });
  constructor(tile: GroundTile) { this.tile = tile; }
  decode() { return this.answer; }
  removeAttribute() { this.stopped = true; }
}
function setup() {
  const opened: FakePicture[] = [], shown = new Map<string, FakePicture>();
  const tiles = new GroundTiles<FakePicture>({
    open: tile => { const picture = new FakePicture(tile); opened.push(picture); return picture; },
    show: (tile, picture) => {
      assert.ok(!shown.has(tile.key), `${tile.key} drawn twice`);
      shown.set(tile.key, picture);
      return () => { assert.ok(shown.delete(tile.key), `${tile.key} released twice`); };
    },
  });
  const of = (key: string) => opened.filter(p => p.tile.key === key);
  return { tiles, opened, shown, of, arriveAll: () => { for (const p of opened) p.arrive(); return settle(); } };
}
const keys = (map: string, size: typeof HUNT, x: number, y: number) => tilesIn(map, groundWindow(size, CAMERA, { x, y })).map(t => t.key).sort();

test('the window holds the tiles on screen and one ring, and stops at the edges of the map', () => {
  assert.deepEqual(groundWindow(VILLAGE, CAMERA, { x: 0, y: 0 }), { x: { first: 0, last: 1, from: 0, to: 2 }, y: { first: 0, last: 0, from: 0, to: 1 } });
  assert.deepEqual(groundWindow(VILLAGE, CAMERA, { x: VILLAGE.width, y: VILLAGE.height }), { x: { first: 2, last: 4, from: 1, to: 4 }, y: { first: 1, last: 2, from: 0, to: 2 } });
  assert.deepEqual(groundWindow(HUNT, CAMERA, { x: 4096, y: 2560 }), { x: { first: 3, last: 4, from: 2, to: 5 }, y: { first: 2, last: 2, from: 1, to: 3 } });
});

test('a view that ends exactly between two tiles does not count the next one as visible', () => {
  assert.deepEqual(groundWindow(HUNT, CAMERA, { x: 1248, y: 2560 }).x, { first: 0, last: 1, from: 0, to: 2 });
  assert.deepEqual(groundWindow(HUNT, CAMERA, { x: 1824, y: 2560 }).x, { first: 1, last: 2, from: 0, to: 3 });
});

test('the zoom narrows the window, and a view larger than the map takes all of it', () => {
  assert.deepEqual(groundWindow(HUNT, { ...CAMERA, zoom: 4 }, { x: 4608, y: 2560 }).x, { first: 4, last: 4, from: 3, to: 5 });
  assert.deepEqual(groundWindow({ width: 1500, height: 700 }, CAMERA, { x: 700, y: 300 }), { x: { first: 0, last: 1, from: 0, to: 1 }, y: { first: 0, last: 0, from: 0, to: 0 } });
});

test('tiles on screen are asked for first and lie edge to edge', () => {
  const list = tilesIn('hunt', groundWindow(HUNT, CAMERA, { x: 4096, y: 2560 }));
  assert.equal(list.length, 12);
  assert.deepEqual(list.map(t => t.visible), [true, true, ...Array<boolean>(10).fill(false)]);
  for (const { key, x, y } of list) assert.equal(key, `hunt/${x / TILE_SIZE}-${y / TILE_SIZE}`);
});

test('the number of tiles kept depends on the view, not on the size of the map', () => {
  const most = (size: typeof HUNT) => {
    let count = 0;
    for (let x = 0; x <= size.width; x += 128) for (let y = 0; y <= size.height; y += 128) count = Math.max(count, keys('hunt', size, x, y).length);
    return count;
  };
  assert.equal(most(HUNT), 20); // 3 x 2 on screen at most, and the ring
  assert.equal(most({ width: HUNT.width * 3, height: HUNT.height * 3 }), 20);
});

test('crossing the whole map and coming back releases what is far, and keeps exactly the window', async () => {
  const { tiles, opened, shown, arriveAll } = setup();
  const route = Array.from({ length: 65 }, (_, i) => i * 128);
  for (const x of [...route, ...route.toReversed()]) {
    tiles.follow('hunt', HUNT, CAMERA, { x, y: 2560 });
    await arriveAll();
    assert.deepEqual([...shown.keys()].sort(), keys('hunt', HUNT, x, 2560), `at ${x}`);
    assert.ok(tiles.ready);
  }
  assert.ok(opened.length > shown.size, 'tiles were fetched again on the way back');
  tiles.clear();
  assert.equal(shown.size, 0);
});

test('nothing is asked for again while the camera stays over the same tiles', async () => {
  const { tiles, opened, arriveAll } = setup();
  tiles.follow('hunt', HUNT, CAMERA, { x: 4096, y: 2560 });
  await arriveAll();
  const before = opened.length;
  for (let x = 4096; x < 4200; x++) tiles.follow('hunt', HUNT, CAMERA, { x, y: 2560 });
  assert.equal(opened.length, before);
});

test('a map change in the middle of loading drops the old tiles, and their late answers are ignored', async () => {
  const { tiles, opened, shown, of } = setup();
  tiles.follow('village', VILLAGE, CAMERA, { x: 2200, y: 986 });
  const old = [...opened]; old[0].arrive(); await settle();
  assert.equal(shown.size, 1);
  tiles.follow('hunt', HUNT, CAMERA, { x: 2200, y: 986 });
  assert.equal(shown.size, 0);
  assert.ok(old.slice(1).every(p => p.stopped), 'a download still runs');
  for (const p of old) p.arrive();
  await settle();
  assert.equal(shown.size, 0);
  const { key } = opened[old.length].tile;
  of(key)[0].arrive(); await settle();
  assert.deepEqual([...shown.keys()], [key]);
});

test('logging out in the middle of loading leaves nothing, and coming back does not take the old answer', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { tiles, opened, shown, of } = setup(), spot = { x: 2200, y: 986 };
  tiles.follow('village', VILLAGE, CAMERA, spot);
  const old = [...opened], { key } = old[0].tile;
  old[1].fail(); await settle(); // its retry must not outlive the map
  tiles.clear();
  t.mock.timers.tick(60_000);
  assert.equal(opened.length, old.length);
  assert.deepEqual(tiles.parts, []);

  tiles.follow('village', VILLAGE, CAMERA, spot); // the same place as before
  old[0].arrive(); old[2].fail(); await settle(); t.mock.timers.tick(60_000);
  assert.equal(shown.size, 0);
  assert.equal(opened.length, old.length * 2);
  const again = of(key)[1]; again.arrive(); await settle();
  assert.equal(shown.get(key), again);
});

test('a tile that fails is asked for again, more and more slowly, while the others are drawn', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { tiles, opened, shown, of } = setup();
  tiles.follow('hunt', HUNT, CAMERA, { x: 4096, y: 2560 });
  const first = [...opened], { key } = first[0].tile;
  first[0].fail(); for (const p of first.slice(1)) p.arrive();
  await settle();
  assert.equal(shown.size, first.length - 1);
  assert.equal(tiles.ready, false);
  for (const [i, wait] of [500, 1000, 2000, 4000, 8000, 8000].entries()) {
    t.mock.timers.tick(wait - 1); assert.equal(of(key).length, i + 1);
    t.mock.timers.tick(1); assert.equal(of(key).length, i + 2);
    if (i < 5) { of(key).at(-1)!.fail(); await settle(); }
  }
  of(key).at(-1)!.arrive(); await settle();
  assert.ok(tiles.ready);
  assert.equal(opened.length, first.length + 6, 'another tile was fetched twice');
});

test('the loading screen waits for the tiles on screen, not for the ring', async () => {
  const { tiles, opened } = setup();
  tiles.follow('hunt', HUNT, CAMERA, { x: 4096, y: 2560 });
  assert.deepEqual([tiles.parts, tiles.ready], [[0, 0], false]);
  const visible = opened.filter(p => p.tile.visible);
  for (const p of opened) if (!p.tile.visible) p.arrive();
  visible[0].arrive(); await settle();
  assert.deepEqual([tiles.parts, tiles.ready], [[1, 0], false]);
  visible[1].arrive(); await settle();
  assert.deepEqual([tiles.parts, tiles.ready], [[1, 1], true]);
});

test('a tile of the ring that comes on screen while loading is hurried', () => {
  const { tiles, of } = setup();
  tiles.follow('hunt', HUNT, CAMERA, { x: 4096, y: 2560 });
  assert.equal(of('hunt/5-2')[0].fetchPriority, 'auto');
  tiles.follow('hunt', HUNT, CAMERA, { x: 5000, y: 2560 });
  assert.equal(of('hunt/5-2').length, 1);
  assert.equal(of('hunt/5-2')[0].fetchPriority, 'high');
});

test('a tile does not repeat, or its far side shows as a line along the seam', () => {
  assert.equal(TILE_SIZE & (TILE_SIZE - 1), 0, 'Phaser repeats textures whose sides are powers of two');
  const main = fs.readFileSync(new URL('../src/client/main.ts', import.meta.url), 'utf8');
  const show = main.slice(main.indexOf('new GroundTiles<'), main.indexOf('private syncTiles('));
  assert.match(show, /setWrap\(Phaser\.Textures\.WrapMode\.CLAMP_TO_EDGE\)/);
});

const dir = new URL('../src/client/ground-tiles/village/', import.meta.url);
test('the tiles of the village cover the whole map without a gap', () => {
  const all = tilesIn('village', groundWindow(VILLAGE, { ...VILLAGE, zoom: 1 }, { x: VILLAGE.width / 2, y: VILLAGE.height / 2 }));
  assert.deepEqual(fs.readdirSync(dir).filter(f => /^\d/.test(f)).sort(), all.map(t => t.key.replace('village/', '') + '.webp').sort());
  for (const { key, x, y } of all) {
    const file = fs.readFileSync(new URL(key.replace('village/', '') + '.webp', dir));
    assert.equal(file.toString('latin1', 12, 16), 'VP8 ', key); // lossy WebP: two sizes of 14 bits, from byte 26
    assert.deepEqual([file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff], [Math.min(TILE_SIZE, VILLAGE.width - x), Math.min(TILE_SIZE, VILLAGE.height - y)], key);
  }
  assert.ok(fs.existsSync(new URL('overview.webp', dir)));
});

test('the ground of the village stays small: it is most of the first download', () => {
  const total = fs.readdirSync(dir).reduce((sum, f) => sum + fs.statSync(new URL(f, dir)).size, 0);
  assert.ok(total < 3_000_000, `${total} bytes: check TILE_QUALITY in design/ground-tiles.ts`);
});

test('the tiles were cut from the V4 ground of the pinned asset release', () => {
  const digest = createHash('sha256');
  for (const panel of ['ground', 'ground-east']) digest.update(fs.readFileSync(new URL(`../public/assets/v4/map/${panel}.webp`, import.meta.url)));
  assert.equal(fs.readFileSync(new URL('source.sha256', dir), 'utf8').trim(), digest.digest('hex'), 'run node design/ground-tiles.ts');
});
