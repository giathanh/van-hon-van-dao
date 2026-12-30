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
/** Smoke is so soft that a quarter of the width is enough; the light keeps half. Fewer pixels also mean less work in the middle of a fight. */
export const SHRINK = 4, CORE_SHRINK = 2;
/** Free space around the frame that the smoke spreads into, in pixels of the frame. Whole pixels are left after SHRINK. */
export const roomOf = (size: number) => SHRINK * Math.ceil((SMOKE.grow + SMOKE.blur * 2.5) * size / 256 / SHRINK);

/** The smoke of one frame. `src` is the shrunk frame with its room; `size` the width of the whole frame. */
export function bakeSmoke({ data: from, width: w, height: h }: Pixels, size: number): Pixels {
  const k = size / 256 / SHRINK, reach = SMOKE.grow * k, slant = reach * Math.SQRT1_2, sigma = SMOKE.blur * k;
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h ? 0 : from[(y * w + x) * 4 + 3];
  let shape = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // `reach` is under one pixel here: part of the way to each neighbour
    const own = at(x, y), side = Math.max(at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)), corner = Math.max(at(x - 1, y - 1), at(x + 1, y - 1), at(x - 1, y + 1), at(x + 1, y + 1));
    shape[y * w + x] = Math.max(own, own + (side - own) * reach, own + (corner - own) * slant);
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
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = SMOKE.colour >> 16; data[i * 4 + 1] = SMOKE.colour >> 8 & 255; data[i * 4 + 2] = SMOKE.colour & 255; data[i * 4 + 3] = shape[i]; }
  return { data, width: w, height: h };
}
/** Leaves only the bright parts of a frame, with a short ramp instead of a hard edge. */
export function keepCore({ data }: Pick<Pixels, 'data'>) {
  for (let p = 0; p < data.length; p += 4) {
    if (!data[p + 3]) continue;
    const light = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255;
    data[p + 3] *= Math.min(1, Math.max(0, (light - CORE.from) / 0.08));
  }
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
  private live = new Map<Puff, Img>(); private made = new Set<string>(); private bakedAt = -1;
  private scene: Phaser.Scene;
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  /** The two layers of a skill that is about to play at `spot`. */
  over(spot: ShadeSpot): Shade {
    let smoke: Img | undefined, core: Img | undefined, puff: Puff | undefined, over = false;
    return {
      show: (texture, depth) => {
        if (over) return;
        if (!this.bake(texture)) return; // the frame before stays one step longer
        const size = this.scene.textures.get(texture).get().realWidth, room = roomOf(size), full = size + room * 2, originY = (room + spot.originY * size) / full;
        if (!smoke || !core) {
          const put = (key: string, originY: number, shrink: number) => this.scene.add.image(spot.x, spot.y, key).setOrigin(0.5, originY).setScale(spot.scale * shrink).setFlipX(spot.flip);
          smoke = put(`khoi/${texture}`, originY, SHRINK).setDepth(SMOKE_DEPTH); core = put(`loi/${texture}`, spot.originY, CORE_SHRINK).setAlpha(CORE.alpha).setBlendMode(1);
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

  /** Makes the two textures of a frame when it is first shown, at most one frame for each picture of the screen. False: not yet. */
  private bake(texture: string): boolean {
    if (this.made.has(texture)) return true;
    const { textures, game } = this.scene;
    if (this.bakedAt === game.loop.frame) return false;
    this.bakedAt = game.loop.frame; this.made.add(texture);
    const frame = textures.get(texture).get(), size = frame.realWidth;
    const draw = (key: string, shrink: number, room: number, change: (image: ImageData) => Pixels | void) => {
      const side = (size + room * 2) / shrink, canvas = document.createElement('canvas'); canvas.width = canvas.height = side;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!; ctx.scale(1 / shrink, 1 / shrink); ctx.imageSmoothingQuality = shrink > 2 ? 'medium' : 'low';
      ctx.drawImage(frame.source.image as HTMLImageElement, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, room + frame.x, room + frame.y, frame.cutWidth, frame.cutHeight);
      const image = ctx.getImageData(0, 0, side, side), made = change(image); if (made) image.data.set(made.data);
      ctx.putImageData(image, 0, 0); textures.addCanvas(key, canvas);
    };
    draw(`khoi/${texture}`, SHRINK, roomOf(size), image => bakeSmoke(image, size));
    draw(`loi/${texture}`, CORE_SHRINK, 0, keepCore);
    return true;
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
