// The weapon in the hand of the V4 player, and the energy that runs along it. The strokes are numbers only, so test/v4-weapon.test.ts loads this file directly: types only from other modules.
// Everything is worked out in pixels of the V4 pictures (the figure is 413 tall), for a figure that faces left; the view mirrors it.
import type Phaser from 'phaser';
import type { Pose } from './poses';

export type P = [x: number, y: number];
/** From design/v4-test.py. `path`: where the energy runs, ending at the tip that strikes (bow: limb to limb; fan: hinge, then rim). `upright`: a pole. */
export type Hold = { grip: P; path: P[]; upright?: boolean };
export type Holds = { width: number; holds: Record<string, Hold>; fists: Record<string, P[]> };
/** Where the weapon is: its grip sits on `at`, turned by `turn` (clockwise lifts a tip that points down and forward). */
export type Grip = { at: P; turn: number };
/** A tapered band: points of its two edges, side by side. `back`: behind the weapon. */
export type Stroke = { left: P[]; right: P[]; color: number; alpha: number; back: boolean };

const KINDS: Record<string, string> = { 'Kiếm': 'kiem', 'Đao': 'dao', 'Thương': 'thuong', 'Trượng': 'truong', 'Cung': 'cung', 'Quạt': 'quat', 'Bút': 'but' };
/** The weapon worn by a V3 figure (figureCode() of fashion-rules.ts); bare hands for Quyền and for a fashion weapon, which has no V4 picture. */
export const kindOf = (art: string) => KINDS[/binhkhi:([^,|]+)/.exec(art)?.[1] ?? ''] ?? 'khong';

/** Outline, body, bright edge, core. The outline keeps the light readable on sand, the core stays thin so nothing turns white. */
const COLORS: Record<string, [number, number, number, number]> = {
  kiem: [0x0a3f8f, 0x2f9dff, 0x9be8ff, 0xf0fcff], dao: [0x7d1c06, 0xff6512, 0xffc540, 0xfff2c0], thuong: [0x30107c, 0x8c3cff, 0xd09cff, 0xf5eaff], truong: [0x034c42, 0x0ec79a, 0x8fffdc, 0xe9fff7],
  cung: [0x1d5410, 0x43cf4e, 0xc6ff7a, 0xf8ffdc], quat: [0x7c1a5c, 0xf24d9f, 0xffb3dd, 0xffeef8], but: [0x07071a, 0x23296b, 0x8593ff, 0xdfe5ff],
};
/** Radians the weapon is drawn back, then swung to, and how far it is pushed forward. */
const SWINGS: Record<string, [back: number, to: number, push: number]> = {
  kiem: [-0.45, 0.98, 26], dao: [-0.6, 1.75, 8], thuong: [0.12, -1.42, 44], truong: [0.3, -0.75, 14], cung: [0.35, 1.08, 6], quat: [-0.35, 0.6, 10], but: [-0.35, 0.95, 10],
};
/** RELEASE_MS of fx.ts: the blow leaves the weapon. The clip ends at 360. An ordinary blow arrives here in the time of the clip (beatTime of poses.ts). */
export const HIT = 90;
const sat = (x: number) => Math.min(1, Math.max(0, x)), ease = (x: number) => 1 - (1 - sat(x)) ** 3, { sin, cos, PI, hypot } = Math;
const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** How far a blow has swung: the turn, the push, and the lean of the whole figure (forward is positive). */
export function swing(kind: string, ms: number): { turn: number; push: number; lean: number } {
  const [back, to, push] = SWINGS[kind] ?? [0, 0, 0], hit = ease((ms - HIT) / 60), home = 1 - ease((ms - 230) / 130);
  const drawn = back * ease(ms / HIT);
  return { turn: (drawn + (to - back) * hit) * home, push: push * hit * home, lean: (-0.05 * ease(ms / HIT) + 0.15 * hit) * home };
}
/** Where the weapon is in a pose. `step`: the walking picture, and `dir` its side. */
export function gripOf({ width, holds, fists }: Holds, kind: string, pose: Pose, ms: number, dir: string, step?: number): Grip {
  const hold = holds[kind], [x, y] = hold.grip;
  if (step === undefined) {
    const { turn, push } = pose === 'attack' ? swing(kind, ms) : { turn: 0, push: 0 };
    return { at: [x - push, y], turn };
  }
  const all = fists[dir], [fx, fy] = all[step], mean = all.reduce((sum, p) => sum + p[0], 0) / all.length, flip = mirrored(dir);
  const at: P = [flip ? width - fx : fx, hold.upright ? y - 6 : fy];
  return { at, turn: hold.upright ? 0 : (fx - mean) * (flip ? 1 : -1) * 0.004 }; // the wrist follows the arm a little
}
/** Walking to the right or away, the weapon hand is on the other side of the picture. */
export const mirrored = (dir: string) => dir === 'right' || dir === 'up';

