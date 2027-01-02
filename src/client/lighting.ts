// Day, night and shadows drawn over any map. The still parts are two small canvases redrawn once a minute:
//   shadows   every piece of scenery sheared along the ground, one flat layer so overlapping shadows do not add up
//   light     ambient colour plus lamps, multiplied over the map (names and skill effects sit above it)
// Only the shadows of players and monsters follow their figures every frame.
import Phaser from 'phaser';
import { seasonAt } from '../server/rules';
import { hourAt } from '../server/world-clock';
import { mapSize } from '../server/map-size';
import { HOUSES } from '../server/village-life';
import type { Ambient } from './motion';
import { IDLE_TWEEN } from './offscreen';
import { daylight, lampsOf, shearAsRotations, type Daylight } from './daylight';

const VILLAGE = mapSize('village');
const SHADOW_DEPTH = -1.5, LIGHT_DEPTH = 8, GLOW_DEPTH = 8.1; // names are at 8.5
const CONTACT_W = 200; // width of the soft contact shadow at scale 1; figures are 246 px high
const SHADOWS = 'light/shadows', LIGHT = 'light/map', GLOW = 'light/glow', CONTACT = 'light/contact';
// Before the V4 sweep, legacy frames may still be supplying dimensions only.
const castsShadow = (o: Img) => /^(v4|farm)\//.test(o.texture.key);
const SHADE = 0x0b1420;
const css = (c: number, a = 1) => `rgba(${c >> 16 & 255},${c >> 8 & 255},${c & 255},${a})`;

type Host = Phaser.Scene & { worldObjects: Phaser.GameObjects.GameObject[]; reducedMotion: MediaQueryList; ambient: Ambient<object, Phaser.Tweens.Tween> };
type Img = Phaser.GameObjects.Image;
type Lit = { x: number; y: number; reach: number; colour: number; on: boolean };
/** `lift`: height above the ground while flying. `weight`: 1 = stands firmly, 0 = nothing left that touches the ground. */
export type Actor = { body: Img; x: number; feet: number; visible: boolean; lift?: number; weight?: number; plain?: boolean /* only the dark spot under the feet */ };
export type Pond = [x: number, y: number, a: number, b: number];

export class WorldLighting {
  now: Daylight = daylight(12, 'Xuân');
  private lamps: Lit[] = [];
  private glows: Img[] = [];
  private nightOnly: { o: Phaser.GameObjects.Components.AlphaSingle & Phaser.GameObjects.GameObject; alpha: number }[] = [];
  private shadowImg!: Img; private lightImg!: Img; private aura!: Img;
  private actors = new Map<object, { box: Phaser.GameObjects.Container; img: Img; contact: Img }>();
  private drawn = '';
  /** What the weather does to the light of the map. */
  tint: [number, number, number] = [1, 1, 1];
  /** Houses with somebody home. Undefined: every lamp of the map burns at night. */
  awake?: Set<string>;
  constructor(private scene: Host) {}
  private burns(o: Img) { const key = o.texture.key.replace(/^(v4\/map\/|village\/)|~hd$/g, ''); return !this.awake || !Object.hasOwn(HOUSES, key) || this.awake.has(key); }

