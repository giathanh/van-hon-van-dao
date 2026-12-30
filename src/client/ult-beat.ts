// The moment the player's own ultimate lands: the scene dims so that the blast stands out.
// Rules and curves are plain numbers and Phaser is only a type here: test/ult-beat.test.ts loads this file directly.
import type Phaser from 'phaser';
import type { Tier } from './skill-tiers';

export type Blow = {
  /** Skill R of the player on this screen, on the map they are on. A boss's own ultimate is not. */
  own: boolean;
  tier: Tier;
  /** Effects are turned down, by the player or because the machine is slow. */
  lean: boolean;
  /** The system asks for less motion. */
  calm: boolean;
  /** A red zone of a boss is on the map. */
  warned: boolean;
};
export const dims = (b: Blow) => b.own && !b.lean && !b.calm && !b.warned;

export const DIM_MS = 300, DIM_MAX = 0.28;
/** How dark the scene gets. `light` is what the map is multiplied by (0-1 for red, green, blue): a dark night needs, and bears, less. */
export const dimFor = (light: number[]) => DIM_MAX * Math.min(1, light.reduce((a, b) => a + b, 0) / light.length);

const RISE_MS = 70;
/** 0 to 1 and back to 0 within `ms`. */
export function swell(t: number, ms: number): number {
  if (t <= 0 || t >= ms) return 0;
  return Math.sin(Math.PI / 2 * (t < RISE_MS ? t / RISE_MS : (ms - t) / (ms - RISE_MS)));
}

const LIGHT_DEPTH = 8.05; // over the light of the map (8), under weather, warnings, names and bars (8.2 and up)

export class UltBeat {
  private at = -Infinity; private dark = 0; private shade?: Phaser.GameObjects.Rectangle;
  private scene: Phaser.Scene;
  // A plain assignment, not a parameter property, so the test can load this file without a build.
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  /** Starts one beat; a running one goes on, so casts never add up. `art`: depth of the blast, which must stay above the dark. */
  start(now: number, dark: number, art: number) {
    if (this.shade) return;
    this.at = now; this.dark = dark;
    const { width, height } = this.scene.scale; // larger than the screen: the shake must not show an edge
    this.shade = this.scene.add.rectangle(width / 2, height / 2, width + 100, height + 100, 0x05060f, 1).setAlpha(0).setScrollFactor(0).setDepth(Math.min(LIGHT_DEPTH, art - 0.0001));
  }
  /** Every frame, also without a room, so that a beat always ends. */
  update(now: number) {
    const t = now - this.at;
    if (t >= DIM_MS) this.stop(); else this.shade?.setAlpha(this.dark * swell(t, DIM_MS));
  }
  /** Back to normal at once: a boss warning, another map or a logout. */
  stop() { this.shade?.destroy(); this.shade = undefined; }
}
