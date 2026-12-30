// What the player's own ultimate does to the figures it touches, on this screen only: both hold still for an instant, then the monster is thrown back and returns.
// Pure numbers of the time since the hit, so nothing can add up or stay behind. Server positions never change: only the image moves inside its container.
import type { Act } from './animator';
import type { Blow } from './ult-beat';

/** The latest ultimate that touched a figure. `x`, `y`: unit vector away from the attacker, 0 for one that is not pushed. */
export type Hit = { at: number; x: number; y: number };

export const STOP_MS = 65, PUSH_PX = 12, PUSH_MS = 200;
const OUT_MS = 40; // thrown out fast, then back until PUSH_MS

export const stops = (b: Blow) => b.own && !b.lean && !b.calm;

/** The hit of a blow from `from` to `to`. A hit that is still playing goes on, so many blows never add up. A boss is too heavy to move. */
export function hitBy(old: Hit | undefined, now: number, from: { x: number; y: number }, to: { x: number; y: number }, moves: boolean): Hit {
  if (old && now - old.at < PUSH_MS) return old;
  const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy);
  return { at: now, x: moves && d ? dx / d : 0, y: moves && d ? dy / d : 0 };
}

/** How far the image is from its place: 0 while it holds still, out, and back to exactly 0. */
export function pushOf(hit: Hit | undefined, now: number): { x: number; y: number } {
  const t = hit ? now - hit.at - STOP_MS : -1;
  if (!hit || t <= 0 || t >= PUSH_MS - STOP_MS) return { x: 0, y: 0 };
  const px = PUSH_PX * Math.sin(Math.PI / 2 * (t < OUT_MS ? t / OUT_MS : (PUSH_MS - STOP_MS - t) / (PUSH_MS - STOP_MS - OUT_MS)));
  return { x: hit.x * px, y: hit.y * px };
}

/** The time a figure's pose has reached: `now` less the part of the pause since `start`. The wind-up of a boss keeps real time, as its red zone does. */
export function poseTime(now: number, hit: Hit | undefined, act?: Pick<Act, 'pose' | 'start'>): number {
  if (!hit || act?.pose === 'charge') return now;
  return now - Math.max(0, Math.min(now, hit.at + STOP_MS) - Math.max(hit.at, act?.start ?? hit.at));
}
