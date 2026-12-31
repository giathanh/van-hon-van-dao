// Weather over any map. Rain, snow and ash are two scrolling sheets, three in a blizzard, fixed to the camera, so a storm costs a few quads.
import Phaser from 'phaser';
import { isRain, weatherAt, type Weather } from '../server/weather';
import { hourAt } from '../server/world-clock';
import { Transients } from './transient';
import { fixedView } from './view';

type Host = Phaser.Scene & { reducedMotion: MediaQueryList };
/** Pixels per second of each sheet, its size on screen and how strong it is. */
type Sheet = { art: 'rain' | 'snow' | 'gust' | 'ash'; vx: number; vy: number; scale: number; alpha: number };
const SHEETS: Record<Weather, Sheet[]> = {
  quang: [], saobang: [],
  mua: [{ art: 'rain', vx: -150, vy: 900, scale: 1, alpha: 0.5 }, { art: 'rain', vx: -100, vy: 640, scale: 0.7, alpha: 0.32 }],
  giong: [{ art: 'rain', vx: -330, vy: 1250, scale: 1.25, alpha: 0.62 }, { art: 'rain', vx: -260, vy: 980, scale: 0.9, alpha: 0.45 }],
  tuyet: [{ art: 'snow', vx: -24, vy: 62, scale: 1, alpha: 0.85 }, { art: 'snow', vx: -12, vy: 38, scale: 0.6, alpha: 0.65 }],
  baotuyet: [{ art: 'gust', vx: -760, vy: 230, scale: 1.4, alpha: 0.9 }, { art: 'snow', vx: -330, vy: 130, scale: 1.3, alpha: 0.95 }, { art: 'snow', vx: -210, vy: 90, scale: 0.7, alpha: 0.85 }],
  trolua: [{ art: 'ash', vx: 26, vy: -44, scale: 1.5, alpha: 0.95 }, { art: 'ash', vx: 14, vy: -26, scale: 0.9, alpha: 0.8 }],
};
/** Two layers of mist, each a grid of one repeated picture that lies on the map and drifts over it. */
const FOG_LAYERS = [
  { vx: 18, vy: -2, scale: 3.4, alpha: 0.42 },
  { vx: 11, vy: 3, scale: 2.6, alpha: 0.32 },
];
type FogLayer = { s: typeof FOG_LAYERS[number]; x: number; y: number; cols: number; rows: number; imgs: Phaser.GameObjects.Image[] };
/** What the light of the map is multiplied by. Names and HP bars are above the light layer and keep their colour. */
export const WEATHER_TINT: Record<Weather, [number, number, number]> = {
  quang: [1, 1, 1], saobang: [0.86, 0.88, 1], mua: [0.8, 0.86, 0.95], giong: [0.62, 0.68, 0.82], tuyet: [0.94, 0.97, 1], baotuyet: [0.6, 0.71, 0.9], trolua: [0.95, 0.78, 0.7],
};
const DEPTH = 8.2, FOG_DEPTH = 8.1, SIZE = 256; // fog over light (8), under boss warnings (8.2) and names (8.4)
// The fog picture repeats every FOG_STEP texels. Neighbours overlap by FOG_EDGE, where one fades out as the other fades in, so no seam or gap shows.
const FOG_EDGE = 32, FOG_STEP = SIZE - FOG_EDGE, FOG_FLAT = 0.62;
const FOG_MARGIN = 40; // the camera follows the player after update(), so cover a little more than the screen
const FOG_FADE_MS = 6000; // a new spell of weather brings or clears the whole fog over this long
const rnd = Phaser.Math.Between;

const mod = (a: number, n: number) => ((a % n) + n) % n;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Morning mist strength (0-1): thickens from 04:30, peaks at 06:00, clears completely by 08:00. */
export function fogStrength(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h <= 4.5 || h >= 8) return 0;
  return h <= 6 ? smooth((h - 4.5) / 1.5) : smooth((8 - h) / 2);
}
/** Visual-only morning mist for Sương Khẩu (village) on clear mornings, disabled in "lean" effect mode. */
export function morningFog(map: string, weather: Weather, hour: number, lean = false): number {
  if (lean || map !== 'village' || weather !== 'quang') return 0;
  return fogStrength(hour);
}

