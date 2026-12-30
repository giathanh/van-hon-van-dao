// Dark smoke under a drawn skill and a light core over it, so that it stands out on snow and sand (issue #368).
// Both are made from the frame of the skill itself, once, and kept until its atlas leaves. Phaser is only a type here: test/skill-smoke.test.ts loads this file directly.
import type Phaser from 'phaser';
import type { Pixels } from './poses';

type Img = Phaser.GameObjects.Image;
/** `grow` and `blur` are pixels of a frame 256 px wide; smaller frames get less of both. */
export const SMOKE = { colour: 0x16161c, grow: 3, blur: 6, alpha: 0.55 };
/** Only what is brighter than `from` shines. Anything wider burns Kiếm and Thương to white. */
export const CORE = { from: 0.7, alpha: 0.5 };
/** On the ground, over the shadows of the figures and under the figures themselves and the red zone of a boss (2.4). */
export const SMOKE_DEPTH = 2.1;
/** Both layers are soft, so half the pixels are enough. */
export const SHRINK = 2;
/** Free space around the frame that the smoke spreads into, in pixels of the frame. Even, so it survives SHRINK. */
export const roomOf = (size: number) => 2 * Math.ceil((SMOKE.grow + SMOKE.blur * 2.5) * size / 256 / 2);

/** Smoke and core of one frame. `src` is the shrunk frame with its room; `size` the width of the whole frame. */
export function bakeSmoke(src: Pixels, size: number): { smoke: Pixels; core: Pixels } {
  const { data: from, width: w, height: h } = src, k = size / 256 / SHRINK, reach = SMOKE.grow * k, sigma = SMOKE.blur * k;
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h ? 0 : from[(y * w + x) * 4 + 3];
  const between = (x: number, y: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  };
  const ways = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * reach, Math.sin(i * Math.PI / 4) * reach]);
  let shape = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let most = at(x, y);
    for (const [dx, dy] of ways) if (most < 255) most = Math.max(most, between(x + dx, y + dy));
    shape[y * w + x] = most;
  }
  const half = Math.ceil(sigma * 2.5), kernel = Array.from({ length: half * 2 + 1 }, (_, i) => Math.exp(-((i - half) ** 2) / (2 * sigma * sigma))), whole = kernel.reduce((a, b) => a + b, 0);
  for (const step of [1, w]) { // across, then down
    const next = new Float32Array(w * h), last = step === 1 ? w - 1 : h - 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const here = step === 1 ? x : y, i = y * w + x; let sum = 0;
      for (let j = Math.max(-half, -here); j <= Math.min(half, last - here); j++) sum += shape[i + j * step] * kernel[j + half];
      next[i] = sum / whole;
    }
    shape = next;
  }
  const smoke = new Uint8ClampedArray(w * h * 4), core = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4, r = from[p], g = from[p + 1], b = from[p + 2], light = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    smoke[p] = SMOKE.colour >> 16; smoke[p + 1] = SMOKE.colour >> 8 & 255; smoke[p + 2] = SMOKE.colour & 255; smoke[p + 3] = shape[i];
    if (light > CORE.from) { core[p] = r; core[p + 1] = g; core[p + 2] = b; core[p + 3] = from[p + 3] * Math.min(1, (light - CORE.from) / 0.08); } // a short ramp instead of a hard edge
  }
  return { smoke: { data: smoke, width: w, height: h }, core: { data: core, width: w, height: h } };
}

/** How dense each of `n` smokes is that share a place, so that together they are never darker than one alone. */
export const share = (n: number) => 1 - (1 - SMOKE.alpha) ** (1 / Math.max(1, n));
export type Puff = { x: number; y: number; r: number };
/** Smokes that can touch a pixel of `one`, itself included. */
export const crowd = (one: Puff, all: Iterable<Puff>) => { let n = 0; for (const o of all) if (Math.abs(o.x - one.x) < o.r + one.r && Math.abs(o.y - one.y) < o.r + one.r) n++; return n; };

/** Follows the frames of one skill. */
export type Shade = { show(texture: string, depth: number): void; end(): void };
export type ShadeSpot = { x: number; y: number; originY: number; scale: number; flip: boolean };

export class SmokeField {
  // Blend mode 1 is ADD: Phaser is not loaded here.
  private live = new Map<Puff, Img>(); private made = new Set<string>();
  private scene: Phaser.Scene;
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  /** The two layers of a skill that is about to play at `spot`. */
  over(spot: ShadeSpot): Shade {
    let smoke: Img | undefined, core: Img | undefined, puff: Puff | undefined, over = false;
    return {
      show: (texture, depth) => {
        if (over) return;
        const size = this.bake(texture), room = roomOf(size), full = size + room * 2, originY = (room + spot.originY * size) / full;
        if (!smoke || !core) {
          const put = (key: string) => this.scene.add.image(spot.x, spot.y, key).setOrigin(0.5, originY).setScale(spot.scale * SHRINK).setFlipX(spot.flip);
          smoke = put(`khoi/${texture}`).setDepth(SMOKE_DEPTH); core = put(`loi/${texture}`).setAlpha(CORE.alpha).setBlendMode(1);
          puff = { x: spot.x, y: spot.y + (0.5 - originY) * full * spot.scale, r: full * spot.scale / 2 };
          this.live.set(puff, smoke); this.balance();
        }
        smoke.setTexture(`khoi/${texture}`); core.setTexture(`loi/${texture}`).setDepth(depth + 0.00005);
      },
      end: () => {
        over = true; smoke?.destroy(); core?.destroy();
        if (puff && this.live.delete(puff)) this.balance();
      },
    };
  }
  private balance() { for (const [puff, img] of this.live) img.setAlpha(share(crowd(puff, this.live.keys()))); }

  /** Makes the two textures of a frame when it is first shown, about a millisecond each time. Returns the width of the frame. */
  private bake(texture: string): number {
    const { textures } = this.scene, frame = textures.get(texture).get(), size = frame.realWidth;
    if (this.made.has(texture)) return size;
    this.made.add(texture);
    const room = roomOf(size), side = (size + room * 2) / SHRINK, canvas = document.createElement('canvas'); canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.scale(1 / SHRINK, 1 / SHRINK); ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(frame.source.image as HTMLImageElement, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, room + frame.x, room + frame.y, frame.cutWidth, frame.cutHeight);
    for (const [name, { data, width, height }] of Object.entries(bakeSmoke(ctx.getImageData(0, 0, side, side), size))) {
      const tex = textures.createCanvas(`${name === 'smoke' ? 'khoi' : 'loi'}/${texture}`, width, height)!, image = tex.context.createImageData(width, height);
      image.data.set(data); tex.context.putImageData(image, 0, 0); tex.refresh();
    }
    return size;
  }
  /** These frames are gone, and so is everything made from them. */
  drop(lost: Set<string>) {
    for (const texture of this.made) if (lost.has(texture)) {
      for (const key of [`khoi/${texture}`, `loi/${texture}`]) {
        for (const o of this.scene.children.list as Img[]) if (o.type === 'Image' && o.texture.key === key) o.setTexture('__clear');
        this.scene.textures.remove(key);
      }
      this.made.delete(texture);
    }
  }
}
