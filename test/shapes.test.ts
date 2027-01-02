import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { box, dot, ring } from '../src/client/shapes.ts';

/** A scene that only remembers what was asked of the picture. */
function scene() {
  const made: any[] = [];
  const image = (x: number, y: number, key: string) => {
    const o: any = { x, y, key }; made.push(o);
    o.setDisplaySize = (w: number, h: number) => Object.assign(o, { w, h }); o.setTint = (tint: number) => Object.assign(o, { tint }); o.setAlpha = (alpha: number) => Object.assign(o, { alpha });
    return o;
  };
  return { made, scene: { add: { image } } as any };
}

test('dots, rings and boxes are tinted pictures of the size that was asked for', () => {
  const { made, scene: s } = scene();
  dot(s, 1, 2, 31, 0xff0000, 0.5); ring(s, 3, 4, 'thin', 2, 0x00ff00); box(s, 5, 6, 70, 9, 0x0000ff);
  const [d, r, b] = made, drawn = 124 / 128; // the pictures keep a clear edge of 2 pixels
  assert.ok(Math.abs(d.w * drawn - 62) < 1e-9 && d.w === d.h);
  assert.deepEqual([d.tint, d.alpha], [0xff0000, 0.5]);
  assert.ok(Math.abs(r.w * drawn - 2 * 2 * 13.5) < 1e-9, 'a line 3 wide at radius 12 reaches 13.5');
  assert.deepEqual([b.w, b.h, b.tint, b.alpha], [70, 9, 0x0000ff, 1]);
});

test('containers that come in crowds say their blend mode, or each of them ends a batch after something glowed (#590)', () => {
  const read = (file: string) => fs.readFileSync(new URL(`../src/client/${file}`, import.meta.url), 'utf8');
  const main = read('main.ts'), light = read('lighting.ts');
  for (const [what, source, children] of [['figure', main, '[aura, ring, sword,'], ['monster', main, '[marks, img]'], ['monster tag', main, '[stem, label,'], ['NPC tag', main, '[icon, name, mark]'], ['shadow', light, '[img]']] as const) {
    const line = source.split('\n').find(l => l.includes('add.container(') && l.includes(children));
    assert.ok(line?.includes('.setBlendMode('), what);
  }
});
