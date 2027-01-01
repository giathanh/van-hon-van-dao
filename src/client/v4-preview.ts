// The V4 painted style, the only look for figures and the map. Its pictures are in public/assets/v4 (design/v4-test.py puts them there).
// What has no V4 picture yet is shown as "pending", never as the old art. files.json lists what is there, so nothing missing is asked for.
// Values imported from other modules would stop test/v4-preview.test.ts from loading this file directly: types only.
import type Phaser from 'phaser';
import type { Pose } from './poses';

type Source = HTMLImageElement | HTMLCanvasElement;
type Img = Phaser.GameObjects.Image;
type Host = Phaser.Scene;

export const FOLDER = 'assets/v4/';
const MOB_FILES = ['idle', 'run', 'windup', 'attack', 'hurt', 'down'];
/** Pictures of the player, drawn facing right. One outfit and one sword for now. */
const CHAR = { idle: 3, walk: 6, attack: 5, hurt: 1, sit: 1 };
const IDLE_MS = 400, WALK_MS = 80, ATTACK_ENDS = [90, 150, 200, 310]; // ms of khung.csv in the catalog: 420 in all
/** The canvas a figure is laid out in, and the rows drawn on it. Map scales (FIGURE_SCALE, monsterScale) are chosen for it. */
const FIGURE = { top: 13, bottom: 248, height: 248 };

/** Default figures keep their own set when dressed. Never use the other gender's frames. */
export const setOf = (art: string) => /(?:^|\|)(charf?)-(?:down|left|right|up)-\d$/.exec(art)?.[1] ?? (/^(mob|boss)/.test(art) ? art : undefined);
const isPlayerSet = (set: string) => set === 'char' || set === 'charf' || set.startsWith('appearance/');
const FOUR = [0, 1, 2, 3];
/** Standard pictures of a set. Optional four-frame casts are checked against the manifest on load. */
export function filesOf(set: string): string[] {
  if (!isPlayerSet(set)) return MOB_FILES.map(file => set + '/' + file);
  return Object.entries(CHAR).flatMap(([name, n]) => Array.from({ length: n }, (_, i) => `${set}/${name}-${i}`));
}

/** The V4 picture for a pose of the figure `art`. A pose that is not drawn yet shows the standing one. `frame` is the step of the clip. */
export function v4File(art: string, pose: Pose, elapsed: number, frame: number, has: (file: string) => boolean, set = setOf(art)): string | undefined {
  if (!set) return undefined;
  if (!isPlayerSet(set)) { // an ordinary blow has no wind-up of its own: its first step, before the hit leaves, is one
    const files: Partial<Record<Pose, string>> = { walk: frame < 2 ? 'run' : 'idle', charge: 'windup', attack: frame ? 'attack' : 'windup', hurt: 'hurt', death: 'down' };
    // A numbered V4 clip can coexist with the original single-pose artwork.
    const clip = pose === 'walk' ? 'run' : pose === 'charge' ? 'windup' : pose === 'death' ? 'down' : pose;
    const prefix = set + '/' + clip + '-';
    if (has(prefix + '0')) {
      let count = 1;
      while (count < 4 && has(prefix + count)) count++;
      return prefix + (pose === 'idle' || pose === 'walk' ? frame % count : Math.min(frame, count - 1));
    }
    return [`${set}/${files[pose]}`, `${set}/idle-0`, `${set}/idle`].find(has);
  }
  // Use the clip index shared by local and remote actors (including the weapon beat).
  // A partial cast must never flash an attack between two casting frames.
  if (!has(set + '/idle-0')) return undefined;
  if (pose === 'cast' && FOUR.every(i => has(set + '/cast-' + i))) return set + '/cast-' + frame;
  if (pose === 'attack' || pose === 'cast') {
    if (!FOUR.every(i => has(set + '/attack-' + i))) return set + '/idle-0';
    if (!has(set + '/attack-4')) return set + '/attack-' + frame;
  }
  const step = (ms: number, n: number) => Math.floor(elapsed / ms) % n, blow = ATTACK_ENDS.findIndex(end => elapsed < end);
  const name = pose === 'walk' ? `walk-${step(WALK_MS, CHAR.walk)}` : pose === 'attack' || pose === 'cast' ? `attack-${blow < 0 ? ATTACK_ENDS.length : blow}`
    : pose === 'hurt' || pose === 'death' ? 'hurt-0' : pose === 'sit' ? 'sit-0' : `idle-${step(IDLE_MS, CHAR.idle)}`;
  return [set + '/' + name, set + '/idle-0'].find(has);
}

