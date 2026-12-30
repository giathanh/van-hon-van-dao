// The farm map: ground, plots, pens and animals, and what the player can do where they stand.
import Phaser from 'phaser';
import { ANIMALS, CROPS, FERTILIZE_COST, PENS, PEN_SIZE, PLOTS, animalSellValue, beastStage, cropStage, expandCost } from '../server/farm-rules';
import layout from './farm.json';
import { FARM_ART, ITEM_ART } from './farm-art';
import { BUBBLE_DEPTH, FOOT, depthAt } from './fx';
import type { Ambient } from './motion';
import { call } from './panel';
import { FarmSync, type FarmAnswer } from './farm-sync';

export type FarmAction = { label: string; path: string; body: Record<string, unknown> };
/** `primary` is what F does; without it `text` only informs. */
export type FarmSpot = { text: string; primary?: FarmAction; choices: FarmAction[] };
type Host = Phaser.Scene & {
  worldObjects: Phaser.GameObjects.GameObject[];
  ambient: Ambient<object, Phaser.Tweens.Tween>;
  lazyImg(x: number, y: number, key: string): Phaser.GameObjects.Image;
  ensureTexture(key: string, cb?: (texKey: string) => void): void;
};
type Beast = { body: Phaser.GameObjects.Image; at: { x: number; y: number }; step(beat: number): void };
type View = { look: string; objects: Phaser.GameObjects.GameObject[]; beast?: Beast };

