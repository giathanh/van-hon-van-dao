import type Phaser from 'phaser';
import { FOOT, depthAt, flightAngle } from './fx';
import { WARN_BEAT_MS, secondsLeft, warnTitleY } from './skill-tiers';
import type { Plan, WarnRoom } from './skill-tiers';
import type { Band } from './crowd-layers';

type Img = Phaser.GameObjects.Image;
export type Cast = { x: number; y: number; tx: number; ty: number; main: number; pale: number; phantom: string };
const ADD = 1; // Phaser.BlendModes.ADD
/** The edge of a red zone: over every effect of every player (sparks and bolts are the highest, 16), under damage and the countdown (20). */
export const WARN_EDGE_DEPTH = 17;
const SWORD = 'chieu/sword'; // hangs point down, unlike the weapon icons

/** Draws the layers of skill-tiers.ts. Every object removes itself when its tween ends. */
export class SkillFx {
  private scene: Phaser.Scene; private img: (x: number, y: number, key: string) => Img; private burst: (x: number, y: number, color: number, n: number) => void;
  private put: (o: Phaser.GameObjects.GameObject, band: Band) => void;
  // Plain assignments, not parameter properties, so the test can load this file without a build.
  /** `put` takes each finished image to the layer of other players; our own stay where their depth says. */
  constructor(scene: Phaser.Scene, img: (x: number, y: number, key: string) => Img, burst: (x: number, y: number, color: number, n: number) => void, put: (o: Phaser.GameObjects.GameObject, band: Band) => void = () => {}) { this.scene = scene; this.img = img; this.burst = burst; this.put = put; }

  /** Loads the layers before the first cast, which would otherwise be over before its art arrives. */
  static readonly ART = ['slash', 'ring', 'sword', 'sigil', 'bolt', 'spirit', 'halo', 'warn', 'rock'].map(name => 'chieu/' + name);

  private fade(o: Phaser.GameObjects.GameObject, ms: number, delay: number, more: object = {}) {
    this.scene.tweens.add({ targets: o, alpha: 0, duration: ms, delay, onComplete: () => o.destroy(), ...more });
  }

  /** The cut of light that leaves the hand. */
  slash(c: Cast, scale: number) {
    const a = Math.atan2(c.ty - c.y, c.tx - c.x), back = Math.cos(a) < 0;
    const cut = this.img(c.x + Math.cos(a) * 34, c.y - 18 + Math.sin(a) * 26, 'chieu/slash').setDepth(14).setTint(c.pale, c.pale, c.main, c.main)
      .setScale(0.32 * scale, 0.32 * scale * (back ? -1 : 1)).setRotation(a - 0.6 * (back ? -1 : 1));
    this.put(cut, 'air');
    this.fade(cut, 300, 40, { scaleX: cut.scaleX * 1.7, scaleY: cut.scaleY * 1.7, x: cut.x + Math.cos(a) * 30, y: cut.y + Math.sin(a) * 30 });
  }

  /** Healing and the artifact: light behind the caster, and rings that rise from the feet to the head. A hit never rises. `brief`: one ring alone. */
  heal(c: Cast, size = 1, brief = false) {
    if (!brief) for (const [color, w, h] of [[c.main, 124, 226], [c.pale, 62, 200]]) {
      const light = this.img(c.x, c.y - 30, 'chieu/sigil').setDepth(depthAt(c.y) - 0.0002).setTint(color).setDisplaySize(w * size, h * size);
      this.put(light, 'ground');
      this.fade(light, 850, 0, { y: c.y - 54 });
    }
    for (const delay of brief ? [0] : [0, 160, 320]) {
      const ring = this.img(c.x, c.y + FOOT, 'chieu/ring').setDepth(15).setTint(c.pale).setScale(0.32 * size);
      this.put(ring, 'air');
      this.fade(ring, 650, delay, { y: c.y - 50 });
    }
  }