/** The key under which a thing of the map is looked up. None: an effect, the interface or the farm, which keep their own art. Figures go through show(). */
export const mapFile = (key: string) => setOf(key) || /^(fx|critfx|ui|farm\/|nen\/nongtrai|(chieu|trang-suc|v4)\/|aura$|artifact-orb$)/.test(key) ? undefined : 'map/' + key.replace(/^village\//, '');

/** Optional 2–4 frame loops share the still picture's canvas and anchor. Reject gaps. */
export function mountFrames(art: string, flying: boolean, listed: (path: string) => boolean): string[] {
  return mapFrames(`map/${art}-${flying ? 'fly' : 'run'}-`, listed);
}
function mapFrames(prefix: string, listed: (path: string) => boolean): string[] {
  const frames = FOUR.map(i => prefix + i).filter(file => listed(file + '.webp'));
  return frames.length >= 2 && frames.every((file, i) => file === prefix + i) ? frames : [];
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
/** Brings a V4 set to the size of the figure canvas `v3`. `lowest`: last drawn row of the whole set.
 *  `originY` puts the V4 soles where the canvas has its soles, the canvas being drawn around the middle of its canvas. */
export function fitTo(v3: Box & { height: number }, stand: Box, lowest: number) {
  const scale = (v3.bottom - v3.top) / (stand.bottom - stand.top), height = Math.ceil(lowest * scale);
  return { scale, height, originY: (stand.bottom * scale - (v3.bottom - v3.height / 2)) / height };
}

export type Drawing = { box: Box; width: number; height: number };
export type Place = { size: number; down: number };
/** Puts every picture of a set on the soles of the standing one. Pictures on the canvas of the standing one are already placed, leaps included.
 *  The poses of a monster are each cut to their own outline, so their lowest row goes on that line instead.
 *  A pose over twice as tall as the standing one was saved at another resolution (Sa Hạt when hurt: three times): it gets the height of the standing one.
 *  `down`: rows of the standing picture the resized pose moves. `soles` and `lowest`: the ground line and the last drawn row of the whole set. */
export function placeSet(stand: Drawing, pics: ReadonlyMap<string, Drawing>): { soles: number; lowest: number; places: Map<string, Place> } {
  const tall = stand.box.bottom - stand.box.top;
  const placed = [...pics].map(([file, { box, width, height }]) => {
    if (width === stand.width && height === stand.height) return { file, size: 1, feet: stand.box.bottom, bottom: box.bottom };
    const own = box.bottom - box.top, size = own > tall * 2 ? tall / own : 1;
    return { file, size, feet: box.bottom * size, bottom: box.bottom * size };
  });
  const soles = Math.max(stand.box.bottom, ...placed.map(p => p.feet));
  return { soles, lowest: Math.max(soles, ...placed.map(p => soles + p.bottom - p.feet)), places: new Map(placed.map(p => [p.file, { size: p.size, down: soles - p.feet }])) };
}

function rowsOf(src: Source): Box {
  const canvas = document.createElement('canvas'); canvas.width = src.width; canvas.height = src.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(src, 0, 0);
  return drawnRows(ctx.getImageData(0, 0, src.width, src.height));
}
const WHOLE = /^map\/(nen\/|ground)/; // painted for the size they are shown at

/** What a missing picture is called, by the start of its name. */
const ALT: [RegExp, string][] = [[/^charf?-|^anim-|^cast-|^donghua|^npc/, 'Nhân vật'], [/^boss/, 'Boss'], [/^mob/, 'Quái'], [/^beast|^linhthu/, 'Linh thú'], [/^tree/, 'Cây'],
  [/^building|^house/, 'Nhà'], [/^prop|^village\//, 'Đạo cụ'], [/^cuoi|^mount/, 'Thú cưỡi'], [/^nen\//, 'Nền'], [/^island/, 'Đảo'], [/^portal/, 'Cổng']];
export const altText = (art: string) => ALT.find(([re]) => re.test(art.replace(/^.*\|/, '')))?.[1] ?? art.replace(/^.*\//, '');

export class V4Preview {
  private pics = new Map<string, HTMLImageElement>();
  private asked = new Map<string, Promise<unknown>>(); // sets and single pictures
  private loading = new Set<string>();
  private mapClips = new Map<string, string[]>();
  private sizes = new Map<string, { stand: Box; lowest: number }>();
  private places = new Map<string, Place>();
  private fits = new Map<string, ReturnType<typeof fitTo>>();
  private has = (file: string) => this.pics.has(file);
  private listed = new Set<string>(); private ready = false;
  private list: Promise<unknown>;
  constructor() {
    this.list = fetch(FOLDER + 'files.json').then(async r => { this.listed = new Set(await r.json()); }).catch(() => { /* no V4 pictures here: everything is pending */ }).then(() => { this.ready = true; });
  }

  /** Whether there is a picture, before it is loaded. Known once load() has answered. */
  offers(file: string) { return this.listed.has(file); }

  whenListed() { return this.list; }
  private async fetch(file: string) {
    await this.list; if (!this.offers(file + '.webp')) return;
    const pic = new Image(); pic.src = `${FOLDER}${file}.webp`;
    try { await pic.decode(); this.pics.set(file, pic); } catch { /* not there */ }
  }
  /** Fetches and measures the pictures of a set, once. */
  load(set: string): Promise<unknown> {
    const known = this.asked.get(set); if (known) return known;
    const files = filesOf(set);
    if (isPlayerSet(set)) files.push(...FOUR.map(i => set + '/cast-' + i));
    else for (const clip of MOB_FILES) {
      for (let i = 0; i < 4; i++) files.push(set + '/' + clip + '-' + i);
    }
    this.loading.add(set);
    const done = Promise.all(files.map(file => this.fetch(file))).then(() => {
      // Both generations of mob poses can coexist. Anchor the set on the idle frame we actually show.
      const idle = v4File(set, 'idle', 0, 0, this.has, set);
      if (!idle) return;
      const pics = new Map(files.filter(this.has).map(file => { const pic = this.pics.get(file)!; return [file, { box: rowsOf(pic), width: pic.width, height: pic.height }]; }));
      const stand = pics.get(idle)!, { top, bottom } = stand.box;
      if (bottom <= top) return;
      const { soles, lowest, places } = placeSet(stand, pics);
      for (const [file, place] of places) this.places.set(file, place);
      this.sizes.set(set, { stand: { top: top + soles - bottom, bottom: soles }, lowest });
    }).finally(() => { this.loading.delete(set); });
    this.asked.set(set, done);
    return done;
  }
  /** Shows the figure `art`: its V4 picture, nothing while that loads, or the pending mark if there is none. */
  show(scene: Host, img: Img, art: string, pose: Pose, elapsed: number, frame: number, way: 1 | -1): boolean {
    // Use one complete skin for every action. Spirit forms and other figures keep their own art.
    const variant: string | undefined = /(?:^|\|)charf?-(?:down|left|right|up)-\d$/.test(art) ? img.data?.get('figureSet') : undefined;
    const set = variant ?? setOf(art);
    if (set) void this.load(set);
    const file = v4File(art, pose, elapsed, frame, this.has, set);
    const fit = file && set && this.fitOf(set);
    if (!file || !fit) {
      if (set && this.loading.has(set) && (!this.ready || this.offers(set + '/idle-0.webp') || (!isPlayerSet(set) && this.offers(set + '/idle.webp')))) {
        if (!img.texture.key.startsWith('v4/' + set + '/')) img.setTexture('__clear');
      }
      else this.pend(scene, img, FIGURE.height, FIGURE.height, art);
      return true;
    }
    const key = `v4/${file}`, pic = this.pics.get(file)!;
    if (!scene.textures.exists(key)) {
      const { size, down } = this.places.get(file)!, scale = fit.scale * size;
      this.paint(scene, key, pic, Math.ceil(pic.width * scale), fit.height, scale, Math.abs(img.scaleX) * scene.cameras.main.zoom, down * fit.scale); // the camera's zoom holds the sharpness of the canvas
    }
    if (img.texture.key !== key) img.setTexture(key).setOrigin(0.5, fit.originY);
    img.setFlipX(way < 0); // all are drawn facing right
    return true;
  }
  /** Keep the static V4 picture until every frame has decoded. Never swap an old mount while its replacement loads. */
  ride(scene: Host, img: Img, art: string, flying: boolean, phase: number | undefined) {
    this.mapLoop(scene, img, art, flying ? 'fly' : 'run', phase === undefined ? undefined : phase / (2 * Math.PI));
  }
  /** NPCs share the map image loaded by sweep. Only decoded art, never a placeholder, may turn left. */
  npc(scene: Host, img: Img, art: string, pose: 'idle' | 'walk', elapsed: number | undefined, way: 1 | -1) {
    const step = elapsed === undefined ? undefined : Math.floor(elapsed / (pose === 'idle' ? 260 : 130));
    this.mapLoop(scene, img, art, pose, step);
    if (img.texture.key.startsWith('v4/map/')) img.setFlipX(way < 0);
  }
  private mapLoop(scene: Host, img: Img, art: string, action: 'idle' | 'walk' | 'fly' | 'run', time: number | undefined) {
    const base = 'map/' + art, key = 'v4/' + base;
    if (img.texture.key !== key && !img.texture.key.startsWith(key + '-')) return;
    const still = this.pics.get(base);
    if (!still || !scene.textures.exists(key)) return;
    const prefix = base + '-' + action + '-';
    const clip = this.mapClips.get(prefix);
    if (time !== undefined && !clip) {
      const files = mapFrames(prefix, path => this.offers(path));
      this.mapClips.set(prefix, []);
      if (files.length) void Promise.all(files.map(file => this.fetch(file))).then(() => {
        if (files.every(file => {
          const pic = this.pics.get(file);
          return pic && pic.width === still.width && pic.height === still.height;
        })) this.mapClips.set(prefix, files);
      });
    }
    if (time === undefined || !clip?.length) {
      if (img.texture.key !== key) img.setTexture(key);
      return;
    }
    const step = action === 'fly' || action === 'run' ? Math.floor(time * clip.length) : time;
    const file = clip[step % clip.length];
    if (img.texture.key !== 'v4/' + file) this.redraw(scene, img, file, art);
  }
  /** After every update: whatever still shows old art of the map gets its V4 picture, or the pending mark. */
  sweep(scene: Host, list: Phaser.GameObjects.GameObject[] = scene.children.list) {
    if (!this.ready) return;
    for (const o of list as (Img & { list?: Phaser.GameObjects.GameObject[] })[]) {
      if (o.list) { this.sweep(scene, o.list); continue; }
      if (o.type !== 'Image') continue;
      const key: string | undefined = o.data?.get('wantKey') ?? o.data?.get('art'); // no key: drawn by code (light, shadows, weather)
      if (!key) continue;
      if (key.startsWith('trang-suc/')) { o.setAlpha(0); continue; } // worn pieces are not drawn for this figure yet
      if (/^(v4|pending)\//.test(o.texture.key) && !o.data.get('loading')) continue;
      if (setOf(key)) this.show(scene, o, key, 'idle', 0, 0, 1);
      else { const file = mapFile(key); if (file) this.redraw(scene, o, file, key); }
    }
  }
  private redraw(scene: Host, img: Img, file: string, art: string) {
    if (img.width <= 2) return; // the old picture gives the size and is not here yet
    if (!this.offers(file + '.webp')) { this.pend(scene, img, img.width, img.height, art); return; }
    const key = `v4/${file}`;
    if (!this.asked.has(file)) {
      this.loading.add(file);
      this.asked.set(file, this.fetch(file).finally(() => { this.loading.delete(file); }));
    }
    const pic = this.pics.get(file); if (!pic) { this.pend(scene, img, img.width, img.height, art); img.setData('loading', this.loading.has(file)); return; }
    if (WHOLE.test(file)) this.whole(scene, file);
    else if (!scene.textures.exists(key)) this.paint(scene, key, pic, img.width, img.height, img.width / pic.width, Math.min(1, pic.width / img.width));
    img.setTexture(key); img.setData('loading', false);
  }
  /** Like the `alt` text of an <img>: a faint frame that says what is missing, as large as what it stands for. */
  private pend(scene: Host, img: Img, width: number, height: number, art: string) {
    const name = altText(art), key = `pending/${name}/${width}x${height}`;
    if (!scene.textures.exists(key)) {
      const tex = scene.textures.createCanvas(key, width, height)!, ctx = tex.context;
      const ground = Math.min(width, height) > 600, line = Math.max(1, Math.min(width, height) / 160);
      if (ground) { ctx.fillStyle = 'rgb(52,60,72)'; ctx.fillRect(0, 0, width, height); } // nothing is under a ground
      else {
        ctx.globalAlpha = 0.35; ctx.strokeStyle = '#e6ebff'; ctx.lineWidth = line; ctx.strokeRect(width * 0.2 + line / 2, height * 0.2, width * 0.6 - line, height * 0.78);
        ctx.globalAlpha = 0.5;
      }
      ctx.fillStyle = '#e6ebff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `${Math.round(Math.max(9, Math.min(36, width * 0.13)))}px "Alegreya Sans", sans-serif`;
      ctx.fillText(name, width / 2, height * 0.6, width * 0.58);
      tex.refresh();
    }
    if (img.texture.key !== key) img.setTexture(key);
    img.setFlipX(false); // the words must not be mirrored
  }
  /** The grounds of the map we left, up to 22 MB each. */
  leave(scene: Host) { for (const file of this.pics.keys()) if (WHOLE.test(file) && scene.textures.exists(`v4/${file}`)) scene.textures.remove(`v4/${file}`); }
  private whole(scene: Host, file: string): string {
    const key = `v4/${file}`; if (!scene.textures.exists(key)) scene.textures.addImage(key, this.pics.get(file)!);
    return key;
  }
  private fitOf(set: string) {
    const known = this.fits.get(set), size = this.sizes.get(set); if (known || !size) return known;
    const fit = fitTo(FIGURE, size.stand, size.lowest);
    this.fits.set(set, fit);
    return fit;
  }
  /** Painted with as many pixels as the map shows (`drawn`: the image's scale), straight from the original: a larger picture would be shrunk again
   *  through mipmaps, which blurs fine lines. The frame still says it is as large as the V3 one, so nothing else has to know. */
  private paint(scene: Host, key: string, pic: HTMLImageElement, width: number, height: number, scale: number, drawn: number, down = 0) {
    const side = (n: number) => 2 ** Math.ceil(Math.log2(n * drawn)); // mipmaps, for shadows, need powers of two
    const tex = scene.textures.createCanvas(key, side(width), side(height))!, ctx = tex.context, frame = tex.get();
    ctx.imageSmoothingQuality = 'high';
    ctx.beginPath(); ctx.rect(0, 0, width * drawn, height * drawn); ctx.clip();
    ctx.drawImage(pic, 0, down * drawn, pic.width * scale * drawn, pic.height * scale * drawn);
    tex.refresh(); frame.setSize(width, height);
    frame.u1 = width * drawn / tex.width; frame.v1 = 1 - height * drawn / tex.height;
  }
}
