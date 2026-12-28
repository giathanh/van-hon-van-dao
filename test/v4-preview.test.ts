// Which V4 picture stands in for a V3 pose, and that both styles keep the same height and ground line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { V4_FILES, drawnRows, fitTo, v4File, v4Wanted } from '../src/client/v4-preview.ts';

const all = (file: string) => V4_FILES.includes(file);

test('only ?art=v4 turns the preview on', () => {
  assert.ok(v4Wanted('?art=v4') && v4Wanted('?x=1&art=v4'));
  for (const search of ['', '?art=v3', '?art=v45', '?v4']) assert.ok(!v4Wanted(search), search);
});

test('with the four standing pictures alone the player stands in V4 and does the rest in V3', () => {
  const four = (file: string) => /^char\/\w+-idle-0$/.test(file);
  for (const dir of ['down', 'left', 'right', 'up']) {
    for (const at of [0, 400, 1599, 99_999]) assert.equal(v4File(`char-${dir}-1`, 'idle', at, 0, four), `char/${dir}-idle-0`);
    for (const pose of ['walk', 'attack', 'cast', 'hurt', 'death', 'sit'] as const) assert.equal(v4File(`char-${dir}-1`, pose, 0, 0, four), undefined);
  }
});

test('the player walks 8 steps in 640 ms and breathes 4 in 1600 ms, whatever is worn', () => {
  const steps = (pose: 'idle' | 'walk', ms: number, n: number) => Array.from({ length: n }, (_, i) => v4File('ao|y1.wKiếm|char-left-1', pose, i * ms, 0, all));
  assert.deepEqual(steps('walk', 80, 9), [0, 1, 2, 3, 4, 5, 6, 7, 0].map(i => `char/left-walk-${i}`));
  assert.deepEqual(steps('idle', 400, 5), [0, 1, 2, 3, 0].map(i => `char/left-idle-${i}`));
});

test('women, spirit forms and other monsters stay V3', () => {
  for (const art of ['charf-down-1', 'anim-uyennhi-down-1', 'char-male2-3', 'mob4-desert-12', 'boss2-4']) assert.equal(v4File(art, 'idle', 0, 0, all), undefined, art);
});

test('a monster shows the picture of what it does, and V3 where that file is missing', () => {
  const shown = (pose: Parameters<typeof v4File>[1], frame: number, has = all) => v4File('boss4-11', pose, 0, frame, has)?.split('/')[1];
  assert.equal(shown('idle', 3), 'idle');
  assert.deepEqual([0, 1, 2, 3].map(i => shown('walk', i)), ['run', 'run', 'idle', 'idle']);
  assert.deepEqual([0, 1, 2, 3].map(i => shown('attack', i)), ['windup', 'attack', 'attack', 'attack']);
  assert.deepEqual([shown('charge', 1), shown('hurt', 0), shown('death', 5)], ['windup', 'hurt', 'down']);
  assert.equal(shown('hurt', 0, file => file !== 'boss4-11/hurt'), undefined);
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