  /** Everything around the caster, from the ground up. */
  around(c: Cast, plan: Plan) {
    const { scene } = this, foot = c.y + FOOT, long = plan.tier >= 3 ? 1900 : 850;
    if (plan.domain) this.domain(c, plan, foot, long);
    if (plan.ring) for (const blend of [0, ADD]) {
      const ring = this.img(c.x, foot, 'chieu/ring').setDepth(3 + blend / 100).setTint(c.main).setAlpha(blend ? 0.55 : 0.95).setBlendMode(blend);
      const full = plan.ring * 2 / 300;
      ring.setScale(full * 0.3);
      this.put(ring, 'ground');
      scene.tweens.add({ targets: ring, scale: full, duration: 180, ease: 'Back.Out' });
      this.fade(ring, 380, long - 380);
    }
    if (plan.spirit) this.spirit(c, plan, long);
    if (plan.sigil) {
      const y = plan.spirit ? c.y - 34 : c.y - 58;
      const sigil = this.img(c.x, y, 'chieu/sigil').setDepth(depthAt(c.y) - 0.0004).setTint(c.pale, c.pale, c.main, c.main).setScale(0.12).setAlpha(0.95);
      this.put(sigil, 'ground');
      scene.tweens.add({ targets: sigil, scale: (0.34 + plan.tier * 0.05) * (plan.size ?? 1), angle: 120, duration: long, ease: 'Quad.Out' });
      this.fade(sigil, 300, long - 300);
    }
  }

  /** Nascent soul standing behind the caster: below the characters in depth, so nobody is hidden. */
  private spirit(c: Cast, plan: Plan, long: number) {
    const depth = depthAt(c.y) - 0.0008, size = plan.spirit / 255, y = c.y - plan.spirit * 0.52;
    const halo = this.img(c.x, y - plan.spirit * 0.12, 'chieu/halo').setDepth(depth - 0.0001).setTint(c.main).setScale(size * 0.5).setAlpha(0);
    const soul = this.img(c.x, y + 26, 'chieu/spirit').setDepth(depth).setTint(c.pale, c.pale, c.main, c.main).setScale(size * 0.8).setAlpha(0);
    this.put(halo, 'ground'); this.put(soul, 'ground');
    this.scene.tweens.add({ targets: halo, alpha: 0.8, scale: size * 0.98, angle: 50, duration: long - 400, ease: 'Quad.Out' });
    this.scene.tweens.add({ targets: soul, alpha: 1, scale: size, y, duration: 260, ease: 'Quad.Out' });
    this.fade(halo, 400, long - 400); this.fade(soul, 400, long - 400);
  }

