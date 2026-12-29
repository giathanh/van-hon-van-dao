// Preview of the V4 painted style, for a game opened with ?art=v4. Without it nothing here runs and no file is asked for.
// Most pictures are not approved yet, so they stay on the owner's machine in public/v4-test (gitignored); design/v4-test.py puts them there.
// The two styles are never mixed: a picture without a V4 version shows as a plain grey shape, so what is still to be drawn can be seen in the game.
// Values imported from other modules would stop test/v4-preview.test.ts from loading this file directly: types only.
import type Phaser from 'phaser';
import type { Pose } from './poses';
import type { Holds, Moment } from './v4-weapon';

type Source = HTMLImageElement | HTMLCanvasElement;
type Img = Phaser.GameObjects.Image;
type Host = Phaser.Scene & { resolvedTex: Map<string, string>; ensureTexture(key: string): void };
type Named = Phaser.GameObjects.Container & { label?: Phaser.GameObjects.Text };
type World = Host & { reducedMotion: MediaQueryList; effects: { lean(now: number, fps: number, mine: boolean): boolean }; myBody(): Img | undefined };
/** v4-weapon.ts, handed in by main.ts for the reason above. */
type Weapons = Pick<typeof import('./v4-weapon'), 'WeaponView' | 'kindOf' | 'mirrored' | 'swing'>;

export const v4Wanted = (search: string) => new URLSearchParams(search).get('art') === 'v4';

const DIRS = ['down', 'left', 'right', 'up'], MOB_FILES = ['idle', 'run', 'windup', 'attack', 'hurt', 'down'], SKILL_FRAMES = 8, SKILL_MS = 50;
/** The player walks in eight pictures for each side. Every other pose is the standing one, which exists for each weapon as body, weapon and fingers and faces left. */
const WALK = { frames: 8, ms: 80 }, KINDS = ['kiem', 'dao', 'thuong', 'truong', 'cung', 'quat', 'but'];

/** The folder that dresses a V3 figure: the male player, dressed or plain, or a monster. Nobody else has V4 pictures. */
export const setOf = (art: string) => /(?:^|\|)char-(?:down|left|right|up)-\d$/.test(art) ? 'char' : /^(mob|boss)/.test(art) ? art : undefined;
export const skillSet = (name: string) => 'chieu/' + name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replaceAll('đ', 'd').replaceAll(' ', '-');
/** Every picture of a set, a standing one first: it gives the size. */
export function filesOf(set: string): string[] {
  const count = (name: string, n: number) => Array.from({ length: n }, (_, i) => `${name}-${i}`);
  if (set === 'char') return ['char/khong-body', ...KINDS.flatMap(kind => ['body', 'weapon', 'hand'].map(part => `char/${kind}-${part}`)),
    ...DIRS.flatMap(dir => count(`char/${dir}-walk`, WALK.frames).flatMap(file => dir === 'up' ? file : [file, file + '-hand']))]; // seen from behind, the weapon is behind him
  return set.startsWith('chieu/') ? count(set, SKILL_FRAMES) : MOB_FILES.map(file => `${set}/${file}`);
}

/** The V4 picture for a pose of the V3 figure `art`. A pose that is not drawn yet shows the standing one. `frame` is the step of the V3 clip, `kind` the weapon of the player. */
export function v4File(art: string, pose: Pose, elapsed: number, frame: number, has: (file: string) => boolean, kind = 'khong'): string | undefined {
  const set = setOf(art); if (!set) return undefined;
  if (set !== 'char') { // an ordinary blow has no wind-up of its own: its first step, before the hit leaves, is one
    const files: Partial<Record<Pose, string>> = { walk: frame < 2 ? 'run' : 'idle', charge: 'windup', attack: frame ? 'attack' : 'windup', hurt: 'hurt', death: 'down' };
    return [`${set}/${files[pose]}`, `${set}/idle`].find(has);
  }
  const walk = `char/${/(\w+)-\d$/.exec(art)![1]}-walk-`;
  // A missing step holds the one before it instead of flickering.
  if (pose === 'walk') for (let i = Math.floor(elapsed / WALK.ms) % WALK.frames; i >= 0; i--) if (has(walk + i)) return walk + i;
  return [`char/${kind}-body`, 'char/khong-body'].find(has);
}