/** A band along `path` (0 to 1), `w` pixels to each side at its widest. `swell` below 1 moves the widest place towards the end. */
function ribbon(path: (q: number) => P, w: number, color: number, alpha: number, back = false, swell = 1, steps = 14): Stroke {
  const left: P[] = [], right: P[] = [];
  let [px, py] = path(-0.02);
  for (let k = 0; k <= steps; k++) {
    const q = k / steps, [x, y] = path(q), dx = x - px, dy = y - py, s = w * Math.max(0, sin(PI * q ** swell)) ** 0.8 / (hypot(dx, dy) || 1);
    left.push([x - dy * s, y + dx * s]); right.push([x + dy * s, y - dx * s]); px = x; py = y;
  }
  return { left, right, color, alpha: sat(alpha), back };
}
/** Outline, body, edge and core of one blade of light. */
const blade = (path: (q: number) => P, w: number, [dark, main, edge, core]: number[], a: number, back = false, swell = 1): Stroke[] =>
  [ribbon(path, w * 1.45, dark, a * 0.5, back, swell), ribbon(path, w, main, a * 0.85, back, swell), ribbon(path, w * 0.55, edge, a * 0.9, back, swell), ribbon(path, w * 0.2, core, a, back, swell)];

/** A point of the path, `off` pixels to its upper side. */
function along(path: P[], q: number, off = 0): P {
  const lengths = path.slice(1).map((p, i) => hypot(p[0] - path[i][0], p[1] - path[i][1])), whole = lengths.reduce((a, b) => a + b, 0);
  let left = q * whole, i = 0;
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
  const [a, b] = [path[i], path[i + 1]], t = left / lengths[i], nx = (b[1] - a[1]) / lengths[i], ny = -(b[0] - a[0]) / lengths[i], up = ny > 0 ? -1 : 1;
  const [x, y] = mix(a, b, t);
  return [x + nx * off * up, y + ny * off * up];
}
const noise = (k: number) => { const z = sin(k * 713.418 + 4.17) * 13345.346; return z - Math.floor(z); };
/** Lightning between the points of `path`: a new shape for every `seed`. */
const jagged = (path: (q: number) => P, size: number, seed: number) => (q: number): P => {
  const at = sat(q) * 6, i = Math.floor(at), kink = (n: number): P => { const [x, y] = path(n / 6), k = n % 6 ? size : 0; return [x + (noise(seed + n) - 0.5) * 2 * k, y + (noise(seed + n + 50) - 0.5) * 2 * k]; };
  return mix(kink(i), kink(Math.min(6, i + 1)), at - i);
};