  /** The domain covers the ground only: characters, bars and boss warnings stay above it. Edge depth stays under WARN_EDGE_DEPTH. */
  private domain(c: Cast, plan: Plan, foot: number, long: number, hold?: string) {
    const { scene } = this, flat = 0.5;
    const shade = scene.add.ellipse(c.x, foot, plan.domain * 2, plan.domain * 2 * flat, 0x1a1330, 1).setDepth(2.2).setAlpha(0);
    this.put(shade, 'ground');
    scene.tweens.add({ targets: shade, alpha: 0.42, duration: 200 });
    this.fade(shade, 420, long - 220);
    const sky = this.img(c.x, foot, 'chieu/ring').setDepth(2.3).setTint(c.main).setAlpha(0.9).setScale(0.6);
    this.put(sky, 'ground');
    scene.tweens.add({ targets: sky, scaleX: plan.domain * 2 / 300, scaleY: plan.domain * 2 * flat / 126, duration: 380, ease: 'Quad.Out' });
    this.fade(sky, 420, long - 220);
    const edge = scene.add.ellipse(c.x, foot, plan.domain * 2, plan.domain * 2 * flat).setStrokeStyle(4, c.pale, 0.95).setFillStyle(0, 0).setDepth(2.35);
    this.put(edge, 'ground');
    this.fade(edge, 420, long - 220);
    const held = hold ? { id: hold, shade, sky, edge, until: Date.now() + long } : undefined;
    if (held) this.holds.set(hold!, held);
    for (let i = 0; i < plan.rocks; i++) {
      const a = (i + Math.random() * 0.6) / plan.rocks * Math.PI * 2, r = plan.domain * (0.45 + Math.random() * 0.5);
      const y = foot + Math.sin(a) * r * flat, rock = this.img(c.x + Math.cos(a) * r, y, 'chieu/rock').setDepth(depthAt(y - FOOT)).setScale(0.6 + Math.random() * 0.7);
      this.put(rock, 'ground');
      scene.tweens.add({ targets: rock, y: y - 40 - Math.random() * 70, angle: 120 - Math.random() * 240, duration: long, ease: 'Quad.Out' });
      this.fade(rock, 300, long - 300);
    }
    for (let i = 0; i < plan.bolts; i++) {
      const a = (i + 0.3 + Math.random() * 0.4) / plan.bolts * Math.PI * 2, x = c.x + Math.cos(a) * plan.domain * 0.7, y = foot + Math.sin(a) * plan.domain * 0.7 * flat;
      const bolt = this.img(x, y, 'chieu/bolt').setOrigin(0.1, 1).setDepth(14).setTint(c.pale, c.pale, c.main, c.main).setScale(0.75, 0.9).setAlpha(0);
      this.put(bolt, 'air');
      scene.tweens.add({ targets: bolt, alpha: 1, duration: 60, delay: 200 + i * 170, yoyo: true, hold: 90, onComplete: () => bolt.destroy() });
    }
  }
  private holds = new Map<string, { id: string; shade: Phaser.GameObjects.Ellipse; sky: Img; edge: Phaser.GameObjects.Ellipse; until: number }>();
  /** Lasting Lĩnh Vực: the same ground layer, held for `ms` and moved by followDomains(). */
  holdDomain(id: string, c: Cast, plan: Plan, ms: number) {
    this.dropHold(id);
    this.domain(c, plan, c.y + FOOT, ms, id);
  }
  followDomains(at: (id: string) => { x: number; y: number } | undefined) {
    const now = Date.now();
    for (const [id, h] of this.holds) {
      if (now >= h.until || !h.shade.scene) { this.dropHold(id); continue; }
      const p = at(id); if (!p) { this.dropHold(id); continue; }
      const foot = p.y + FOOT;
      h.shade.setPosition(p.x, foot); h.sky.setPosition(p.x, foot); h.edge.setPosition(p.x, foot);
    }
  }
  dropHold(id: string) {
    const h = this.holds.get(id); if (!h) return;
    this.holds.delete(id);
    for (const o of [h.shade, h.sky, h.edge]) { this.scene.tweens.killTweensOf(o); o.destroy(); }
  }
  clearHolds() { for (const id of [...this.holds.keys()]) this.dropHold(id); }