/** Effects and worn pieces: a grey shape of them would only hide the fight. The red zone of a boss stays, players must see it. */
const HIDDEN = /^(fx|critfx|chieu\/(?!warn)|trang-suc\/|aura$|artifact-orb$)/;
/** What becomes of a V3 picture: `file` may hold its V4 version. */
export function stand(key: string): { hidden: boolean; file?: string } {
  if (HIDDEN.test(key)) return { hidden: true };
  return { hidden: false, file: setOf(key) || key.startsWith('chieu/') ? undefined : 'map/' + key.replace(/^village\//, '') };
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

function rowsOf(src: Source): Box {
  const canvas = document.createElement('canvas'); canvas.width = src.width; canvas.height = src.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(src, 0, 0);
  return drawnRows(ctx.getImageData(0, 0, src.width, src.height));
}
const FEET = 42; // FOOT of fx.ts
const WHOLE = /^map\/(nen\/|ground)/; // painted for the size they are shown at
const FILL = 1, GROUND = 0x59645f, THING = 0x929d98; // Phaser.TintModes.FILL

export class V4Preview {
  private pics = new Map<string, HTMLImageElement>();
  private asked = new Map<string, Promise<unknown>>(); // sets and single pictures
  private sizes = new Map<string, { stand: Box; lowest: number }>();
  private fits = new Map<string, ReturnType<typeof fitTo>>();
  private has = (file: string) => this.pics.has(file);
  private holds?: Holds; private armed = new Map<Img, InstanceType<Weapons['WeaponView']>>();
  private weapons: Weapons;
  constructor(weapons: Weapons) { this.weapons = weapons; }

  private async fetch(file: string, type: string) {
    const pic = new Image(); pic.src = `v4-test/${file}.${type}`;
    try { await pic.decode(); this.pics.set(file, pic); } catch { /* not there */ }
  }
  /** Fetches and measures the pictures of a set, once. Until they are here the figure is a grey shape. */
  load(set: string): Promise<unknown> {
    const known = this.asked.get(set); if (known) return known;
    const files = filesOf(set), skill = set.startsWith('chieu/');
    const numbers = set === 'char' && fetch('v4-test/char/hold.json').then(async r => { this.holds = await r.json(); }).catch(() => { /* not there: he walks without a weapon */ });
    const done = Promise.all([numbers, ...files.map(file => this.fetch(file, skill ? 'webp' : 'png'))]).then(() => {
      const rows = skill ? [] : files.filter(this.has).map(f => rowsOf(this.pics.get(f)!));
      if (rows.length && rows[0].bottom > rows[0].top) this.sizes.set(set, { stand: rows[0], lowest: Math.max(...rows.map(r => r.bottom)) });
    });
    this.asked.set(set, done);
    return done;
  }
  /** Shows the V4 picture. False: there is none. */
  show(scene: Host, img: Img, art: string, pose: Pose, elapsed: number, frame: number, way: 1 | -1): boolean {
    const set = setOf(art); if (!set) return false;
    void this.load(set);
    const kind = this.weapons.kindOf(art), file = v4File(art, pose, elapsed, frame, this.has, kind), fit = file && this.fitOf(scene, set);
    if (!fit) return false;
    const part = (name: string) => {
      const key = `v4/${name}`, pic = this.pics.get(name);
      if (pic && !scene.textures.exists(key)) this.paint(scene, key, pic, Math.ceil(pic.width * fit.scale), fit.height, fit.scale, Math.abs(img.scaleX) * scene.cameras.main.zoom); // the camera's zoom holds the sharpness of the canvas
      return pic && key;
    };
    const key = part(file)!;
    if (img.texture.key !== key) img.setTexture(key).setOrigin(0.5, fit.originY);
    const step = /-walk-(\d)$/.exec(file)?.[1], dir = /(\w+)-\d$/.exec(art)?.[1] ?? '';
    img.setFlipX(set === 'char' ? !step && way > 0 : way < 0); // monsters are drawn facing right, the standing player left; he walks in a picture for each side
    if (set !== 'char') return true;
    // Breath and the lean into a blow turn and stretch him around his soles.
    const lean = pose === 'attack' ? this.weapons.swing(kind, elapsed).lean * way : 0, high = pose === 'idle' ? 1 + 0.009 * (1 - Math.cos(elapsed / 400)) : 1;
    img.setRotation(lean).setX(FEET * Math.sin(lean)).setScale(img.scaleX, img.scaleX * high); img.y -= FEET * (high - 1);
    if (!this.holds || !img.parentContainer) return true;
    let view = this.armed.get(img);
    if (!view) { this.armed.set(img, view = new this.weapons.WeaponView(scene, img)); img.once('destroy', () => this.armed.delete(img)); }
    const now: Moment = { kind, holds: this.holds, pose, ms: elapsed, dir, step: step ? +step : undefined, flip: (step ? this.weapons.mirrored(dir) : way > 0) ? -1 : 1, scale: fit.scale, row: fit.originY * fit.height / fit.scale,
      part: name => part(`char/${name}`), hand: step ? (dir === 'up' ? undefined : `${dir}-walk-${step}-hand`) : `${kind}-hand` };
    view.set(now);
    return true;
  }
  /** Weapons follow the bodies, which have their places now. Their energy obeys the settings for fewer effects and less motion; that of others is fainter. */
  private arm(scene: World) {
    const now = scene.time.now, off = scene.effects.lean(now, scene.game.loop.actualFps, true), mine = scene.myBody();
    for (const [body, view] of this.armed) if (body.parentContainer?.visible) {
      const { label } = body.parentContainer as Named; // the riders over the village wear his picture and have no name
      if (label) label.y -= view.tall ? 18 : 8; // he is taller than the V3 figure, and the head of a pole taller still; update() puts the name back every frame
      view.sync(scene.reducedMotion.matches ? 0 : now / 1000, off ? 0 : body === mine ? 1 : 0.35);
    }
  }
  /** Plays the frames of a skill where it lands, at full strength to the last one. Those drawn sideways point right. */
  async strike(scene: Host, name: string, x: number, y: number, left: boolean) {
    const set = skillSet(name), files = filesOf(set); await this.load(set); // the first time somebody uses it, it shows a little late
    if (!files.every(this.has)) return;
    const keys = files.map(file => this.whole(scene, file)), img = scene.add.image(x, y, keys[0]).setDepth(15).setFlipX(left);
    keys.forEach((key, i) => scene.time.delayedCall(i * SKILL_MS, () => img.setTexture(key)));
    scene.time.delayedCall(keys.length * SKILL_MS, () => img.destroy());
  }
  /** After every update: whatever still shows a V3 picture gets its V4 version, turns grey or disappears. */
  sweep(scene: World, list: Phaser.GameObjects.GameObject[] = scene.children.list) {
    if (list === scene.children.list) this.arm(scene);
    for (const o of list as (Img & { list?: Phaser.GameObjects.GameObject[] })[]) {
      if (o.list) { this.sweep(scene, o.list); continue; }
      if (o.type !== 'Image') continue;
      const key: string | undefined = o.data?.get('wantKey') ?? o.data?.get('art') ?? (o.texture.key.startsWith('farm/') ? o.texture.key : undefined);
      if (!key || key.startsWith('ui')) continue; // drawn by code (light, shadows, weather), or a sign of the interface
      const { hidden, file } = stand(key);
      if (hidden) { o.setVisible(false); continue; }
      if (file) this.redraw(scene, o, file);
      if (!o.texture.key.startsWith('v4/')) o.setTint(o.depth < -1.5 ? GROUND : THING).setTintMode(FILL);
      else if (o.tintMode === FILL) o.clearTint();
    }
  }
  private redraw(scene: Host, img: Img, file: string) {
    const key = `v4/${file}`; if (img.texture.key === key) return;
    if (!this.asked.has(file)) this.asked.set(file, this.fetch(file, 'webp'));
    const pic = this.pics.get(file); if (!pic) return;
    if (WHOLE.test(file)) this.whole(scene, file);
    else if (img.width <= 2) return; // the V3 picture gives the size and is not here yet
    else if (!scene.textures.exists(key)) this.paint(scene, key, pic, img.width, img.height, img.width / pic.width, Math.min(1, pic.width / img.width));
    img.setTexture(key);
  }
  /** The grounds of the map we left, up to 22 MB each. */
  leave(scene: Host) { for (const file of this.pics.keys()) if (WHOLE.test(file) && scene.textures.exists(`v4/${file}`)) scene.textures.remove(`v4/${file}`); }
  private whole(scene: Host, file: string): string {
    const key = `v4/${file}`; if (!scene.textures.exists(key)) scene.textures.addImage(key, this.pics.get(file)!);
    return key;
  }
  private fitOf(scene: Host, set: string) {
    const known = this.fits.get(set), size = this.sizes.get(set); if (known || !size) return known;
    const v3 = set === 'char' ? 'char-down-1' : set, texKey = scene.resolvedTex.get(v3); // char-*-1 is the V3 player standing (fx.ts)
    if (!texKey) { scene.ensureTexture(v3); return undefined; }
    const src = scene.textures.get(texKey).getSourceImage() as Source, fit = fitTo({ ...rowsOf(src), height: src.height }, size.stand, size.lowest);
    this.fits.set(set, fit);
    return fit;
  }
  /** Painted with as many pixels as the map shows (`drawn`: the image's scale), straight from the original: a larger picture would be shrunk again
   *  through mipmaps, which blurs fine lines. The frame still says it is as large as the V3 one, so nothing else has to know. */
  private paint(scene: Host, key: string, pic: HTMLImageElement, width: number, height: number, scale: number, drawn: number) {
    const side = (n: number) => 2 ** Math.ceil(Math.log2(n * drawn)); // mipmaps, for shadows, need powers of two
    const tex = scene.textures.createCanvas(key, side(width), side(height))!, ctx = tex.context, frame = tex.get();
    ctx.imageSmoothingQuality = 'high';
    ctx.beginPath(); ctx.rect(0, 0, width * drawn, height * drawn); ctx.clip();
    ctx.drawImage(pic, 0, 0, pic.width * scale * drawn, pic.height * scale * drawn);
    tex.refresh(); frame.setSize(width, height);
    frame.u1 = width * drawn / tex.width; frame.v1 = 1 - height * drawn / tex.height;
  }
}
