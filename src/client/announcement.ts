// The admins' announcement as the HUD receives it, which one this machine has closed, and where its banner stands.
// Pure on purpose (no DOM at load time): test/announcement.test.ts loads this file directly.
import type { Announcement } from '../server/moderation-rules';

export const CLOSED_ANNOUNCEMENT_KEY = 'cuutieu-announcement-closed';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Reads WorldState.announcement. */
export function readAnnouncement(raw: string | undefined): Announcement | undefined {
  if (!raw) return undefined;
  try {
    const a = JSON.parse(raw);
    return typeof a?.id === 'string' && typeof a.text === 'string' ? a : undefined;
  } catch { return undefined; }
}

export function isClosed(store: Store | undefined, id: string): boolean {
  try { return store?.getItem(CLOSED_ANNOUNCEMENT_KEY) === id; } catch { return false; }
}
export function rememberClosed(store: Store | undefined, id: string) {
  try { store?.setItem(CLOSED_ANNOUNCEMENT_KEY, id); } catch { /* stays closed until the page is left */ }
}

export type Box = { left: number; right: number; top: number; bottom: number };
const across = (a: { left: number; right: number }, b: Box) => b.bottom > b.top && b.right > a.left && b.left < a.right;

/** The first height at or below `start` where a strip of `height` between `left` and `right` covers none of the obstacles. */
export function clearTop(strip: { left: number; right: number; height: number }, start: number, obstacles: Box[], gap = 8): number {
  let top = start;
  for (const o of [...obstacles].sort((a, b) => a.top - b.top)) {
    if (!across(strip, o)) continue;
    if (o.bottom + gap > top && o.top < top + strip.height + gap) top = o.bottom + gap;
  }
  return top;
}

/** Where the controls at the bottom begin under this strip. */
export function floorUnder(strip: { left: number; right: number }, controls: Box[], height: number): number {
  return Math.min(height, ...controls.filter(c => across(strip, c)).map(c => c.top));
}

export type Spot = { left: number; top: number; width: number; room: number };
/**
 * A free place for the banner: its own column first, then other columns of the screen.
 * `heightAt` measures the banner at a given width. Undefined when nothing fits.
 */
export function findSpot(home: { left: number; top: number; width: number }, screen: { width: number; height: number },
  obstacles: Box[], controls: Box[], heightAt: (width: number) => number, gap = 8): Spot | undefined {
  const edge = 10, full = screen.width - 2 * edge;
  const columns: { left: number; width: number }[] = [home];
  const add = (left: number, width: number) => {
    if (width >= Math.min(200, home.width) && left >= edge && left + width <= screen.width - edge + 0.5) columns.push({ left, width });
  };
  add(edge, home.width); add(screen.width - edge - home.width, home.width); add(edge, full);
  // Beside each obstacle, as wide as the space left over.
  for (const o of obstacles) {
    add(o.right + gap, screen.width - edge - (o.right + gap));
    add(edge, o.left - gap - edge);
    for (const p of obstacles) if (p.left > o.right) add(o.right + gap, p.left - o.right - 2 * gap);
  }
  const heights = new Map<number, number>();
  let best: Spot | undefined;
  for (const [i, c] of columns.entries()) {
    const width = Math.min(c.width, Math.max(home.width, i === 0 ? home.width : 560));
    const left = c.left + (c.width - width) / 2;
    if (!heights.has(width)) heights.set(width, heightAt(width));
    const height = heights.get(width)!, strip = { left, right: left + width, height };
    const top = clearTop(strip, home.top, obstacles, gap), floor = floorUnder(strip, controls, screen.height);
    if (top + height + gap > floor) continue;
    // Opened by the player, it may grow over what stands below, down to the controls.
    const spot = { left, top, width, room: floor - gap - top };
    if (i === 0) return spot;
    if (!best || spot.top < best.top) best = spot;
  }
  return best;
}

/** What the banner shows. hud.ts draws it on the page. */
export interface BannerView {
  show(a: Announcement, kind: string): void;
  hide(): void;
  speak(text: string): void;
  aside(on: boolean): void;
  expand(on: boolean): void;
}

/** The banner of one page: one line in the chat per announcement, and a closed one stays closed on this machine. */
export class Banner {
  private current: Announcement | undefined;
  private closed = '';
  private open = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private view: BannerView;
  private log: (kind: string, text: string) => void;
  private kinds: Record<string, string>;
  private store: () => Store | undefined;
  constructor(view: BannerView, log: (kind: string, text: string) => void, kinds: Record<string, string>, store: () => Store | undefined) {
    this.view = view; this.log = log; this.kinds = kinds; this.store = store;
  }
  update(raw: string | undefined) {
    const next = readAnnouncement(raw);
    if (next?.id === this.current?.id) return;
    this.current = next; this.hide();
    if (!next || next.id === this.closed || isClosed(this.store(), next.id)) return;
    const kind = Object.hasOwn(this.kinds, next.kind) ? this.kinds[next.kind] : 'Thông báo';
    this.view.show(next, kind);
    this.log(kind, next.text);
    // A moment later, so that screen readers have seen the live region of a HUD that has just appeared.
    this.timer = setTimeout(() => this.view.speak(`Thông báo ${kind}: ${next.text}`), 300);
  }
  close() {
    if (this.current) { this.closed = this.current.id; rememberClosed(this.store(), this.closed); }
    this.hide();
  }
  toggle() { this.open = !this.open; this.view.expand(this.open); }
  /** Steps aside while a boss warns, so that the banner never covers the red zone. */
  warning(on: boolean) { this.view.aside(on); }
  reset() { this.current = undefined; this.hide(); }
  private hide() {
    clearTimeout(this.timer);
    this.open = false; this.view.expand(false);
    this.view.hide(); this.view.speak('');
  }
}
