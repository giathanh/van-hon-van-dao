// Damage over time on screen: the mark on a wounded monster and the small numbers of its ticks.
import type Phaser from 'phaser';
import { WOUND_KINDS, type WoundKind } from '../server/damage-over-time';
import { depthAt } from './fx';

const LOOK: Record<WoundKind, { colour: number; text: string; rise: number }> = { // blood drips, the others rise
  bleed: { colour: 0xd8283c, text: '#ff8a8a', rise: 16 }, poison: { colour: 0x58c46a, text: '#a5f08a', rise: -34 }, death: { colour: 0x7a5cc8, text: '#c9b0ff', rise: -34 },
};
const MOTE_MS = 420, TICK_FONT = 15; // a strike is written in 20px
const SIDE = 40; // how far beside the strike's own number
const isKind = (x: string): x is WoundKind => Object.hasOwn(WOUND_KINDS, x);
export const woundKinds = (wounds: string): WoundKind[] => wounds.split(',').filter(isKind);
/** For the name of the monster, '' when it has none. */
export const woundLabel = (wounds: string) => woundKinds(wounds).map(k => WOUND_KINDS[k]).join(' · ');

/** The part of a monster's view this needs. */
type View = { c: Phaser.GameObjects.Container; img: Phaser.GameObjects.Image; barW: number; wounds?: WoundKind[]; woundMark?: Phaser.GameObjects.Ellipse; moteAt?: number };

/** A coloured pool under the feet. It stays with reduced effects or motion, so the state can always be seen. */
export function markWounds(scene: Phaser.Scene, v: View, wounds: string) {
  v.wounds = woundKinds(wounds);
  if (!v.wounds.length) { v.woundMark?.setVisible(false); return; }
  if (!v.woundMark) { v.woundMark = scene.add.ellipse(0, 0, v.barW, v.barW * 0.36, 0, 0.34); v.c.addAt(v.woundMark, 0); }
  const { colour } = LOOK[v.wounds[0]];
  v.woundMark.setFillStyle(colour, 0.34).setStrokeStyle(2, colour, 0.9).setPosition(0, v.img.displayHeight * (1 - v.img.originY) - 4).setVisible(true);
}
/** Drops of blood or wisps of poison, one at a time for each monster. */
export function dripWounds(scene: Phaser.Scene, v: View, now: number) {
  if (!v.wounds?.length || now < (v.moteAt ?? 0)) return;
  v.moteAt = now + MOTE_MS;
  const { colour, rise } = LOOK[v.wounds[Math.floor(Math.random() * v.wounds.length)]], wide = Math.min(v.img.displayWidth, 120) * 0.5;
  const mote = scene.add.circle(v.c.x + (Math.random() - 0.5) * wide, v.c.y - 4, rise < 0 ? 5 : 3, colour, 0.75).setDepth(depthAt(v.c.y) + 0.0004);
  scene.tweens.add({ targets: mote, y: mote.y + rise, scale: rise < 0 ? 1.8 : 0.7, alpha: 0, duration: 700, onComplete: () => mote.destroy() });
}
/** The number of a tick: smaller than that of a strike, and off to a side so that the two never lie on each other. `burst`: many ticks at once, as large as a strike. */
export function tickText(scene: Phaser.Scene, font: object, x: number, y: number, dmg: number, kind: WoundKind, burst = false) {
  const side = burst || Math.random() < 0.5 ? 1 : -1, from = x + side * SIDE;
  const text = scene.add.text(from, y - 40, '-' + dmg, { ...font, fontSize: `${burst ? 20 : TICK_FONT}px`, color: LOOK[kind].text, stroke: '#2a1018', strokeThickness: 3 }).setOrigin(0.5).setDepth(21);
  scene.tweens.add({ targets: text, x: from + side * 26, y: y - 66, alpha: 0, duration: 800, delay: 150, onComplete: () => text.destroy() });
}
export const woundColour = (kind: WoundKind) => LOOK[kind].colour;