  /** Runs again after a logout, which empties the scene but keeps its textures. */
  create() {
    const { scene } = this, { textures } = scene;
    this.actors.clear(); this.lamps = []; this.glows = []; this.nightOnly = []; this.drawn = '';
    if (!textures.exists(GLOW)) this.makeTextures();
    this.shadowImg = scene.add.image(0, 0, SHADOWS).setOrigin(0).setDepth(SHADOW_DEPTH);
    this.lightImg = scene.add.image(0, 0, LIGHT).setOrigin(0).setDepth(LIGHT_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.aura = this.glow(0, 0, 230, 0x9fb8ff).setDepth(GLOW_DEPTH); // keeps our own character readable at night
  }
  private makeTextures() {
    const { textures } = this.scene;
    textures.createCanvas(SHADOWS, 1, 1);
    textures.createCanvas(LIGHT, 1, 1);
    for (const [key, at, strength] of [[GLOW, 0.25, 0.45], [CONTACT, 0.5, 0.75]] as const) { // the contact shadow stays dark further out, so the feet do not hide it
      const disc = textures.createCanvas(key, 128, 128)!, ctx = disc.context, g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(at, `rgba(255,255,255,${strength})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128); disc.refresh();
    }
  }
  /** After a map was drawn. Its objects are destroyed together with the map, so nothing is cleaned up here. */
  enter(map: string, ms: number, pond?: Pond) {
    const { width, height } = mapSize(map);
    // Downsample the large town so both layers stay smaller than the viewport.
    const fit = (image: Img, scale: number) => {
      (image.texture as Phaser.Textures.CanvasTexture).setSize(Math.ceil(width / scale), Math.ceil(height / scale));
      image.setSizeToFrame().setScale(scale);
    };
    fit(this.shadowImg, map === 'village' ? 4 : 3);
    fit(this.lightImg, map === 'village' ? 4 : 2);
    this.glows = []; this.nightOnly = []; this.drawn = '';
    if (pond) this.shine(pond);
    this.tick(ms);
  }
  /** Once a second, at world time `ms`. Redraws only when the minute, the weather or the lit houses changed or more scenery art has arrived. */
  tick(ms: number) {
    const hour = Math.floor(hourAt(ms) * 60) / 60, season = seasonAt(ms);
    const still = (this.scene.worldObjects as Img[]).filter(o => ['cover', 'light'].some(k => o.getData?.(k)) && castsShadow(o));
    const state = `${hour.toFixed(3)}|${season}|${this.tint}|${this.awake && [...this.awake].sort()}|${still.length}|${still.reduce((n, o) => n + (o.texture.key.endsWith('~hd') ? 1 : 0), 0)}`;
    if (state === this.drawn) return;
    this.drawn = state; this.now = daylight(hour, season);
    this.drawShadows(still); this.findLamps(still); this.drawLight(still);
    for (const { o, alpha } of this.nightOnly) o.setAlpha(alpha * this.now.lamp);
  }
  /** Every frame: two shadows for each figure, one thrown by the sun or moon and a small dark one where it touches the ground, and the soft light around `self`. */
  follow(actors: Map<object, Actor>, self?: { x: number; y: number }) {
    const { x, y, alpha } = this.now.shadow, m = shearAsRotations(x, y);
    for (const [id, a] of actors) {
      let s = this.actors.get(id);
      if (!s) {
        const img = this.scene.add.image(0, 0, a.body.texture.key).setTint(SHADE).setTintMode(Phaser.TintModes.FILL);
        s = { img, box: this.scene.add.container(0, 0, [img]).setBlendMode(Phaser.BlendModes.NORMAL).setDepth(SHADOW_DEPTH), contact: this.scene.add.image(0, 0, CONTACT).setTint(SHADE).setDepth(SHADOW_DEPTH) };
        this.actors.set(id, s);
      }
      if (s.img.texture !== a.body.texture) s.img.setTexture(a.body.texture.key);
      s.img.setOrigin(0.5, 1).setScale(Math.abs(a.body.scaleX), a.body.scaleY).setFlipX(a.body.flipX).setRotation(m.inner);
      const { lift = 0, weight = 1 } = a, shown = a.visible && castsShadow(a.body), wide = a.body.scaleY * CONTACT_W;
      s.box.setPosition(a.x + x * lift, a.feet - y * lift).setRotation(m.outer).setScale(m.sx, m.sy).setAlpha(alpha * a.body.alpha).setVisible(shown && !a.plain);
      s.contact.setPosition(a.x, a.feet - 3).setDisplaySize(wide, wide * 0.36).setAlpha(0.6 * weight * a.body.alpha).setVisible(shown);
    }
    for (const [id, s] of this.actors) if (!actors.has(id)) { s.box.destroy(); s.contact.destroy(); this.actors.delete(id); }
    if (self) this.aura.setVisible(true).setPosition(self.x, self.y).setAlpha(0.2 * this.now.lamp);
    else this.aura.setVisible(false);
  }

  private glow(x: number, y: number, size: number, colour: number) {
    return this.scene.add.image(x, y, GLOW).setDisplaySize(size, size).setTint(colour).setBlendMode(Phaser.BlendModes.ADD);
  }
  /** Art that can be painted on a 2D canvas; textures generated on the GPU cannot. */
  private source(o: Img) {
    const src = o.texture.getSourceImage();
    return src instanceof HTMLImageElement || src instanceof HTMLCanvasElement ? src : undefined;
  }
  private drawShadows(still: Img[]) {
    const tex = this.shadowImg.texture as Phaser.Textures.CanvasTexture, ctx = tex.context, k = 1 / this.shadowImg.scaleX;
    const { x, y, alpha } = this.now.shadow;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, tex.width, tex.height);
    for (const o of still) {
      const src = this.source(o); if (!src || o.getData('flat') || o.getData('light')) continue;
      const w = o.displayWidth, h = o.displayHeight, feet = o.y + h * (1 - o.originY) - (o.getData('cover') ? 6 : 0);
      ctx.setTransform(o.flipX ? -k : k, 0, -x * k, y * k, o.x * k, feet * k);
      ctx.drawImage(src, -w / 2, -h, w, h);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = css(SHADE); ctx.fillRect(0, 0, tex.width, tex.height);
    tex.refresh(); this.shadowImg.setAlpha(alpha);
  }
  private findLamps(still: Img[]) {
    this.lamps = still.flatMap(o => lampsOf(o.texture.key).map(([x, y, reach, colour]) =>
      ({ on: this.burns(o), x: o.x + (o.flipX ? 0.5 - x : x - 0.5) * o.displayWidth, y: o.y + (y - o.originY) * o.displayHeight, reach, colour })));
    const { scene } = this;
    for (const l of this.lamps.slice(this.glows.length)) {
      const g = this.glow(l.x, l.y, l.reach * 0.9, l.colour).setDepth(GLOW_DEPTH);
      this.glows.push(g); scene.worldObjects.push(g);
      g.setData(IDLE_TWEEN, scene.ambient.add({ targets: g, scale: g.scale * 1.12, duration: 900 + this.glows.length * 137 % 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' }));
    }
    this.glows.forEach((g, i) => {
      const l = this.lamps[i]; g.setVisible(!!l);
      if (!l) return; // art that arrived late may have fewer lamps than what it replaced
      g.setPosition(l.x, l.y).setTint(l.colour).setAlpha(l.on ? 0.5 * this.now.lamp : 0);
    });
  }
  private drawLight(still: Img[]) {
    const tex = this.lightImg.texture as Phaser.Textures.CanvasTexture, ctx = tex.context, k = 1 / this.lightImg.scaleX;
    const { lamp } = this.now, [r, g, b] = this.now.ambient.map((c, i) => Math.round(c * this.tint[i]));
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.fillRect(0, 0, tex.width, tex.height);
    if (lamp > 0) {
      ctx.setTransform(k, 0, 0, k, 0, 0); ctx.globalCompositeOperation = 'lighter';
      for (const l of this.lamps) if (l.on) { // a pool on the ground, flattened like everything seen from this angle
        ctx.save(); ctx.translate(l.x, l.y + l.reach * 0.2); ctx.scale(1, 0.8);
        const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, l.reach);
        pool.addColorStop(0, css(l.colour, 0.75 * lamp)); pool.addColorStop(0.45, css(l.colour, 0.3 * lamp)); pool.addColorStop(1, css(l.colour, 0));
        ctx.fillStyle = pool; ctx.fillRect(-l.reach, -l.reach, l.reach * 2, l.reach * 2); ctx.restore();
      }
      for (const o of still) if (this.burns(o)) this.lightWindows(ctx, o, lamp);
    }
    tex.refresh();
  }
  private masks = new Map<string, HTMLCanvasElement>();
  /** Painted flames, paper lanterns and lit windows keep their full colour in the dark. */
  private lightWindows(ctx: CanvasRenderingContext2D, o: Img, alpha: number) {
    const key = o.texture.key, lamps = lampsOf(key), src = this.source(o); if (!lamps.length || !src) return;
    let mask = this.masks.get(key);
    if (!mask) {
      mask = document.createElement('canvas'); mask.width = src.width; mask.height = src.height;
      const m = mask.getContext('2d', { willReadFrequently: true })!; m.drawImage(src, 0, 0);
      const px = m.getImageData(0, 0, mask.width, mask.height), d = px.data;
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]], x = i / 4 % mask.width / mask.width, y = Math.floor(i / 4 / mask.width) / mask.height;
        const lit = r > 190 && r - b > 85 && g > 45 && lamps.some(([lx, ly]) => Math.abs(x - lx) < 0.2 && Math.abs(y - ly) < 0.17);
        d[i] = 255; d[i + 1] = 238; d[i + 2] = 205; d[i + 3] = lit ? 255 : 0;
      }
      m.putImageData(px, 0, 0); this.masks.set(key, mask);
    }
    ctx.save(); ctx.translate(o.x, o.y); if (o.flipX) ctx.scale(-1, 1);
    ctx.globalAlpha = alpha; ctx.drawImage(mask, -o.displayWidth / 2, -o.displayHeight * o.originY, o.displayWidth, o.displayHeight); ctx.restore();
  }
  /** Fireflies over the grass, and moonlight broken by ripples on the water. */
  private shine([px, py, a, b]: Pond) {
    const { scene } = this, rnd = Phaser.Math.Between;
    const add = (o: Img, alpha: number) => { this.nightOnly.push({ o, alpha }); scene.worldObjects.push(o); return o; };
    add(this.glow(px - 40, py - 20, 10, 0xbfd8ff).setDisplaySize(a * 1.3, b).setDepth(-1.4), 0.75);
    for (let i = 0; i < 16; i++) {
      const t = i * 2.399, r = Math.sqrt((i + 0.5) / 16) * 0.82;
      const streak = this.glow(px + Math.cos(t) * a * r, py + Math.sin(t) * b * r, 10, i % 4 ? 0xcfe4ff : 0xffb060).setDisplaySize(44 + i % 5 * 12, 9).setDepth(-1.3);
      add(streak, 1);
      streak.setData(IDLE_TWEEN, scene.ambient.add({ targets: streak, x: streak.x + 12, scaleX: streak.scaleX * 0.35, duration: 1300 + i * 90, yoyo: true, repeat: -1, ease: 'Sine.InOut' }));
    }
    for (let i = 0; i < 34; i++) {
      const fly = this.glow(rnd(130, VILLAGE.width - 130), rnd(230, VILLAGE.height - 90), 15, 0xffe35a).setDepth(GLOW_DEPTH);
      add(fly, 1);
      fly.setData(IDLE_TWEEN, scene.ambient.add({ targets: fly, x: fly.x + rnd(-70, 70), y: fly.y + rnd(-50, 30), scale: fly.scale * 0.25, duration: rnd(1800, 3600), yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: rnd(0, 1500) }));
    }
  }
}
