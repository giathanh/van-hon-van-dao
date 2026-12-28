// Preview of the V4 painted style, for a game opened with ?art=v4. Without it nothing here runs and no file is asked for.
// The pictures are not approved yet, so they stay on the owner's machine in public/v4-test (gitignored). What is missing shows as V3.
// Values imported from other modules would stop test/v4-preview.test.ts from loading this file directly: types only.
import type Phaser from 'phaser';
import type { Pose } from './poses';

type Source = HTMLImageElement | HTMLCanvasElement;
type Host = Phaser.Scene & { resolvedTex: Map<string, string>; ensureTexture(key: string): void };

export const v4Wanted = (search: string) => new URLSearchParams(search).get('art') === 'v4';

const MOBS = ['mob4-desert-2', 'mob4-desert-0', 'boss4-11'], MOB_FILES = ['idle', 'run', 'windup', 'attack', 'hurt', 'down'];
const STEPS = { idle: { frames: 4, ms: 400 }, walk: { frames: 8, ms: 80 } }; // the player: 1600 ms standing, 640 ms walking
export const V4_FILES: string[] = [
  ...['down', 'left', 'right', 'up'].flatMap(dir => Object.entries(STEPS).flatMap(([pose, { frames }]) => Array.from({ length: frames }, (_, i) => `char/${dir}-${pose}-${i}`))),
  ...MOBS.flatMap(mob => MOB_FILES.map(file => `${mob}/${file}`)),
];

/** The V4 picture for a pose of the V3 figure `art`, or undefined when V3 must show it. `frame` is the step of the V3 clip (poses.ts). */
export function v4File(art: string, pose: Pose, elapsed: number, frame: number, has: (file: string) => boolean): string | undefined {
  const dir = /(?:^|\|)char-(down|left|right|up)-\d$/.exec(art)?.[1]; // dressed or plain: V4 has one outfit
  if (dir) {
    if (pose !== 'idle' && pose !== 'walk') return undefined;
    const { frames, ms } = STEPS[pose];
    // A missing step holds the one before it: with only idle-0 the figure stands still instead of flickering between the two styles.
    for (let i = Math.floor(elapsed / ms) % frames; i >= 0; i--) if (has(`char/${dir}-${pose}-${i}`)) return `char/${dir}-${pose}-${i}`;
    return undefined;
  }
  if (!MOBS.includes(art)) return undefined;
  // An ordinary blow has no wind-up of its own: its first step, before the hit leaves, is one.
  const files: Partial<Record<Pose, string>> = { idle: 'idle', walk: frame < 2 ? 'run' : 'idle', charge: 'windup', attack: frame ? 'attack' : 'windup', hurt: 'hurt', death: 'down' };
  const file = `${art}/${files[pose]}`;
  return has(file) ? file : undefined;
}

export type Box = { top: number; bottom: number };
/** Rows between which something is drawn. Soft edges do not count. */
export function drawnRows({ data, width, height }: { data: Uint8ClampedArray; width: number; height: number }): Box {
  const drawn = (y: number) => { for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 40) return true; return false; };
  let top = 0, bottom = height;
  while (top < height && !drawn(top)) top++;
  while (bottom > top && !drawn(bottom - 1)) bottom--;
  return { top, bottom };
}
/** Brings a V4 set to the size of the V3 canvas, so both styles share scale and place on the map. `lowest`: last drawn row of the whole set.
 *  `originY` puts the V4 soles where the V3 soles are, V3 being drawn around the middle of its canvas. */
export function fitTo(v3: Box & { height: number }, stand: Box, lowest: number) {
  const scale = (v3.bottom - v3.top) / (stand.bottom - stand.top), height = Math.ceil(lowest * scale);
  return { scale, height, originY: (stand.bottom * scale - (v3.bottom - v3.height / 2)) / height };
}

