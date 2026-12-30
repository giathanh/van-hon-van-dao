// Which V4 picture stands in for a V3 pose, and that both styles keep the same height and ground line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { V4Preview, drawnRows, filesOf, fitTo, mapFile, v4File, v4Folder } from '../src/client/v4-preview.ts';

const all = (file: string) => filesOf(file.startsWith('char/') ? 'char' : file.split('/')[0]).includes(file);

test('V4 is the normal look; drafts are only shown when asked for, and V3 can still be seen', () => {
  for (const search of ['', '?x=1', '?art=v45', '?v4']) assert.equal(v4Folder(search), 'assets/v4/', search);
  for (const search of ['?art=v4', '?x=1&art=v4']) assert.equal(v4Folder(search), 'v4-test/', search);
  assert.equal(v4Folder('?art=v3'), undefined);
});

test('a set asks for the files design/v4-test.py puts there', () => {
  assert.equal(filesOf('char').length, 78);
  assert.deepEqual([filesOf('char')[0], filesOf('boss4-11').length], ['char/khong-body', 6]);
});

test('a pose that is not drawn yet shows the standing V4 picture, and a set that is not there leaves V3', () => {
  for (const dir of ['down', 'left', 'right', 'up']) for (const pose of ['idle', 'walk', 'attack', 'cast', 'hurt', 'death', 'sit'] as const) {
    assert.equal(v4File(`char-${dir}-1`, pose, 99_999, 0, file => file === 'char/khong-body', 'dao'), 'char/khong-body');
    if (pose !== 'walk') assert.equal(v4File(`char-${dir}-1`, pose, 500, 0, all, 'dao'), 'char/dao-body');
  }
  assert.equal(v4File('boss4-11', 'hurt', 0, 0, file => file === 'boss4-11/idle'), 'boss4-11/idle');
  assert.equal(v4File('mob-rabbit', 'idle', 0, 0, () => false), undefined);
});

test('the player walks 8 steps in 640 ms, whatever is worn', () => {
  const steps = Array.from({ length: 9 }, (_, i) => v4File('ao|binhkhi:Kiếm|char-left-1', 'walk', i * 80, 0, all));
  assert.deepEqual(steps, [0, 1, 2, 3, 4, 5, 6, 7, 0].map(i => `char/left-walk-${i}`));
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
  for (const key of ['fx-sword', 'fxdark-15', 'fx3-fire-7', 'critfx-3', 'chieu/slash', 'chieu/warn', 'trang-suc/phap-tran', 'aura', 'artifact-orb', 'ui-coin', 'char-down-1', 'boss4-11', 'v4/map/ground']) assert.equal(mapFile(key), undefined, key);
});

test('without V4 pictures nothing is asked for and every figure stays V3', async t => {
  const asked: string[] = []; t.mock.method(globalThis, 'fetch', async (url: string) => { asked.push(url); return new Response('Not found', { status: 404 }); });
  const v4 = new V4Preview({ kindOf: () => 'kiem' } as never, 'assets/v4/'); await Promise.all([v4.load('char'), v4.load('mob-rabbit')]);
  assert.deepEqual(asked, ['assets/v4/files.json']);
  assert.equal(v4.offers('map/nen/cave.webp'), false);
  assert.equal(v4.show({} as never, {} as never, 'char-down-1', 'idle', 0, 0, 1), false);
});

test('a V4 set is as tall as V3 and stands on the same line', () => {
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

test('a figure without a name, like a rider over the village, does not stop the game', () => {
  const v4 = new V4Preview({} as never, ''), drawn: number[] = [], view = { tall: false, sync: (_: number, light: number) => drawn.push(light) }, label = { y: 100 };
  const bodies = [{ parentContainer: { visible: true } }, { parentContainer: { visible: true, label } }];
  Object.assign(v4, { armed: new Map(bodies.map(b => [b, view])) });
  v4.sweep({ time: { now: 0 }, game: { loop: { actualFps: 60 } }, effects: { lean: () => false }, reducedMotion: { matches: false }, myBody: () => bodies[1], children: { list: [] } } as never);
  assert.deepEqual([drawn, label.y], [[0.35, 1], 92]);
});
