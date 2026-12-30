// The smoke and the light of a drawn skill: made of the frame itself, gone with it, and never a black patch.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { CORE, SHRINK, SMOKE, SMOKE_DEPTH, SmokeField, bakeSmoke, crowd, roomOf, share, type Puff } from '../src/client/skill-smoke.ts';

/** A shrunk frame with its room: a square in the middle, `colour` all over. */
function square(size: number, colour: number[]) {
  const side = (size + roomOf(size) * 2) / SHRINK, data = new Uint8ClampedArray(side * side * 4), a = side * 0.35 | 0, b = side - a;
  for (let y = a; y < b; y++) for (let x = a; x < b; x++) data.set([...colour, 255], (y * side + x) * 4);
  return { src: { data, width: side, height: side }, side, a, b };
}
const alpha = (p: { data: Uint8ClampedArray; width: number }, x: number, y: number) => p.data[(y * p.width + x) * 4 + 3];

test('smoke is #16161C, solid under the drawing, spreads a little past it and has ended at the border', () => {
  for (const size of [128, 192, 256]) {
    assert.ok(Number.isInteger((size + roomOf(size) * 2) / SHRINK), `${size}`);
    const { src, side, a } = square(size, [90, 40, 200]), { smoke } = bakeSmoke(src, size), mid = side >> 1, px = size / 256 / SHRINK;
    assert.deepEqual([...smoke.data.slice(0, 3)], [0x16, 0x16, 0x1c]);
    assert.equal(alpha(smoke, mid, mid), 255);
    const row = Array.from({ length: side }, (_, x) => alpha(smoke, x, mid));
    assert.ok(row[Math.round(a - (SMOKE.grow + 1) * px)] > 90, `${size}: grown past the edge`);
    assert.ok(row[Math.floor(a - (SMOKE.grow + SMOKE.blur * 3) * px)] < 8, `${size}: close to the drawing`);
    for (let i = 0; i < side; i++) for (const at of [alpha(smoke, i, 0), alpha(smoke, 0, i), alpha(smoke, i, side - 1), alpha(smoke, side - 1, i)]) assert.ok(at <= 2, `${size}: cut off at the border`);
  }
});

test('only bright parts shine, in their own colour', () => {
  assert.deepEqual([CORE.from, CORE.alpha, SMOKE.alpha], [0.7, 0.5, 0.55]);
  const bright = square(128, [240, 250, 255]), dull = square(128, [90, 150, 250]), mid = bright.side >> 1;
  const { core } = bakeSmoke(bright.src, 128);
  assert.deepEqual([...core.data.slice((mid * core.width + mid) * 4, (mid * core.width + mid) * 4 + 4)], [240, 250, 255, 255]);
  assert.ok(bakeSmoke(dull.src, 128).core.data.every((v) => v === 0));
});

test('smokes that share a place are together no darker than one', () => {
  assert.ok(Math.abs(share(1) - SMOKE.alpha) < 1e-9);
  for (let n = 1; n <= 40; n++) assert.ok(1 - (1 - share(n)) ** n <= SMOKE.alpha + 1e-9, `${n}`);
  // any crowd: the darkest point, with what each smoke of it is given
  const all: Puff[] = Array.from({ length: 30 }, (_, i) => ({ x: i * 37 % 260, y: i * 53 % 190, r: 60 + i * 7 % 50 }));
  for (let x = 0; x < 260; x += 13) for (let y = 0; y < 190; y += 13) {
    const clear = all.filter((o) => Math.abs(o.x - x) < o.r && Math.abs(o.y - y) < o.r).reduce((left, o) => left * (1 - share(crowd(o, all))), 1);
    assert.ok(1 - clear <= SMOKE.alpha + 1e-9);
  }
});

test('smoke lies on the ground, under every figure and the red zone of a boss', () => {
  const read = (file: string) => fs.readFileSync(new URL(`../src/client/${file}`, import.meta.url), 'utf8');
  assert.ok(SMOKE_DEPTH > Number(/SHADOW_DEPTH = ([-\d.]+)/.exec(read('lighting.ts'))![1]));
  assert.ok(SMOKE_DEPTH < Number(/0xd8231f, 0\.2\)\.setDepth\(([\d.]+)\)/.exec(read('skill-fx.ts'))![1]), 'the warning stays on top');
  assert.match(read('main.ts'), /plan\.trail \? this\.smoke\.over\(spot\) : undefined/, 'reduced effects have no smoke');
});

test('a frame is baked once; both layers follow it, end with it and leave with its atlas', (t) => {
  const size = 128, side = (size + roomOf(size) * 2) / SHRINK, textures = new Map<string, any>(); let reads = 0;
  const canvas = () => ({ width: 0, height: 0, getContext: () => ({ scale() {}, drawImage() { reads++; }, getImageData: () => ({ data: new Uint8ClampedArray(side * side * 4) }) }) });
  Object.assign(globalThis, { document: { createElement: canvas } }); t.after(() => { delete (globalThis as any).document; });
  const list: any[] = [];
  const scene: any = {
    children: { list },
    add: { image: (x: number, y: number, key: string) => {
      const o: any = { type: 'Image', x, y, texture: { key }, destroy() { o.gone = true; } };
      for (const name of ['Origin', 'Scale', 'FlipX', 'Depth', 'Alpha', 'BlendMode']) o['set' + name] = (v: unknown) => { o[name] = v; return o; };
      o.setTexture = (k: string) => { o.texture = { key: k }; return o; };
      list.push(o); return o;
    } },
    textures: {
      get: () => ({ get: () => ({ realWidth: size, x: 0, y: 0, cutX: 0, cutY: 0, cutWidth: size, cutHeight: size, source: { image: {} } }) }),
      createCanvas: (key: string) => { const c = { context: { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }, refresh() {} }; textures.set(key, c); return c; },
      remove: (key: string) => textures.delete(key),
    },
  };
  const field = new SmokeField(scene), spot = { x: 100, y: 200, originY: 0.8, scale: 1.2, flip: true };
  const one = field.over(spot), two = field.over({ ...spot, x: 140 });
  one.show('a', 15); two.show('a', 15); one.show('b', 2.35);
  assert.equal(reads, 2, 'two frames, two bakes');
  const [smoke, core, other] = list;
  assert.deepEqual([smoke.texture.key, core.texture.key, smoke.Depth, core.BlendMode], ['khoi/b', 'loi/b', SMOKE_DEPTH, 1]);
  assert.ok(core.Depth > 2.35 && core.Depth < 2.351);
  assert.ok(Math.abs(smoke.Alpha - share(2)) < 1e-9);
  one.end(); assert.ok(smoke.gone && core.gone); assert.ok(Math.abs(other.Alpha - share(1)) < 1e-9);
  one.show('a', 15); assert.equal(list.length, 4, 'nothing comes back after the end');
  field.drop(new Set(['a'])); assert.deepEqual([...textures.keys()], ['khoi/b', 'loi/b']); assert.equal(other.texture.key, '__clear');
});
