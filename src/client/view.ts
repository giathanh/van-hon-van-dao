// How much of the map the canvas shows, and with how many pixels. Pure numbers, no Phaser (test/view.test.ts).
// The server sends only what is near, by the widest view possible here: change VIEW_H, MAX_VIEW_W or the zooms together with src/server/view-range.ts.
// The game thinks in a view VIEW_H high. The canvas holds `sharpness` real pixels for each of those, and the camera zooms by the same factor.

export const VIEW_H = 800;
/** How much larger than one map pixel the world is drawn, as the player picks it. A figure (82 px) takes 9%, 10% or 12% of the height of the view. */
export const ZOOM_LEVELS = [{ name: 'Xa', zoom: 0.85 }, { name: 'Vừa', zoom: 1 }, { name: 'Gần', zoom: 1.2 }] as const;
export const DEFAULT_LEVEL = 1;
/** The saved choice, or the default when nothing sensible was saved. */
export const zoomLevel = (saved: string | null) => ZOOM_LEVELS.findIndex(l => l.name === saved) < 0 ? DEFAULT_LEVEL : ZOOM_LEVELS.findIndex(l => l.name === saved);
export const LOGIN_ZOOM = 1.12;
/** The narrowest view, for a window taller than 5:4. A 4:3 tablet is still filled from edge to edge. */
export const MIN_VIEW_W = 1000;
/** The widest view, so that a very wide window does not stretch the canvas without end. */
export const MAX_VIEW_W = 1920;
/** Canvas pixels per view pixel, at most. A 4K or Retina window would otherwise be 2.4 to 2.7: twice the pixels for little more detail, as figures are drawn from 246 px art. */
const MAX_SHARP = 2, MAX_SHARP_TOUCH = 1.5;

export const viewWidth = (width: number, height: number, zoom = 1, mapWidth = 1600) =>
  Math.round(Math.min(MAX_VIEW_W, mapWidth * zoom, Math.max(MIN_VIEW_W, VIEW_H * width / height)));

/** One canvas pixel per screen pixel up to the cap, and never fewer than the view has. */
export function sharpness(width: number, height: number, dpr: number, touch: boolean, view = viewWidth(width, height)): number {
  const fit = Math.min(width / view, height / VIEW_H) * dpr; // the canvas is fitted into the window
  return Math.min(touch ? MAX_SHARP_TOUCH : MAX_SHARP, Math.max(1, fit));
}

/** What a camera shows of the objects that do not scroll. Zoom grows them around the middle of the screen, so the corners are not at 0 and `width`. */
export function fixedView(cam: { width: number; height: number; zoom: number }) {
  const width = cam.width / cam.zoom, height = cam.height / cam.zoom;
  return { x: (cam.width - width) / 2, y: (cam.height - height) / 2, width, height };
}
