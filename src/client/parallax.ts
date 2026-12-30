// Depth for a painted map: a layer beyond the ground trails the camera, a layer in front of it runs ahead. The ground itself never moves.
import type Phaser from 'phaser';

/** Speed across the screen, with the ground at 1. */
export const FAR = 0.75, NEAR = 1.25;
/** How far a layer stands from its painted place while the camera looks at `centre`; it is in place when the camera looks at `home`. */
export const shift = (pace: number, centre: number, home: number) => (centre - home) * (1 - pace);

type Point = { x: number; y: number };
/** Puts `objects` in one layer. The caller keeps both, objects first, so the tweens of each object end with the map. */
export const layer = (scene: Phaser.Scene, objects: Phaser.GameObjects.GameObject[], depth: number, pace: number, home: Point) =>
  scene.add.container(0, 0, objects).setDepth(depth).setData('parallax', { pace, home });

/** Every frame. `calm` (reduced motion) leaves every layer on its painted place. */
export function slide(objects: Phaser.GameObjects.GameObject[], centre: Point, calm: boolean) {
  for (const o of objects) {
    const p = o.getData?.('parallax') as { pace: number; home: Point } | undefined;
    if (p) (o as Phaser.GameObjects.Container).setPosition(calm ? 0 : shift(p.pace, centre.x, p.home.x), calm ? 0 : shift(p.pace, centre.y, p.home.y));
  }
}
