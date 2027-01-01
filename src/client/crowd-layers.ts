// Where the skills of other players are drawn: two layers of their own, so that one number fades them all and a boss warning puts them all under its zone at once.
import type Phaser from 'phaser';
import { cull } from './offscreen';

/** `air` is over the figures, `ground` under them. */
export type Band = 'air' | 'ground';
/** Under the figures and the red zone of a boss (2.4 to 2.6), over the smoke of our own skills. */
const GROUND = 2.3;
/** Over the figures and the night, under everything of our own skills (13 and up). */
const AIR = 12.9;
/** Where the air goes while a boss warns. */
const AIR_WARNED = 2.35;
const FADE_MS = 300;

export class CrowdLayers {
  private layers: Partial<Record<Band, Phaser.GameObjects.Layer>> = {};
  private alpha = 1;
  private warned = false;
  private scene: Phaser.Scene;
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  /** Moves an object of an effect into a band. Its own depth keeps its order there. */
  put<T extends Phaser.GameObjects.GameObject>(o: T, band: Band): T { this.layer(band).add(o); return o; }

  /** Every frame: how strong the skills of others are now, and whether a boss warning is on the map. */
  update(alpha: number, warned: boolean, dt: number) {
    this.warned = warned;
    const step = dt * 1000 / FADE_MS;
    this.alpha += Math.max(-step, Math.min(step, alpha - this.alpha));
    for (const band of ['ground', 'air'] as const) {
      const layer = this.layers[band]; if (!layer?.scene) continue;
      const depth = depthOf(band, warned);
      if (layer.depth !== depth) layer.setDepth(depth);
      if (layer.alpha !== this.alpha) layer.setAlpha(this.alpha);
    }
  }
  /** What is off the screen is not drawn; see offscreen.ts. */
  cull(camera: Phaser.Cameras.Scene2D.Camera, calm: boolean) { for (const layer of Object.values(this.layers)) if (layer.scene) cull(layer.list, camera, calm); }

  /** Made again after a logout, which destroys everything in the scene. */
  private layer(band: Band) {
    const known = this.layers[band]; if (known?.scene) return known;
    return this.layers[band] = this.scene.add.layer().setDepth(depthOf(band, this.warned)).setAlpha(this.alpha);
  }
}
const depthOf = (band: Band, warned: boolean) => band === 'ground' ? GROUND : warned ? AIR_WARNED : AIR;