const setOf = (file: string) => file.slice(0, file.indexOf('/'));
function rowsOf(src: Source): Box {
  const canvas = document.createElement('canvas'); canvas.width = src.width; canvas.height = src.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(src, 0, 0);
  return drawnRows(ctx.getImageData(0, 0, src.width, src.height));
}

export class V4Preview {
  private pics = new Map<string, HTMLImageElement>();
  private sets = new Map<string, { stand: Box; lowest: number }>();
  private fits = new Map<string, ReturnType<typeof fitTo>>();
  private has = (file: string) => this.pics.has(file);

  /** Fetches and measures every picture there is, before the game starts: nothing is left to load in a fight. */
  async load() {
    await Promise.all(V4_FILES.map(async file => {
      const pic = new Image(); pic.src = `v4-test/${file}.png`;
      try { await pic.decode(); } catch { return; } // not there: V3 stays
      this.pics.set(file, pic);
    }));
    for (const set of ['char', ...MOBS]) {
      const files = V4_FILES.filter(f => setOf(f) === set && this.has(f)); if (!files.length) continue; // standing pictures come first in the list
      const rows = files.map(f => rowsOf(this.pics.get(f)!));
      if (rows[0].bottom > rows[0].top) this.sets.set(set, { stand: rows[0], lowest: Math.max(...rows.map(r => r.bottom)) });
    }
  }
  /** Shows the V4 picture. False: there is none, and V3 must draw this pose. */
  show(scene: Host, img: Phaser.GameObjects.Image, art: string, pose: Pose, elapsed: number, frame: number, way: 1 | -1): boolean {
    const mob = MOBS.includes(art), file = v4File(art, pose, elapsed, frame, this.has), fit = file && this.fitOf(scene, setOf(file));
    if (!fit) { if (mob) img.setFlipX(false); return false; } // V3 draws these monsters from the front
    const key = `v4/${file}`;
    if (!scene.textures.exists(key)) this.paint(scene, key, this.pics.get(file)!, fit, Math.abs(img.scaleX));
    if (img.texture.key !== key) img.setTexture(key).setOrigin(0.5, fit.originY);
    img.setFlipX(mob && way < 0); // V4 monsters are drawn facing right; the player has a picture for each side
    return true;
  }
  private fitOf(scene: Host, set: string) {
    const known = this.fits.get(set), size = this.sets.get(set); if (known || !size) return known;
    const v3 = set === 'char' ? 'char-down-1' : set, texKey = scene.resolvedTex.get(v3); // char-*-1 is the V3 player standing (fx.ts)
    if (!texKey) { scene.ensureTexture(v3); return undefined; }
    const src = scene.textures.get(texKey).getSourceImage() as Source, fit = fitTo({ ...rowsOf(src), height: src.height }, size.stand, size.lowest);
    this.fits.set(set, fit);
    return fit;
  }
  /** Painted with as many pixels as the map shows (`drawn`: the image's scale), straight from the original: a larger picture would be shrunk again
   *  through mipmaps, which blurs fine lines. The frame still says it is as large as the V3 one, so nothing else has to know. */
  private paint(scene: Host, key: string, pic: HTMLImageElement, { scale, height }: ReturnType<typeof fitTo>, drawn: number) {
    const width = Math.ceil(pic.width * scale), side = (n: number) => 2 ** Math.ceil(Math.log2(n * drawn)); // mipmaps, for shadows, need powers of two
    const tex = scene.textures.createCanvas(key, side(width), side(height))!, ctx = tex.context, frame = tex.get();
    ctx.imageSmoothingQuality = 'high';
    ctx.beginPath(); ctx.rect(0, 0, width * drawn, height * drawn); ctx.clip();
    ctx.drawImage(pic, 0, 0, pic.width * scale * drawn, pic.height * scale * drawn);
    tex.refresh(); frame.setSize(width, height);
    frame.u1 = width * drawn / tex.width; frame.v1 = 1 - height * drawn / tex.height;
  }
}
