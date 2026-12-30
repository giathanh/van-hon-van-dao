// How much of the map the canvas shows, and with how many pixels. Pure numbers, no Phaser (test/view.test.ts).
// The game thinks in a view VIEW_H high. The canvas holds `sharpness` real pixels for each of those, and the camera zooms by the same factor.

export const VIEW_H = 800;
/** How much larger than one map pixel the world is drawn. A figure (82 px) takes 11.7% of the height of the view. */
export const WORLD_ZOOM = 1.15;
/** On trial with the V4 drafts only (?art=v4): a figure takes 24% of the height. The normal game keeps WORLD_ZOOM until the owner chooses. */
export const CLOSE_ZOOM = 2.36;
export const worldZoom = (search: string) => new URLSearchParams(search).get('art') === 'v4' ? CLOSE_ZOOM : WORLD_ZOOM;
export const LOGIN_ZOOM = 1.12;
/** At WORLD_ZOOM this shows 1600 map pixels, the width of the narrowest maps. */
export const MAX_VIEW_W = 1600 * WORLD_ZOOM;
/** Canvas pixels per view pixel, at most. A 4K or Retina window would otherwise be 2.4 to 2.7: twice the pixels for little more detail, as figures are drawn from 246 px art. */
const MAX_SHARP = 2, MAX_SHARP_TOUCH = 1.5;

export const viewWidth = (width: number, height: number) => Math.round(Math.min(MAX_VIEW_W, Math.max(1280, VIEW_H * width / height)));

/** One canvas pixel per screen pixel up to the cap, and never fewer than the view has. */
export function sharpness(width: number, height: number, dpr: number, touch: boolean): number {
  const fit = Math.min(width / viewWidth(width, height), height / VIEW_H) * dpr; // the canvas is fitted into the window
  return Math.min(touch ? MAX_SHARP_TOUCH : MAX_SHARP, Math.max(1, fit));
}

/** What a camera shows of the objects that do not scroll. Zoom grows them around the middle of the screen, so the corners are not at 0 and `width`. */
export function fixedView(cam: { width: number; height: number; zoom: number }) {
  const width = cam.width / cam.zoom, height = cam.height / cam.zoom;
  return { x: (cam.width - width) / 2, y: (cam.height - height) / 2, width, height };
}
