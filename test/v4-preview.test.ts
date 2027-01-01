// Which V4 picture shows a pose, and that the sets keep the same height and ground line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { V4Preview, drawnRows, filesOf, fitTo, mapFile, placeSet, setOf, v4File } from '../src/client/v4-preview.ts';
import { beatTime, frameAt, skillMotion } from '../src/client/poses.ts';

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

test('default figures use their own set, including when dressed, and never borrow a missing set', () => {
  assert.deepEqual(filesOf('charf'), filesOf('char').map(file => file.replace('char/', 'charf/')));
  for (const set of ['char', 'charf']) for (const dir of ['down', 'up', 'left', 'right']) {
    const art = `ao|binhkhi:Trượng|${set}-${dir}-1`;
    assert.equal(setOf(art), set);
    assert.equal(mapFile(art), undefined);
    assert.equal(v4File(art, 'idle', 0, 0, all), set + '/idle-0');
    assert.equal(v4File(art, 'idle', 0, 0, f => all(f) && !f.startsWith(set + '/')), undefined);
  }
  for (const art of ['anim-uyennhi-down-1', 'char-male2-3']) assert.equal(setOf(art), undefined);
});

test('partial clips fall back for the entire action, even with a fifth attack frame', () => {
  for (const set of ['char', 'charf']) for (const count of [4, 5]) {
    const art = set + '-right-1';
    const files = new Set([set + '/idle-0', ...Array.from({ length: count }, (_, i) => set + '/attack-' + i)]);
    const clip = (pose: 'attack' | 'cast') => [0, 100, 190, 300, 350].map(ms =>
      v4File(art, pose, ms, frameAt(pose, ms), f => files.has(f)));
    const attack = (count === 4 ? [0, 1, 2, 3, 3] : [0, 1, 2, 3, 4]).map(i => set + '/attack-' + i);
    assert.deepEqual(clip('attack'), attack);
    assert.deepEqual(clip('cast'), attack);
    for (const i of [0, 2, 3]) files.add(set + '/cast-' + i);
    assert.deepEqual(clip('cast'), attack);
    files.delete(set + '/attack-1');
    assert.deepEqual(clip('attack'), Array(5).fill(set + '/idle-0'));
    assert.deepEqual(clip('cast'), clip('attack'));
    files.add(set + '/cast-1');
    assert.deepEqual(clip('cast'), [0, 1, 2, 3, 3].map(i => set + '/cast-' + i));
  }
});

