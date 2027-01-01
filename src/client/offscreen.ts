// Phaser draws every object of the scene and updates every tween, wherever the camera looks. A map is larger than
// the screen, so decorations nobody can see are skipped. Pure logic: no Phaser import, so tests can drive it.

/** Data key of a decorative tween that only changes its object in place, so it may stop while nobody sees it. */
export const IDLE_TWEEN = 'idle-tween';

/** Slack around the view: the camera of the last frame is used, and small things drift around where they stand. */
const MARGIN = 120;

type View = { x: number; y: number; width: number; height: number };
type Tween = { isPaused(): boolean; pause(): unknown; resume(): unknown; isDestroyed?(): boolean };
export type Decor = {
  type: string; x: number; y: number; displayWidth?: number; displayHeight?: number; scrollFactorX?: number;
  cameraFilter: number; getData?(key: string): unknown;
};

// Only plain shapes whose position is on the map. Containers and texts keep their own rules.
const CULLED = new Set(['Image', 'Ellipse', 'Arc']);

/** Whether nothing of the object can be inside the view, whatever its origin, flip or angle. */
export function outside(view: View, o: Decor) {
  const reach = Math.hypot(o.displayWidth ?? 0, o.displayHeight ?? 0) + MARGIN;
  return o.x + reach < view.x || o.x - reach > view.x + view.width || o.y + reach < view.y || o.y - reach > view.y + view.height;
}

/**
 * Hides from this camera what it cannot see and stops its idle tween. `visible` and `alpha` are left to their owners.
 * `calm` is the reduced motion setting, which keeps tweens paused even on screen.
 */
export function cull(objects: readonly unknown[], camera: { id: number; worldView: View }, calm: boolean) {
  for (const o of objects as Decor[]) {
    // A parallax layer is drawn away from its map position.
    if (!CULLED.has(o.type) || (o.scrollFactorX ?? 1) !== 1) continue;
    const off = outside(camera.worldView, o);
    o.cameraFilter = off ? o.cameraFilter | camera.id : o.cameraFilter & ~camera.id;
    const tween = o.getData?.(IDLE_TWEEN) as Tween | undefined;
    if (!tween || tween.isDestroyed?.()) continue;
    if (off || calm) { if (!tween.isPaused()) tween.pause(); }
    else if (tween.isPaused()) tween.resume();
  }
}