/** Calm energy that hugs the weapon. `t`: seconds. */
function resting(kind: string, path: P[], t: number): Stroke[] {
  const c = COLORS[kind], [dark, main, edge] = c, tip = path[path.length - 1];
  switch (kind) {
    case 'kiem': { // qi winds down the blade, and a bright wave runs through it to the point
      const wind = (k: number) => (q: number) => along(path, q * 1.07, sin(q * 8 - t * 3.2 + k * PI) * 13 * (1 - q * 0.75)), run = t * 0.75 % 1.5;
      return [ribbon(q => along(path, q * 1.1), 17, main, 0.4, true), ...blade(wind(0), 4.6, c, 0.85, true), ...blade(wind(1), 3.6, c, 0.9),
        ...(run < 1.05 ? blade(q => along(path, Math.max(0, run - 0.4 + q * 0.4)), 5.5, c, sin(PI * sat(run / 1.05)), false, 2) : [])];
    }
    case 'dao': { // the back of the blade glows like melted gold and small tongues of heat rise from it
      const beat = 0.5 + 0.5 * sin(t * 2.6), tongues = [0, 1, 2, 3, 4].flatMap(j => {
        const s = (j / 5 + t * 0.16) % 1, high = 26 + 16 * noise(j + 3), from = along(path, 0.06 + s * 0.88);
        return blade(q => [from[0] - q * high * 0.45 + sin(q * 4 + t * 6 + j) * 5 * q, from[1] - q * high], 5.5, c, sin(PI * s) * 0.9, true, 0.6);
      });
      return [ribbon(q => along(path, q, 5), 16 + 3 * beat, main, 0.45, true), ...tongues, ...blade(q => along(path, q, 1.5 + sin(q * 11 - t * 4) * 1.8), 6 + 1.5 * beat, c, 0.95)];
    }
    case 'thuong': { // arcs jump around the head, seven new ones a second
      const beat = Math.floor(t * 7), [x, y] = mix(path[0], tip, 0.45), arcs = [0, 1, 2].flatMap(k => {
        const seed = beat * 7 + k * 31, a = noise(seed) * PI * 2, high = y + (k - 1) * 22, front = k !== 1;
        return blade(jagged(q => [x + cos(a + q * 2.6) * 27, high + sin(a + q * 2.6) * 15], 6, seed), 4.5, c, 0.95 - 0.45 * (t * 7 % 1), !front);
      });
      return [ribbon(q => [x, y + 42 - q * 92], 17, main, 0.34 + 0.08 * sin(t * 5), true), ...arcs, ...blade(jagged(q => [x + 5 * sin(q * 5), y - 28 + q * 105], 7, beat + 9), 3.2, c, 0.8)];
    }
    case 'truong': { // a ring of jade circles the crescent, half of it behind
      const [x, y] = tip, at = (a: number): P => [x + cos(a) * 47, y + sin(a) * 15 - cos(a) * 11], head = t * 2.3, halves = [true, false].flatMap(back => {
        const from = back ? PI : 0;
        return [ribbon(q => at(from + q * PI), 5.5, dark, 0.45, back, 1), ribbon(q => at(from + q * PI), 3.2, edge, 0.8, back, 1)];
      });
      const comet = [0, 1, 2, 3, 4, 5].flatMap(k => { // a bright piece with its tail, cut where the ring turns behind the crescent
        const a = head - k * 0.34, back = sin(a) < 0;
        return blade(q => at(a - 0.4 + q * 0.42), 6.5 - k * 0.9, c, 1 - k * 0.15, back);
      });
      return [ribbon(q => [x + 30 - 60 * q, y], 30, main, 0.2 + 0.06 * sin(t * 2.3), true), ...halves, ...comet];
    }
    case 'cung': { // light flows out of the grip along both limbs
      const pulse = t * 0.6 % 1;
      return [0, 1].flatMap(k => {
        const limb = (q: number, off: number) => along(path, sat(0.5 + (k ? 0.5 : -0.5) * q), off), head = pulse * 1.3;
        return [ribbon(q => limb(q, 0), 12, main, 0.42, true), ...blade(q => limb(q, 2 + sin(q * 9 - t * 4) * 2.2), 4.2, c, 0.75), ...blade(q => limb(sat(head - 0.35 + q * 0.35), 1), 6.5, c, sin(PI * sat(pulse)), false, 2)];
      });
    }
    case 'quat': { // petals loosen from the rim on the side away from the face
      const [hx, hy] = path[0], r = hypot(path[1][0] - hx, path[1][1] - hy);
      return [ribbon(q => { const a = PI * (0.97 + 0.36 * q); return [hx + cos(a) * (r + 3), hy + sin(a) * (r + 3)]; }, 9, main, 0.5, true), ...[0, 1, 2].flatMap(k => {
        const out = (t * 0.42 + k / 3) % 1;
        return [0, 1, 2, 3].flatMap(j => {
          const a = PI * (0.99 + 0.095 * j) + out * 0.12, far = r + 5 + out * 34;
          return blade(q => { const b = a + (q - 0.5) * 0.27; return [hx + cos(b) * (far + sin(PI * q) * 7), hy + sin(b) * (far + sin(PI * q) * 7)]; }, 5.5 - out * 1.5, c, sin(PI * out) * 0.95);
        });
      })];
    }
    default: { // ink runs off the bristles, forward and up, with a lit edge
      const flow = (off: number) => (q: number): P => [tip[0] + 6 - q * 92, tip[1] - 10 + sin(q * 5.2 - t * 2.4) * 17 * q - q * q * 26 + off * q];
      return [ribbon(flow(3), 12, dark, 0.8, false, 0.75, 20), ribbon(flow(3), 8.5, main, 0.95, false, 0.75, 20), ribbon(flow(-5), 3.8, edge, 1, false, 0.75, 20), ribbon(flow(9), 1.8, c[3], 0.75, false, 0.75, 20),
        ribbon(q => along(path, q * 0.95, sin(q * 6 - t * 3) * 7), 3.5, edge, 0.85)];
    }
  }
}

