// Which V4 picture shows a pose, and that the sets keep the same height and ground line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { V4Preview, altText, drawnRows, filesOf, fitTo, mapFile, v4File } from '../src/client/v4-preview.ts';
import { SCENERY } from '../src/server/scenery.ts';

test('every V4 scenery placeholder has a translated category', () => {
  for (const pieces of Object.values(SCENERY)) for (const [art] of pieces) {
    if (mapFile(art)) assert.notEqual(altText(art), 'Vật cảnh', art);
  }
  assert.equal(altText('village/den-long'), 'Đèn lồng');
  assert.equal(altText('new-art-key'), 'Vật cảnh');
});

const all = (file: string) => filesOf(file.startsWith('char/') ? 'char' : file.split('/')[0]).includes(file);

test('a set asks for the files design/v4-test.py puts there', () => {
  assert.equal(filesOf('char').length, 16);
  assert.deepEqual([filesOf('char')[0], filesOf('boss4-11').length], ['char/idle-0', 6]);
});

test('a pose that is not drawn shows the standing picture, and a set that is not there has none', () => {
  for (const dir of ['down', 'left', 'right', 'up']) for (const pose of ['idle', 'walk', 'attack', 'cast', 'hurt', 'death', 'sit', 'bend'] as const)
    assert.equal(v4File(`char-${dir}-1`, pose, 99_999, 0, file => file === 'char/idle-0'), 'char/idle-0');
  assert.equal(v4File('boss4-11', 'hurt', 0, 0, file => file === 'boss4-11/idle'), 'boss4-11/idle');
  assert.equal(v4File('mob-rabbit', 'idle', 0, 0, () => false), undefined);
});

test('the player walks 6 steps in 480 ms and swings 5 in 420 ms, whatever is worn', () => {
  const art = 'ao|binhkhi:Kiếm|char-left-1';
  assert.deepEqual(Array.from({ length: 7 }, (_, i) => v4File(art, 'walk', i * 80, 0, all)), [0, 1, 2, 3, 4, 5, 0].map(i => `char/walk-${i}`));
  assert.deepEqual([0, 90, 150, 200, 310, 419].map(ms => v4File(art, 'attack', ms, 0, all)), [0, 1, 2, 3, 4, 4].map(i => `char/attack-${i}`));
});

test('women and spirit forms have no V4 set', () => {
  for (const art of ['charf-down-1', 'anim-uyennhi-down-1', 'char-male2-3']) assert.equal(v4File(art, 'idle', 0, 0, all), undefined, art);
});

test('a monster shows the picture of what it does', () => {
  const shown = (pose: Parameters<typeof v4File>[1], frame: number) => v4File('mob4-desert-12', pose, 0, frame, all)?.split('/')[1];
  assert.equal(shown('idle', 3), 'idle');
  assert.deepEqual([0, 1, 2, 3].map(i => shown('walk', i)), ['run', 'run', 'idle', 'idle']);
  assert.deepEqual([0, 1, 2, 3].map(i => shown('attack', i)), ['windup', 'attack', 'attack', 'attack']);
  assert.deepEqual([shown('charge', 1), shown('hurt', 0), shown('death', 5)], ['windup', 'hurt', 'down']);
});

test('things of the map may have a V4 picture; figures, effects and worn pieces are not looked up there', () => {
  assert.deepEqual(['village/ground', 'nen/sea', 'prop2-0', 'village/prop3-4'].map(mapFile), ['map/ground', 'map/nen/sea', 'map/prop2-0', 'map/prop3-4']);
  for (const key of ['fx-sword', 'fxdark-15', 'fx3-fire-7', 'critfx-3', 'chieu/slash', 'chieu/warn', 'trang-suc/phap-tran', 'aura', 'artifact-orb', 'black-dragon', 'rage-face-0', 'rage-face-3', 'ui-coin', 'char-down-1', 'boss4-11', 'v4/map/ground']) assert.equal(mapFile(key), undefined, key);
});

test('without V4 pictures nothing is asked for and every figure is pending, never the old art', async t => {
  const asked: string[] = []; t.mock.method(globalThis, 'fetch', async (url: string) => { asked.push(url); return new Response('Not found', { status: 404 }); });
  const v4 = new V4Preview(); await Promise.all([v4.load('char'), v4.load('mob-rabbit')]);
  assert.deepEqual(asked, ['assets/v4/files.json']);
  assert.equal(v4.offers('map/nen/cave.webp'), false);
  for (const art of ['char-down-1', 'charf-down-1']) {
    const img = { texture: { key: art }, setTexture(key: string) { this.texture.key = key; }, setFlipX() {} };
    assert.equal(v4.show({ textures: { exists: () => true } } as never, img as never, art, 'idle', 0, 0, 1), true);
    assert.equal(img.texture.key, 'pending/Nhân vật/248x248', art);
  }
});

test('a V4 set is as tall as the figure canvas and stands on the same line', () => {
  const v3 = { top: 13, bottom: 248, height: 248 }, stand = { top: 25, bottom: 797 }, { scale, height, originY } = fitTo(v3, stand, 800);
  assert.ok(Math.abs((stand.bottom - stand.top) * scale - (v3.bottom - v3.top)) < 1e-9);
  assert.ok(Math.abs((stand.bottom * scale - originY * height) - (v3.bottom - v3.height / 2)) < 1e-9, 'the soles moved');
});

test('empty rows around a figure do not count as its height', () => {
  const data = new Uint8ClampedArray(4 * 10 * 4);
  for (const y of [3, 4, 7]) data[(y * 4 + 2) * 4 + 3] = 255;
  data[(9 * 4) * 4 + 3] = 20; // a trace of a soft edge
  assert.deepEqual(drawnRows({ data, width: 4, height: 10 }), { top: 3, bottom: 8 });
});