export class WeatherView {
  now: Weather = 'quang';
  private map = '';
  private sheets: { tile: Phaser.GameObjects.TileSprite; s: Sheet; x: number; y: number }[] = [];
  private fogLayers: FogLayer[] = [];
  /** How strong the fog is now (0-1), and the strength it is fading to. */
  fog = 0; private fogGoal = 0; private fogAt = 0;
  private veil?: Phaser.GameObjects.Rectangle;
  private fleeting = new Transients(); // drops, bolts and stars of the current map
  private nextFlash = 0; private nextStar = 0; private nextDrop = 0;
  private scene: Host;
  // A plain assignment, not a parameter property, so the test can load this file without a build.
  constructor(scene: Host) { this.scene = scene; }

  enter(map: string, ms: number, lean = false) { this.map = map; this.set(weatherAt(map, ms)); this.aimFog(ms, lean); this.fog = this.fogGoal; this.drawFog(); }
  /** The scene removed everything (logout). */
  forget() { this.dropFleeting(); this.clearFog(); this.sheets = []; this.veil = undefined; this.map = ''; this.now = 'quang'; }
  /** Removes every splash, bolt and star with its tween, so none is drawn over the next map. */
  private dropFleeting() { this.fleeting.clear(o => this.scene.tweens.killTweensOf(o)); }
  private clearFog() {
    for (const l of this.fogLayers) for (const img of l.imgs) img.destroy();
    this.fogLayers = []; this.fog = this.fogGoal = 0;
  }
  private aimFog(ms: number, lean: boolean) {
    if (import.meta.env?.VITE_DISABLE_MORNING_FOG === '1' || lean || this.map !== 'village') this.clearFog(); // at once: the player asked for it, or the place is gone
    else this.fogGoal = morningFog(this.map, this.now, hourAt(ms));
  }
  /** Covers the view with each layer. The grid is anchored to the map, so walking passes through the fog instead of carrying it along. */
  private drawFog() {
    if (this.fog <= 0) { if (this.fogLayers.length) { const goal = this.fogGoal; this.clearFog(); this.fogGoal = goal; } return; }
    const { scene } = this, cam = scene.cameras.main, view = fixedView(cam);
    if (!this.fogLayers.length) this.fogLayers = FOG_LAYERS.map(s => ({ s, x: 0, y: 0, cols: 0, rows: 0, imgs: [] }));
    for (const l of this.fogLayers) {
      const sx = l.s.scale, sy = sx * FOG_FLAT, w = FOG_STEP * sx, h = FOG_STEP * sy;
      const cols = Math.ceil((view.width + 2 * FOG_MARGIN) / w) + 1, rows = Math.ceil((view.height + 2 * FOG_MARGIN) / h) + 1;
      if (cols !== l.cols || rows !== l.rows) { // first time, or the window changed size
        for (const img of l.imgs) img.destroy();
        l.cols = cols; l.rows = rows;
        l.imgs = Array.from({ length: cols * rows }, () => scene.add.image(0, 0, this.fogTexture()).setOrigin(0).setDepth(FOG_DEPTH).setScale(sx, sy));
      }
      const left = cam.scrollX + view.x - FOG_MARGIN, top = cam.scrollY + view.y - FOG_MARGIN;
      const x = left - mod(left - l.x, w) - FOG_EDGE * sx, y = top - mod(top - l.y, h) - FOG_EDGE * sy;
      l.imgs.forEach((img, i) => img.setPosition(x + (i % cols) * w, y + Math.floor(i / cols) * h).setAlpha(l.s.alpha * this.fog));
    }
  }
  /** Tweens a short effect, tracking its targets until the tween completes. */
  private fade(targets: Phaser.GameObjects.GameObject[], config: object) {
    for (const o of targets) this.fleeting.add(o);
    this.scene.tweens.add({ targets, ...config, onComplete: () => { for (const o of targets) { this.fleeting.release(o); o.destroy(); } } });
  }
  /** Returns true when the weather changed. */
  tick(ms: number, lean = false) {
    const next = this.map ? weatherAt(this.map, ms) : 'quang';
    const changed = next !== this.now;
    if (changed) this.set(next);
    this.aimFog(ms, lean);
    return changed;
  }
  update(now: number, dt: number) {
    const cam = this.scene.cameras.main, calm = this.scene.reducedMotion.matches, slow = calm ? 0.25 : 1;
    for (const l of this.sheets) { // moves with the map as well, so drops do not stick to the screen while walking
      l.x -= l.s.vx * dt * slow; l.y -= l.s.vy * dt * slow;
      l.tile.setSize(cam.width, cam.height).setTilePosition((l.x + cam.scrollX) / l.s.scale, (l.y + cam.scrollY) / l.s.scale);
    }
    // Timed by the clock, not dt: the login screen passes dt 0 under reduced motion and the fog must still clear for rain.
    const fade = Math.min(100, Math.max(0, now - this.fogAt)) / FOG_FADE_MS; this.fogAt = now;
    this.fog += Math.max(-fade, Math.min(fade, this.fogGoal - this.fog));
    if (!calm) for (const l of this.fogLayers) { l.x += l.s.vx * dt; l.y += l.s.vy * dt; } // still under reduced motion
    this.drawFog();
    if (calm) return;
    if (isRain(this.now) && now > this.nextDrop) { this.nextDrop = now + 60; this.splash(cam); }
    if (this.now === 'giong' && now > this.nextFlash) { this.nextFlash = now + rnd(6000, 14000); this.lightning(cam); }
    if (this.now === 'saobang' && now > this.nextStar) { this.nextStar = now + rnd(500, 2200); this.star(cam); }
  }

