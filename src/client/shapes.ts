// Small white pictures, tinted where they are used, for what appears many times in a fight: bars, sparks and rings.
// Phaser draws shapes (circle, rectangle, graphics) with another program than pictures. In a crowd the two alternate, and every change ends a batch:
// one more draw call and upload, which a phone pays for dearly (#590). A rare or large shape may stay a shape.
import type Phaser from 'phaser';

const PX = 'shape/px', DOT = 'shape/dot', SIZE = 128, EDGE = 2;
/** Outer and inner radius of a ring line of `width` around a circle of `radius`. */
const RINGS = { thin: [13.5, 10.5], thick: [18.5, 13.5] } as const;
type Ring = keyof typeof RINGS;

/** Once per game: textures stay when the scene is emptied. */
export function makeShapes({ textures }: Phaser.Scene) {
  if (textures.exists(PX)) return;
  const draw = (key: string, size: number, paint: (c: CanvasRenderingContext2D) => void) => {
    const tex = textures.createCanvas(key, size, size)!; tex.context.fillStyle = tex.context.strokeStyle = '#ffffff'; paint(tex.context); tex.refresh();
  };
  const reach = SIZE / 2 - EDGE, circle = (c: CanvasRenderingContext2D, r: number) => { c.beginPath(); c.arc(SIZE / 2, SIZE / 2, r, 0, Math.PI * 2); };
  draw(PX, 4, c => c.fillRect(0, 0, 4, 4));
  draw(DOT, SIZE, c => { circle(c, reach); c.fill(); });
  for (const [name, [outer, inner]] of Object.entries(RINGS)) draw(`shape/ring-${name}`, SIZE, c => { c.lineWidth = reach * (1 - inner / outer); circle(c, reach - c.lineWidth / 2); c.stroke(); });
}

const across = (radius: number) => radius * 2 * SIZE / (SIZE - 2 * EDGE);
/** A filled circle. Its scale is not 1, so a tween goes to a multiple of `scale`. */
export const dot = (scene: Phaser.Scene, x: number, y: number, radius: number, color: number, alpha = 1) =>
  scene.add.image(x, y, DOT).setDisplaySize(across(radius), across(radius)).setTint(color).setAlpha(alpha);
/** A circle line: 'thin' is 3 wide at radius 12, 'thick' 5 at radius 16. `size` scales both. */
export const ring = (scene: Phaser.Scene, x: number, y: number, kind: Ring, size: number, color: number, alpha = 1) =>
  scene.add.image(x, y, `shape/ring-${kind}`).setDisplaySize(across(RINGS[kind][0]) * size, across(RINGS[kind][0]) * size).setTint(color).setAlpha(alpha);
/** A filled box. */
export const box = (scene: Phaser.Scene, x: number, y: number, width: number, height: number, color: number, alpha = 1) =>
  scene.add.image(x, y, PX).setDisplaySize(width, height).setTint(color).setAlpha(alpha);