/** The light that leaves the weapon when the blow lands. `s`: ms since HIT. `turned`: a point of the weapon at any turn. */
function leaving(kind: string, tip: P, sweep: (q: number) => P, s: number): Stroke[] {
  const c = COLORS[kind], a = sat(s / 25) * (1 - sat((s - 95) / 95)), far = ease(s / 130), [x, y] = tip;
  if (a <= 0) return [];
  const lo = ease((s - 60) / 200), cut = (q: number) => sweep(lo + (ease(s / 60) - lo) * q), spin = (k: number) => (q: number): P => [x + 40 - q * (90 + 210 * far), y + sin(q * 9 + k * PI - s / 40) * 13 * (1 - q)];
  switch (kind) {
    case 'kiem': return [...blade(q => [x + 50 - q * (110 + 240 * far), y - q * 6], 15, c, a, false, 1.7), ribbon(q => [x + 10 - q * (60 + 170 * far), y - 20 - q * 10], 3, c[2], a), ribbon(q => [x + 10 - q * (50 + 140 * far), y + 17 + q * 6], 3, c[2], a)];
    case 'dao': return [...blade(cut, 27, c, a, false, 1.7), ...blade(q => { const [u, v] = cut(q * 0.85); return [u - 22, v - 8]; }, 5, c, a * 0.8, false, 1.7)];
    case 'thuong': return [...blade(q => [x + 90 - q * (150 + 190 * far), y], 12, c, a, false, 1.9), ...[0, 1].flatMap(k => blade(jagged(spin(k), 12, Math.floor(s / 45) * 9 + k * 40), 5.5, c, a, k > 0))];
    case 'truong': return [0, 1].flatMap(k => { const r = 62 + 50 * far - k * 22, cx = x - 10 - 120 * far + k * 44; return blade(q => { const b = PI * (0.55 + q * 0.9); return [cx + cos(b) * r * 0.62, y + 34 + sin(b) * r]; }, 19 - k * 7, c, a * (1 - k * 0.3)); });
    case 'cung': { const head = 40 + 330 * far; return [...blade(q => [x + 30 - (head - 190) * (1 - q) - head * q, y], 9, c, a, false, 2.4), ...[-1, 1].flatMap(k => blade(q => [x - head + 8 + q * 40, y + k * q * 24], 4.5, c, a)), ...blade(cut, 5, c, a * 0.6, true)]; }
    case 'quat': return [0, 1, 2].flatMap(k => { const r = 60 + 150 * ease((s - k * 22) / 170) - k * 14; return [-2, -1, 0, 1, 2].flatMap(j => blade(q => { const b = PI + j * 0.27 + (q - 0.5) * 0.3; return [x + 50 + cos(b) * (r + sin(PI * q) * 15), y + 10 + sin(b) * (r + sin(PI * q) * 15)]; }, 12 - k * 2, c, a * (1 - k * 0.2))); });
    default: { const s2 = (off: number) => (q: number): P => [x + 40 - q * (110 + 200 * far), y + sin(q * 5.4) * 34 * (1 - q * 0.4) + off * sin(PI * q)];
      return [ribbon(cut, 13, c[0], a * 0.7, true, 1.7, 20), ribbon(s2(0), 22, c[0], a * 0.9, false, 1.6, 20), ribbon(s2(0), 16, c[1], a, false, 1.6, 20), ribbon(s2(-11), 5.5, c[2], a, false, 1.6, 20), ribbon(s2(9), 2.4, c[3], a, false, 1.6, 20)]; }
  }
}