  private set(weather: Weather) {
    const { scene } = this, cam = scene.cameras.main;
    this.dropFleeting();
    for (const l of this.sheets) l.tile.destroy();
    this.veil?.destroy(); this.veil = undefined;
    this.now = weather; this.nextFlash = this.scene.time.now + 2500; this.nextStar = 0;
    this.sheets = SHEETS[weather].map(s => ({ s, x: 0, y: 0, tile: scene.add.tileSprite(0, 0, cam.width, cam.height, this.texture(s.art)).setOrigin(0).setScrollFactor(0).setDepth(DEPTH).setTileScale(s.scale).setAlpha(s.alpha) }));
    if (weather === 'baotuyet') this.veil = scene.add.rectangle(0, 0, cam.width * 2, cam.height * 2, 0xe4f0ff, 0.14).setScrollFactor(0).setDepth(DEPTH);
  }
  private texture(art: Sheet['art']) {
    const key = `weather/${art}`, { textures } = this.scene; if (textures.exists(key)) return key;
    const c = textures.createCanvas(key, SIZE, SIZE)!, g = c.context, random = new Phaser.Math.RandomDataGenerator([art]);
    const each = (n: number, draw: (x: number, y: number) => void) => { for (let i = 0; i < n; i++) { const x = random.between(0, SIZE), y = random.between(0, SIZE); for (const dx of [0, -SIZE, SIZE]) for (const dy of [0, -SIZE, SIZE]) draw(x + dx, y + dy); } };
    if (art === 'rain') each(22, (x, y) => { const l = g.createLinearGradient(x, y, x - 4, y + 24); l.addColorStop(0, 'rgba(200,226,255,0)'); l.addColorStop(1, 'rgba(222,238,255,0.9)'); g.strokeStyle = l; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y + 24); g.stroke(); });
    else if (art === 'gust') each(20, (x, y) => { const l = g.createLinearGradient(x, y, x + 30, y - 9); l.addColorStop(0, 'rgba(255,255,255,0.95)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.strokeStyle = l; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30, y - 9); g.stroke(); });
    else each(art === 'snow' ? 34 : 16, (x, y) => { const r = 1 + (Math.abs(x * 7 + y) % 5) * 0.4; g.fillStyle = art === 'snow' ? 'rgba(255,255,255,0.95)' : r > 1.8 ? 'rgba(255,170,70,0.95)' : 'rgba(255,96,40,0.85)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
    c.refresh(); return key;
  }
  /** Soft puffs that repeat every FOG_STEP texels, fading in and out over FOG_EDGE at the borders. */
  private fogTexture() {
    const key = 'weather/fog', { textures } = this.scene; if (textures.exists(key)) return key;
    const c = textures.createCanvas(key, SIZE, SIZE)!, g = c.context, random = new Phaser.Math.RandomDataGenerator(['fog']);
    const img = g.createImageData(SIZE, SIZE), { data } = img;
    const puffs = Array.from({ length: 16 }, () => ({ cx: random.between(0, FOG_STEP - 1), cy: random.between(0, FOG_STEP - 1), rx: random.between(48, 86), ry: random.between(24, 46), amp: 0.34 + random.frac() * 0.24 }));
    const gap = (a: number, b: number) => { const d = mod(a - b, FOG_STEP); return Math.min(d, FOG_STEP - d); };
    const edge = (v: number) => smooth(Math.min(1, (v + 0.5) / FOG_EDGE, (SIZE - v - 0.5) / FOG_EDGE));
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      let clear = 1;
      for (const p of puffs) {
        const d = (gap(x, p.cx) / p.rx) ** 2 + (gap(y, p.cy) / p.ry) ** 2;
        if (d < 1) clear *= 1 - p.amp * (1 - d) ** 2;
      }
      data.set([232, 241, 246, Math.round((1 - clear) * edge(x) * edge(y) * 255)], (y * SIZE + x) * 4);
    }
    g.putImageData(img, 0, 0); c.refresh(); return key;
  }
  private splash(cam: Phaser.Cameras.Scene2D.Camera) {
    const view = fixedView(cam);
    const ring = this.scene.add.ellipse(cam.scrollX + view.x + rnd(0, view.width), cam.scrollY + view.y + rnd(0, view.height), 7, 3).setStrokeStyle(1, 0xdcefff, 0.7).setDepth(-1);
    this.fade([ring], { scale: 2.4, alpha: 0, duration: 380 });
  }
  /** One soft swell of light, not a strobe. */
  private lightning(cam: Phaser.Cameras.Scene2D.Camera) {
    const view = fixedView(cam), x = view.x + rnd(80, view.width - 80), g = this.scene.add.graphics().setScrollFactor(0).setDepth(DEPTH).setBlendMode(Phaser.BlendModes.ADD);
    const points = [new Phaser.Math.Vector2(x, view.y)]; while (points.at(-1)!.y < view.y + view.height * 0.42) { const p = points.at(-1)!; points.push(new Phaser.Math.Vector2(p.x + rnd(-34, 34), p.y + rnd(26, 52))); }
    for (const [w, c, a] of [[9, 0x6f8cff, 0.22], [2.5, 0xe8f0ff, 0.95]]) g.lineStyle(w, c, a).strokePoints(points);
    const glow = this.scene.add.rectangle(0, 0, cam.width * 2, cam.height * 2, 0xbfd0ff, 0.14).setScrollFactor(0).setDepth(DEPTH);
    this.fade([g, glow], { alpha: 0, duration: 520, ease: 'Quad.In' });
  }
  private star(cam: Phaser.Cameras.Scene2D.Camera) {
    const view = fixedView(cam), x = view.x + rnd(view.width * 0.2, view.width * 1.1), y = view.y + rnd(-40, view.height * 0.35), length = rnd(90, 190), g = this.scene.add.graphics({ x, y }).setScrollFactor(0).setDepth(DEPTH).setBlendMode(Phaser.BlendModes.ADD);
    g.fillGradientStyle(0xffffff, 0x9fc4ff, 0xffffff, 0x9fc4ff, 0.95, 0, 0.95, 0).fillRect(0, -1.2, length, 2.4).fillStyle(0xffffff, 1).fillCircle(0, 0, 2.6).fillStyle(0xbfe0ff, 0.35).fillCircle(0, 0, 7).setRotation(-0.5);
    this.fleeting.add(g);
    this.scene.tweens.add({ targets: g, x: x - 520, y: y + 284, duration: 1100, ease: 'Quad.In' });
    this.scene.tweens.add({ targets: g, alpha: 0, delay: 700, duration: 400, onComplete: () => { this.fleeting.release(g); g.destroy(); } });
  }
}