test('load requests only listed frames once and show mirrors the whole action around one ground line', async t => {
  const requested: string[] = [];
  let listed: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => { requested.push(url); return Response.json(listed); });
  // Two opaque rows stand in for the decoded WebP. Phaser already has the textures.
  const pixels = { width: 1, height: 2, data: new Uint8ClampedArray(8).fill(255) };
  const context = { drawImage() {}, getImageData: () => pixels };
  class Picture {
    width = 1; height = 2; src = '';
    async decode() { requested.push(this.src); }
  }
  Object.assign(globalThis, { Image: Picture, document: { createElement: () => ({ getContext: () => context }) } });
  t.after(() => { Reflect.deleteProperty(globalThis, 'Image'); Reflect.deleteProperty(globalThis, 'document'); });
  const scene = { textures: { exists: () => true } };
  const img = {
    texture: { key: '' }, flipped: false, origin: 0,
    setTexture(key: string) { this.texture.key = key; return this; },
    setFlipX(x: boolean) { this.flipped = x; },
    setOrigin(x: number, y: number) { assert.equal(x, 0.5); this.origin = y; },
  };
  for (const sets of [['char'], ['char', 'charf']]) {
    const frames = ['idle-0', 'walk-0', 'attack-0', 'attack-1', 'attack-2', 'attack-3', 'cast-0', 'cast-1', 'cast-2', 'cast-3'];
    listed = sets.flatMap(set => frames.map(f => `${set}/${f}.webp`));
    if (sets.length === 1) listed[listed.indexOf('char/cast-1.webp')] = 'char/attack-4.webp';
    requested.length = 0;
    const preview = new V4Preview();
    await Promise.all([preview.load('char'), preview.load('charf'), preview.load('char')]);
    assert.deepEqual(requested.sort(), ['files.json', ...listed].map(f => 'assets/v4/' + f).sort());
    if (sets.length === 1) {
      preview.show(scene as never, img as never, 'charf-left-1', 'cast', 0, 0, -1);
      assert.equal(img.texture.key, 'pending/Nhân vật/248x248');
      assert.equal(img.flipped, false);
      continue;
    }
    for (const set of sets) for (const way of [-1, 1] as const) {
      const art = set + (way < 0 ? '-left-1' : '-right-1');
      preview.show(scene as never, img as never, art, 'walk', 0, 0, way);
      assert.equal(img.texture.key, 'v4/' + set + '/walk-0');
      const ground = img.origin;
      for (const skill of ['normal', 'q', 'w', 'r', 'e', 'artifact']) {
        const { pose, beat } = skillMotion(skill, 'Kiếm');
        const expected = ['e', 'artifact'].includes(skill) ? 'cast' : 'attack';
        const times = skill === 'normal' ? [0, 150, 190, 305, 419] : [0, 100, 200, 300];
        for (const [i, ms] of times.entries()) {
          const at = beat ? beatTime(beat, ms) : ms;
          preview.show(scene as never, img as never, art, pose, at, frameAt(pose, at), way);
          assert.equal(img.texture.key, `v4/${set}/${expected}-${Math.min(i, 3)}`, skill);
          assert.equal(img.flipped, way < 0);
          assert.equal(img.origin, ground);
        }
      }
      preview.show(scene as never, img as never, art, 'idle', 0, 0, way);
      assert.equal(img.texture.key, 'v4/' + set + '/idle-0');
      assert.equal(img.origin, ground);
    }
  }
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

test('every pose of a monster stands on one line, though each picture is cut to its own outline', () => {
  const pic = (width: number, height: number, top = 0, bottom = height) => ({ box: { top, bottom }, width, height });
  // The sizes of Sa Hạt: its hurt picture was saved three times as large as the others.
  const idle = pic(418, 305), poses = new Map([['idle', idle], ['run', pic(482, 260)], ['windup', pic(565, 491)], ['hurt', pic(1251, 921)], ['down', pic(695, 325)]]);
  const { soles, lowest, places } = placeSet(idle, poses);
  for (const [file, { box }] of poses) {
    const { size, down } = places.get(file)!;
    assert.ok(Math.abs(box.bottom * size + down - soles) < 1e-9, file + ' does not stand on the line');
    assert.ok(down >= 0, file + ' is cut off at the top');
    assert.ok((box.bottom - box.top) * size < 2 * 305, file + ' is a giant');
  }
  assert.deepEqual([soles, lowest, places.get('run')!.size, places.get('windup')!.size], [491, 491, 1, 1]);
});

test('pictures that share the canvas of the standing one are not moved: a leap stays a leap', () => {
  const on = (bottom: number) => ({ box: { top: 10, bottom }, width: 940, height: 585 });
  const { soles, lowest, places } = placeSet(on(570), new Map([['idle-0', on(570)], ['walk-0', on(550)], ['attack-2', on(580)]]));
  assert.deepEqual([soles, lowest], [570, 580]);
  for (const place of places.values()) assert.deepEqual(place, { size: 1, down: 0 });
});

test('empty rows around a figure do not count as its height', () => {
  const data = new Uint8ClampedArray(4 * 10 * 4);
  for (const y of [3, 4, 7]) data[(y * 4 + 2) * 4 + 3] = 255;
  data[(9 * 4) * 4 + 3] = 20; // a trace of a soft edge
  assert.deepEqual(drawnRows({ data, width: 4, height: 10 }), { top: 3, bottom: 8 });
});

test('numbered mob clips loop during movement and hold the last death frame', () => {
  for (const count of [2, 3, 4]) {
    const has = (key: string) => /^mob-rabbit\/(idle|run|down)-[0-3]$/.test(key) && Number(key.at(-1)) < count;
    for (let frame = 0; frame < 5; frame++) {
      assert.equal(v4File('mob-rabbit', 'idle', 0, frame, has), 'mob-rabbit/idle-' + frame % count);
      assert.equal(v4File('mob-rabbit', 'walk', 0, frame, has), 'mob-rabbit/run-' + frame % count);
      assert.equal(v4File('mob-rabbit', 'death', 0, frame, has), 'mob-rabbit/down-' + Math.min(frame, count - 1));
    }
  }
});

test('each selected skin uses a single V4 set in every direction, without borrowing another skin', () => {
  for (const base of ['char', 'charf']) for (const hair of ['toc-1', 'toc-2']) for (const face of ['mat-1', 'mat-2']) for (const robe of ['goc', 'xanh-ngoc', 'cham']) {
    const set = hair === 'toc-1' && face === 'mat-1' && robe === 'goc' ? base : 'appearance/' + base + '/' + [hair, face, robe].join('-');
    for (const dir of ['left', 'right', 'down', 'up']) {
      const key = base + '-' + dir + '-0';
      assert.equal(v4File(key, 'walk', 160, 2, f => filesOf(set).includes(f), set), set + '/walk-2');
      assert.equal(v4File(key, 'idle', 0, 0, () => false, set), undefined);
    }
  }
});

test('numbered idle anchors every mob pose, and a failed decode ends the loading state', async t => {
  const files = ['mob-a/idle-0', 'mob-a/hurt', 'mob-b/idle-0'];
  t.mock.method(globalThis, 'fetch', async () => Response.json(files.map(f => f + '.webp')));
  class Picture {
    width = 1; height = 3; src = '';
    async decode() { if (this.src.includes('mob-b/')) throw new Error('broken WebP'); }
  }
  // The single hurt image loads before numbered frames and extends a row below the feet.
  const context = {
    bottom: 0,
    drawImage(pic: Picture) { this.bottom = pic.src.endsWith('hurt.webp') ? 3 : 2; },
    getImageData() { return { width: 1, height: 3, data: new Uint8ClampedArray(12).fill(255, 0, this.bottom * 4) }; },
  };
  Object.assign(globalThis, { Image: Picture, document: { createElement: () => ({ getContext: () => context }) } });
  t.after(() => { Reflect.deleteProperty(globalThis, 'Image'); Reflect.deleteProperty(globalThis, 'document'); });
  const scene = { textures: { exists: () => true } };
  const img = {
    texture: { key: '' }, origin: 0,
    setTexture(key: string) { this.texture.key = key; return this; },
    setOrigin(_x: number, y: number) { this.origin = y; },
    setFlipX() {},
  };
  const preview = new V4Preview();
  await preview.load('mob-a');
  const anchor = fitTo({ top: 13, bottom: 248, height: 248 }, { top: 0, bottom: 2 }, 3).originY;
  for (const pose of ['idle', 'hurt', 'attack'] as const) {
    preview.show(scene as never, img as never, 'mob-a', pose, 0, 0, 1);
    assert.equal(img.texture.key, pose === 'hurt' ? 'v4/mob-a/hurt' : 'v4/mob-a/idle-0');
    assert.equal(img.origin, anchor);
  }
  preview.show(scene as never, img as never, 'mob-b', 'idle', 0, 0, 1);
  assert.equal(img.texture.key, '__clear');
  await preview.load('mob-b');
  preview.show(scene as never, img as never, 'mob-b', 'idle', 0, 0, 1);
  assert.equal(img.texture.key, 'pending/Quái/248x248');
});