/** All the light of a weapon for one moment. `t`: seconds, for what never ends. `drift`: where the trail goes, when he walks. */
export function strokes(kind: string, hold: Hold, grip: Grip, pose: Pose, ms: number, t: number, drift?: P): Stroke[] {
  if (pose === 'death' || !COLORS[kind]) return [];
  const turned = ({ at, turn }: Grip) => ([x, y]: P): P => { const dx = x - hold.grip[0], dy = y - hold.grip[1]; return [at[0] + dx * cos(turn) - dy * sin(turn), at[1] + dx * sin(turn) + dy * cos(turn)]; };
  const put = turned(grip), path = hold.path.map(put), c = COLORS[kind], blow = pose === 'attack';
  const tip = kind === 'cung' ? path[path.length >> 1] : kind === 'quat' ? path[2] : path[path.length - 1];
  // The ring, the petals and the flames keep to the ground's up and down; what lies on the weapon turns with it.
  const all = blow && ms >= HIT && ms < 290 ? [] : resting(kind, path, t);
  if (drift) for (let k = 1; k <= 4; k++) { // the light stays behind the weapon for a moment, like a smear
    const wave = sin(t * 7 - k) * 4;
    all.unshift(ribbon(q => { const [x, y] = along(path, q); return [x + drift[0] * k / 4 * (0.45 + 0.55 * q), y + drift[1] * k / 4 * (0.45 + 0.55 * q) + wave * q]; }, 13 - k * 1.5, k < 3 ? c[2] : c[1], 0.62 - k * 0.12, true, 1.5));
  }
  if (blow) {
    const g = sat(ms / HIT), low = hold.path[hold.path.length - 1], sweep = (q: number) => turned({ at: grip.at, turn: SWINGS[kind][0] + (SWINGS[kind][1] - SWINGS[kind][0]) * q })(kind === 'cung' ? hold.path[0] : kind === 'quat' ? hold.path[2] : low);
    if (g < 1) for (let k = 0; k < 7; k++) { // drawn in from all sides
      const a = k * 0.9 + 0.3, r = 74 * (1 - g) + 8, spot = (d: number): P => [tip[0] + cos(a) * d, tip[1] + sin(a) * d * 0.8];
      all.push(ribbon(q => spot(r + 34 * (1 - q)), 3.6, k % 2 ? c[1] : c[2], g, false, 1.8, 6));
    }
    all.push(...leaving(kind, kind === 'cung' ? tip : sweep(1), sweep, ms - HIT)); // it stays where the blow landed while the weapon goes back
    const flash = ms < HIT ? 0 : 1 - sat((ms - HIT) / 80);
    if (flash) all.push(...blade(q => [tip[0] - 8 + 16 * q, tip[1] + 38 - 76 * q], 9, c, flash), ribbon(q => [tip[0] + 26 - 52 * q, tip[1]], 24, c[2], flash * 0.5, true)); // across the way of the blow
  }
  return all;
}