const GROUND = 'nen/nongtrai';
// All pictures come from pixel-art/nong-trai/build.py: one drawn pixel is 2x2 on the map, so nothing here is scaled, turned or placed on an odd coordinate.
const even = (v: number) => Math.round(v / 2) * 2;
const BEAT = 130, FRAMES = 8; // ms per step; a strip holds 2 frames standing, 4 walking, 2 eating
const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export class FarmView {
  private sync = new FarmSync();
  private get farm() { return this.sync.farm; }
  private seed = Object.keys(CROPS)[0];
  private views = new Map<string, View>();
  private visit = 0; // grows on every map change, so a late answer cannot draw on another map
  private ready = false;
  private pulse = { t: 0 }; // what the beat of all pictures hangs on
  constructor(private scene: Host) {}

  private now() { return Date.now() + this.sync.skew; }
  /** The farm of this visit stands on the map. */
  get built() { return this.ready; }
  leave() {
    this.scene.tweens?.killTweensOf(this.pulse); // the scene has none before it starts
    this.visit++; this.ready = false; this.sync.invalidate();
    for (const key of [...this.views.keys()]) this.drop(key);
  }
  /** Another player may come next: their farm is not this one. */
  forget() { this.leave(); this.sync.reset(); this.seed = Object.keys(CROPS)[0]; }
  async enter() {
    this.leave();
    const visit = this.visit, { scene } = this;
    await Promise.all([
      this.loadArt(),
      this.farm ? undefined : this.refresh(),
    ]);
    if (visit !== this.visit) return;
    scene.worldObjects.push(scene.lazyImg(0, 0, GROUND).setOrigin(0).setScale(2).setDepth(-3));
    scene.ensureTexture(GROUND, key => scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST));
    const trees: { img: Phaser.GameObjects.Image; art: string; phase: number }[] = [];
    for (const [key, x, footY] of layout.scenery as [string, number, number, number][]) {
      const art = key.slice('farm/'.length), img = this.cover(art, x, footY);
      if (FARM_ART[art + '-gio']) trees.push({ img, art: key, phase: Math.round(x * 0.03 + footY * 0.02) });
    }
    for (const [name, pen] of Object.entries(PENS)) this.fence(name, pen);
    for (const [art, x, footY] of layout.pixel as [string, number, number][]) if (art.startsWith('hoa-')) this.prop(art, x, footY); else this.cover(art, x, footY);
    let beat = 0;
    scene.ambient.add({ targets: this.pulse, t: { from: 0, to: 1 }, duration: BEAT, repeat: -1, onRepeat: () => { // reduced motion holds it, and everything stands still
      beat++;
      for (const v of this.views.values()) v.beast?.step(beat);
      if (beat % 4 === 0) for (const { img, art, phase } of trees) if (img.active) img.setTexture((beat / 4 + phase) % 7 < 2 ? art + '-gio' : art); // a gust that crosses the farm
      if (this.host?.visible && this.host.active && beat % 4 === 0) this.host.setTexture(beat % 8 ? 'farm/laonong' : 'farm/laonong-2');
    } });
    this.ready = true;
    this.draw();
  }
  private async refresh() {
    try { if (await this.sync.refresh(() => call('GET', '/farm'))) this.draw(); } catch { /* tick() asks again */ }
  }
  private nextTry = 0;
  /** Takes the farm out of any API answer that carries it. */
  apply(data: FarmAnswer) {
    if (this.sync.apply(data)) this.draw();
  }
  /** Once a second: crops ripen and animals finish without any message from the server. */
  tick() {
    if (!this.ready) return;
    if (!this.farm) { if (Date.now() > this.nextTry) { this.nextTry = Date.now() + 5000; void this.refresh(); } return; }
    this.draw();
  }
  private async loadArt() {
    const { textures } = this.scene;
    await Promise.all(Object.entries(FARM_ART).map(async ([name, url]) => {
      const key = 'farm/' + name;
      if (textures.exists(key)) return;
      const img = new Image(); img.src = url;
      try { await img.decode(); } catch { return; }
      if (!textures.exists(key)) textures.addImage(key, img);
      const texture = textures.get(key);
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      if (name.endsWith('-khung')) for (let i = 0, w = img.width / FRAMES; i < FRAMES; i++) texture.add(i, 0, i * w, 0, w, img.height);
    }));
  }

  // ---- the farmer, fences and props ----
  private host?: Phaser.GameObjects.Image;
  /** Lão Nông in the style of his farm; main.ts keeps his name and talk. Hidden until his picture is there. */
  farmer(x: number, y: number) {
    const img = this.host = this.scene.add.image(x, y, '__DEFAULT').setVisible(false);
    void this.loadArt().then(() => { if (img.active && this.scene.textures.exists('farm/laonong')) img.setTexture('farm/laonong').setVisible(true).setData('shadow', true); });
    return img;
  }
  private prop(art: string, x: number, footY: number, depth = depthAt(footY - FOOT)) {
    const img = this.scene.add.image(x, even(footY) + 2, 'farm/' + art).setOrigin(0.5, 1).setDepth(depth);
    img.x = even(x - img.width / 2) + img.width / 2; // the left edge, not the middle, has to be even
    this.scene.worldObjects.push(img);
    return img;
  }
  /** A prop with a shadow by the hour; it fades while the player stands behind it. */
  private cover(art: string, x: number, footY: number) { return this.prop(art, x, footY).setData({ cover: true, art: 'farm/' + art }); }
  private fence(name: string, pen: { x: number; y: number; w: number; h: number }) {
    const { scene } = this, left = even(pen.x - pen.w / 2), right = even(pen.x + pen.w / 2), top = even(pen.y - pen.h / 2), bottom = even(pen.y + pen.h / 2), gate = even(pen.x);
    let n = 0;
    const post = (x: number, y: number) => this.prop(n++ % 5 === 2 ? 'coc-day' : 'coc', x, y, depthAt(y - FOOT) + 0.0002);
    const rail = (x: number, y: number, w: number, h: number, art: string, depth: number) =>
      scene.worldObjects.push(scene.add.tileSprite(x, y, w, h, 'farm/' + art).setOrigin(0).setDepth(depth));
    const run = (from: number, to: number, y: number) => {
      for (const up of [36, 18]) rail(from, y - up, to - from, 10, 'thanh', depthAt(y - FOOT));
      const gaps = Math.round((to - from) / 38);
      for (let i = 0; i <= gaps; i++) post(from + (to - from) * i / gaps, y);
    };
    // Seen from above, the rails of a side fence run away from the viewer, so they have their own picture; posts stand far enough apart to show them.
    const steps = Math.round(pen.h / 63), rows = Array.from({ length: steps + 1 }, (_, i) => even(top + (bottom - top) * i / steps));
    for (const x of [left, right]) for (let i = 0; i < steps; i++) {
      rail(x - 8, rows[i] - 24, 16, rows[i + 1] - rows[i], 'thanh-doc', depthAt(rows[i] - FOOT) + 0.0001);
      if (i < steps - 1) post(x, rows[i + 1]);
    }
    run(left, gate - 48, top); run(gate + 48, right, top); run(left, right, bottom);
    for (const side of [-48, 48]) this.prop('tru', gate + side, top, depthAt(top - FOOT) + 0.0004);
    this.prop('bien', left + 46, top - 36, depthAt(top - FOOT) + 0.0003);
    scene.worldObjects.push(scene.add.text(left + 45, top - 50, 'Chuồng ' + name, { fontFamily: '"Alegreya Sans"', fontStyle: '500', fontSize: '17px', color: '#ffe9a8', stroke: '#2b1a10', strokeThickness: 3 }).setOrigin(0.5).setDepth(8.5));
  }

  // ---- plots and animals: each slot is rebuilt only when its look changes ----
  private drop(key: string) {
    const view = this.views.get(key);
    if (view?.beast) this.scene.tweens.killTweensOf(view.beast.at);
    for (const o of view?.objects ?? []) o.destroy();
    this.views.delete(key);
  }
  private show(key: string, look: string, build: (old?: Beast) => Omit<View, 'look'>) {
    const old = this.views.get(key);
    if (old?.look === look) return;
    const made = build(old?.beast); // before the old objects go, so an animal keeps its place
    this.drop(key);
    this.views.set(key, { look, ...made });
  }
  private draw() {
    if (!this.ready || !this.farm) return;
    const { scene, farm } = this, now = this.now();
    PLOTS.forEach(({ x, y }, i) => {
      const open = i < farm.plots.length, plot = farm.plots[i];
      const stage = plot && cropStage(plot, now), art = plot && (stage === 'mam' ? 'mam' : `${CROPS[plot.crop].art}-${stage}`);
      const care = plot ? `${plot.watered ? 'w' : ''}${plot.fertilized ? 'f' : ''}` : '';
      this.show('plot' + i, open ? `${art ?? 'empty'}:${care}` : 'wild', () => {
        const add = (key: string, dx: number, dy: number, depth: number) => objects.push(scene.add.image(x + dx, y + dy, 'farm/' + key).setDepth(depth));
        const objects: Phaser.GameObjects.GameObject[] = [], front = depthAt(y + 20 - FOOT) + 0.01;
        add(!open ? 'o-hoang' : plot?.watered ? 'soil-uot' : 'soil', 0, 0, -2);
        if (art) objects.push(scene.add.image(x, y + (plot!.crop === 'Bắp' ? 48 : 46), 'farm/' + art).setOrigin(0.5, 1).setDepth(depthAt(y + 18 - FOOT)));
        if (plot?.watered) add('dau-nuoc', -46, -34, front);
        if (plot?.fertilized) add('dau-phan', 46, -34, front);
        return { objects };
      });
    });
    for (const [name, kind] of Object.entries(ANIMALS)) {
      const pen = farm.animals[name] ?? [];
      for (let i = 0; i < PEN_SIZE; i++) {
        const key = name + i;
        if (!pen[i]) { this.drop(key); continue; }
        const stage = beastStage(pen[i], now, kind);
        const art = stage === 'gia' ? kind.art + '-gia' : kind.art;
        this.show(key, stage, old => this.animal(name, art, i, stage === 'doi' ? kind.feed : stage === 'xong' ? kind.product : '', stage === 'an', old));
      }
    }
  }
  private animal(name: string, art: string, slot: number, wants: string, eats: boolean, old?: Beast): Omit<View, 'look'> {
    const { scene } = this, pen = PENS[name];
    const spot = () => ({ x: pen.x + (Math.random() - 0.5) * (pen.w - 110), y: pen.y + 6 + Math.random() * (pen.h / 2 - 26) - (slot === 0 ? 34 : 0) });
    const at = old ? { ...old.at } : { x: pen.x + (slot - 1) * 84, y: pen.y + 34 + (slot % 2) * 22 }; // where it really is; the picture stands on the nearest even pixel
    const body = scene.add.image(0, 0, `farm/${art}-khung`, 0).setOrigin(0.5, 1).setFlipX(old?.body.flipX ?? slot === 2);
    const shadow = scene.add.image(0, 0, 'farm/bong-' + ANIMALS[name].art).setOrigin(0.5, 1).setAlpha(0.34);
    const objects: Phaser.GameObjects.GameObject[] = [shadow, body];
    let bubble: Phaser.GameObjects.Container | undefined;
    if (wants) { // what it is hungry for, or what it has to give
      const has = wants === ANIMALS[name].product;
      bubble = scene.add.container(0, 0, [scene.add.image(0, 0, has ? 'farm/bong-xong' : 'farm/bong-doi').setOrigin(0.5, 1), scene.add.image(0, -34, 'farm/' + ITEM_ART[wants])]);
      objects.push(bubble);
    }
    const follow = () => {
      const x = even(at.x), y = even(at.y), d = depthAt(y - FOOT);
      shadow.setPosition(x, y).setDepth(d - 0.0001);
      body.setPosition(x, y).setDepth(d);
      bubble?.setPosition(x, y - body.height + 2).setDepth(BUBBLE_DEPTH);
    };
    let walking = false;
    const step = (beat: number) => {
      const t = beat + slot * 5; // out of step with each other
      body.setFrame(walking ? 2 + t % 4 : eats && t % 40 < 28 ? 6 + (t >> 1) % 2 : (t >> 2) % 2);
    };
    const stroll = () => {
      if (!body.active) return;
      const to = spot(), far = Math.hypot(to.x - at.x, to.y - at.y);
      scene.ambient.add({ targets: at, x: to.x, y: to.y, duration: far * 32, delay: 1200 + Math.random() * 4200, onStart: () => { walking = true; if (body.active) body.setFlipX(to.x < at.x); }, onUpdate: () => { if (body.active) follow(); }, onComplete: () => { walking = false; stroll(); } });
    };
    follow(); stroll();
    return { objects, beast: { body, at, step } };
  }

  // ---- what can be done here ----
  spot(x: number, y: number): FarmSpot | undefined {
    const { farm } = this, feet = y + FOOT, now = this.now();
    if (!this.ready || !farm) return undefined;
    const i = PLOTS.findIndex(p => Math.abs(p.x - x) <= 65 && Math.abs(p.y - feet) <= 50);
    if (i >= farm.plots.length) {
      const label = `Khai hoang ô thứ ${farm.plots.length + 1} (${expandCost(farm.plots.length)} LT)`;
      return { text: label, primary: { label, path: '/farm/expand', body: {} }, choices: [] };
    }
    if (i >= 0) {
      const plot = farm.plots[i];
      if (!plot) {
        const sow = (crop: string): FarmAction => ({ label: `${crop} · ${CROPS[crop].seed} LT`, path: '/farm/plant', body: { crop, plot: i } });
        return { text: `Gieo ${this.seed} (${CROPS[this.seed].seed} LT)`, primary: sow(this.seed), choices: Object.keys(CROPS).map(sow) };
      }
      if (cropStage(plot, now) !== 'chin') {
        const choices: FarmAction[] = [];
        if (!plot.watered) choices.push({ label: 'Tưới nước (-30% giờ)', path: '/farm/water', body: { plot: i } });
        if (!plot.fertilized) choices.push({ label: `Bón phân (${FERTILIZE_COST} LT, +1 sản lượng)`, path: '/farm/fertilize', body: { plot: i } });
        const tags = [plot.watered ? 'đã tưới' : '', plot.fertilized ? 'đã bón' : ''].filter(Boolean).join(', ');
        const info = `${plot.crop} chín sau ${clock(plot.readyAt - now)}${tags ? ` (${tags})` : ''}`;
        if (!choices.length) return { text: info, choices: [] };
        return { text: `${info} · ${choices[0].label}`, primary: choices[0], choices: choices.slice(1) };
      }
      const label = `Thu hoạch ${plot.crop}`;
      return { text: label, primary: { label, path: '/farm/harvest', body: { plot: i } }, choices: [] };
    }
    const at = Object.entries(PENS).find(([, p]) => Math.abs(p.x - x) <= p.w / 2 + 20 && Math.abs(p.y - feet) <= p.h / 2 + 30);
    if (!at) return undefined;
    const name = at[0], kind = ANIMALS[name], pen = farm.animals[name] ?? [], count = (s: string) => pen.filter(b => beastStage(b, now, kind) === s).length;
    const body = { animal: name }, choices: FarmAction[] = [];
    if (count('xong')) {
      const verb = name === 'Bò' ? 'Vắt' : name === 'Gà' ? 'Lấy' : 'Thu';
      choices.push({ label: `${verb} ${count('xong') * kind.yield} ${kind.product}`, path: '/farm/animal/collect', body });
    }
    if (count('doi')) choices.push({ label: `Cho ăn (${kind.feedAmount} ${kind.feed} mỗi con)`, path: '/farm/animal/feed', body });
    const useful = choices[0];
    // F never buys or sells: pressing it once more after feeding/collecting must not lose animals or spend LT.
    if (kind.sellPrice && pen.length) {
      const oldBeast = pen.find(b => beastStage(b, now, kind) === 'gia');
      const sellTarget = oldBeast ?? pen[0];
      const gain = animalSellValue(kind, sellTarget);
      choices.push({ label: `Bán ${name}${oldBeast ? ' già' : ''} (+${gain} LT)`, path: '/farm/animal/sell', body });
    }
    if (pen.length < PEN_SIZE) choices.push({ label: `Mua ${name} (${kind.cost} LT)`, path: '/farm/animal/buy', body });
    if (useful) return { text: useful.label, primary: useful, choices: choices.slice(1) };
    const growing = pen.filter(b => b.readyAt && beastStage(b, now, kind) === 'an');
    if (growing.length) {
      const next = Math.min(...growing.map(b => b.readyAt));
      return { text: `${name} cho ${kind.product} sau ${clock(next - now)}`, choices };
    }
    const oldCount = count('gia');
    return { text: oldCount ? `${oldCount} ${name} đã già, không còn đẻ trứng — có thể đem bán` : `Chuồng ${name} đang trống`, choices };
  }
  /** Remembers the crop that was sown last, so F repeats it on the next plot. */
  used(action: FarmAction) { if (action.path === '/farm/plant') this.seed = String(action.body.crop); }
}