  /** Shapes of the weapon open like a fan over the caster, then strike the target one after another. */
  phantoms(c: Cast, plan: Plan) {
    const { size: k = 1 } = plan, n = plan.phantoms, wide = plan.spirit ? plan.spirit * 0.52 : (62 + n * 4) * k, up = plan.spirit ? c.y - plan.spirit * 0.62 : c.y - 46;
    const sword = c.phantom === SWORD, size = ((sword ? 0.36 : 0.34) + plan.tier * 0.05) * k;
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1), a = -Math.PI * (0.94 - t * 0.88), x = c.x + Math.cos(a) * wide, y = up + Math.sin(a) * wide * 0.8;
      const art = this.img(c.x, up, c.phantom).setDepth(14).setScale(size * 0.4).setAlpha(0);
      if (!sword) art.setDisplaySize(26 * k, 26 * k);
      this.put(art, 'air');
      const aim = (dx: number, dy: number) => sword ? Math.atan2(dy, dx) * 180 / Math.PI - 90 : flightAngle('fx-sword', dx, dy);
      if (sword) art.setAngle(aim(-Math.cos(a), -Math.sin(a)));
      this.scene.tweens.add({ targets: art, x, y, alpha: 0.95, ...(sword ? { scale: size } : { displayWidth: 46 * k, displayHeight: 46 * k }), duration: 170, ease: 'Back.Out' });
      this.scene.tweens.add({ targets: art, x: c.tx + (t - 0.5) * 34, y: c.ty - 8, duration: 190, delay: 260 + i * 55, ease: 'Quad.In',
        onStart: () => { if (sword) art.setAngle(aim(c.tx - x, c.ty - 8 - y)); },
        onComplete: () => { art.destroy(); this.burst(c.tx + (t - 0.5) * 34, c.ty - 10, c.main, 3); } });
    }
  }

  /** Red zone of a boss skill. It beats once per round of the charge pose and counts down; `title` goes above it, inside `room`; `alive` ends it early. */
  warn(x: number, y: number, radius: number, ms: number, title: string, alive: () => boolean, still: boolean, room: () => WarnRoom) {
    const { scene } = this, all: Phaser.GameObjects.GameObject[] = [];
    const keep = <T extends Phaser.GameObjects.GameObject>(o: T) => { all.push(o); return o; };
    keep(scene.add.circle(x, y, radius, 0xd8231f, 0.2).setDepth(2.4));
    const fill = keep(scene.add.circle(x, y, radius, 0xff4a2a, 0.36).setDepth(2.5).setScale(0.05));
    const seal = keep(this.img(x, y, 'chieu/warn').setDepth(2.6).setTint(0xff8a5a).setScale(radius * 2 / 420));
    const edge = keep(scene.add.graphics({ x, y }).setDepth(WARN_EDGE_DEPTH)); // also above the night, so the warning is as bright as by day
    edge.lineStyle(7, 0x3a0808, 0.7).strokeCircle(0, 0, radius).lineStyle(3, 0xff5a3c, 1).strokeCircle(0, 0, radius);
    const count = keep(scene.add.text(x, y + radius * 0.52, String(secondsLeft(ms)), { fontFamily: '"Alegreya Sans"', fontSize: '38px', fontStyle: '700', color: '#fff1d6', stroke: '#7a1010', strokeThickness: 7 }).setOrigin(0.5).setDepth(20));
    const name = keep(scene.add.text(x, y - radius - 20, title, { fontFamily: '"Alegreya Sans"', fontStyle: '500', fontSize: '18px', color: '#ffd0c9', stroke: '#5a1010', strokeThickness: 4 }).setOrigin(0.5).setDepth(20));
    if (!still) scene.tweens.add({ targets: seal, angle: 90, duration: ms });
    // Real time, not the scene clock: that one falls behind on a slow machine and the zone would outlive the blow.
    const end = Date.now() + ms;
    const grow = () => { if (!all[0].scene) { stop(); return; } const left = end - Date.now(); if (left <= 0) { stop(); return; } fill.setScale(1 - left / ms); count.setText(String(secondsLeft(left)));
      name.setY(warnTitleY(y, radius, room())); count.setY(Math.max(y + radius * 0.52, name.y + 34)); }; // the camera moves, so every frame
    const beat = scene.time.addEvent({ delay: WARN_BEAT_MS, loop: true, callback: () => {
      if (!alive()) { stop(); return; }
      if (!still) scene.tweens.add({ targets: edge, alpha: { from: 1, to: 0.45 }, duration: WARN_BEAT_MS * 0.8 });
    } });
    const stop = () => {
      scene.events.off('update', grow); beat.destroy(); all.forEach(o => { scene.tweens.killTweensOf(o); o.destroy(); });
      this.warnings = this.warnings.filter(w => w.stop !== stop);
      this.onWarnings?.(this.warnings.length > 0);
    };
    scene.events.on('update', grow);
    this.warnings.push({ x, y, stop });
    this.onWarnings?.(true);
  }
  private warnings: { x: number; y: number; stop: () => void }[] = [];
  /** Whether any boss warning is currently shown on the map. */
  get hasWarning() { return this.warnings.length > 0; }
  /** Told whether any boss warning is on the map. */
  onWarnings?: (on: boolean) => void;
  /** The blow has landed at this place, or everything ends (no place) when the map changes. */
  endWarning(x?: number, y?: number) { for (const w of [...this.warnings]) if (x === undefined || (w.x === x && w.y === y)) w.stop(); }
}