type Img = Phaser.GameObjects.Image;
/** What V4Preview.show() found for this frame. `part` gives the texture of a picture. */
export type Moment = { kind: string; holds: Holds; pose: Pose; ms: number; dir: string; step?: number; flip: 1 | -1; scale: number; row: number; part: (name: string) => string | undefined; hand?: string };

/** The weapon, its light and the fingers, on top of one body in its container. */
export class WeaponView {
  private weapon: Img; private hand: Img; private behind: Phaser.GameObjects.Graphics; private front: Phaser.GameObjects.Graphics;
  private now?: Moment; private under = false; private body: Img;
  constructor(scene: Phaser.Scene, body: Img) {
    this.body = body;
    this.behind = scene.add.graphics(); this.front = scene.add.graphics(); this.weapon = scene.add.image(0, 0, '__clear'); this.hand = scene.add.image(0, 0, '__clear');
    this.order();
  }
  private get parts() { return [this.behind, this.weapon, this.front, this.hand]; }
  private order() {
    const box = this.body.parentContainer, parts = this.parts;
    box.remove(parts); box.addAt(parts, box.getIndex(this.body) + (this.under ? 0 : 1));
  }
  set(now: Moment) { this.now = now; }
  get tall() { return !!this.now?.holds.holds[this.now.kind]?.upright; }
  /** Once the body has its place for this frame. `light`: 0 leaves the weapon without its energy. */
  sync(t: number, light: number) {
    const { body, now } = this, texture = now && now.kind !== 'khong' && body.visible && body.texture.key.startsWith('v4/char/') ? now.part(`${now.kind}-weapon`) : undefined;
    for (const part of this.parts) part.setVisible(!!texture);
    this.behind.clear(); this.front.clear();
    if (!now || !texture) return;
    const { kind, holds, pose, ms, dir, step, flip, scale, row } = now, hold = holds.holds[kind], grip = gripOf(holds, kind, pose, ms, dir, step), under = step !== undefined && dir === 'up';
    if (under !== this.under) { this.under = under; this.order(); }
    const sx = body.scaleX * scale * flip, sy = body.scaleY * scale, x = (grip.at[0] - holds.width / 2) * sx, y = (grip.at[1] - row) * sy, r = body.rotation;
    this.weapon.setTexture(texture).setTint(body.tintTopLeft).setScale(body.scaleX * flip, body.scaleY).setRotation(r + grip.turn * flip).setPosition(body.x + x * cos(r) - y * sin(r), body.y + x * sin(r) + y * cos(r));
    this.weapon.setOrigin(hold.grip[0] * scale / this.weapon.width, hold.grip[1] * scale / this.weapon.height);
    const fingers = now.hand && now.part(now.hand);
    if (fingers) this.hand.setTexture(fingers).setTint(body.tintTopLeft).setOrigin(body.originX, body.originY).setScale(body.scaleX, body.scaleY).setFlipX(body.flipX).setRotation(r).setPosition(body.x, body.y);
    else this.hand.setVisible(false);
    if (!light) return;
    const drift: P | undefined = step === undefined ? undefined : dir === 'down' ? [6, -80] : dir === 'up' ? [6, 80] : [105, -8];
    for (const g of [this.behind, this.front]) g.setPosition(body.x, body.y).setRotation(r).setScale(sx, sy).setAlpha(light);
    for (const { left, right, color, alpha, back } of strokes(kind, hold, grip, pose, ms, t, drift)) {
      const g = (back ? this.behind : this.front).fillStyle(color, alpha), at = ([px, py]: P): P => [px - holds.width / 2, py - row];
      for (let i = 1; i < left.length; i++) { const a = at(left[i - 1]), b = at(right[i - 1]), c = at(left[i]), d = at(right[i]); g.fillTriangle(...a, ...b, ...c); g.fillTriangle(...b, ...c, ...d); }
    }
  }
}
