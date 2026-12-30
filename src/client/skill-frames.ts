// The eight drawn frames of each skill: timing and place. Numbers only, no Phaser: test/skill-frames.test.ts loads this file.
import { FOOT, depthAt, spellSlug } from './fx';

/** Frames 0-3 gather and strike out, 4 touches the target, the rest breaks up. */
export const CONTACT = 4;

/** How long one frame stays, from the pace the art was approved at: 0.4 s for a plain blow, 0.6 s for Q, W and E, 1 s for R. */
export const frameMs = (skill: string) => (skill === 'normal' ? 50 : skill === 'r' ? 125 : 75);
/** Ms the frames before contact take. The hit lands `lead` ms from now, usually sooner than the art would like, so they run faster rather than make the player wait. */
export const gatherMs = (skill: string, lead: number) => Math.min(lead, CONTACT * frameMs(skill));
/** Healing has no flight to cover its first frames. */
export const HEAL_LEAD = 200;

const SIZE = (skill: string) => (skill === 'normal' ? 128 : skill === 'r' ? 256 : 192);
/** Row of the frame that lies on the ground, by frame size. */
const GROUND_ROW: Record<number, number> = { 128: 102, 192: 153, 256: 214 };
/** These two fly level and were drawn high in the frame: this row goes through the middle of the body instead. */
const FLIGHT_ROW: Record<string, number> = { 'xuyen-van-than-tien': 57, 'pha-quan-nhat-kich': 60 };
/** Rock is solid, so this one rises beside its caster. `edge`: first column with rock in it. */
const BESIDE: Record<string, { edge: number }> = { 'son-bang': { edge: 18 } };
const BODY = 30; // half the width of a figure, px
/** The nascent soul makes skill-tiers.ts shrink R; its frames have more air around them than the old stills. */
const ULT_SCALE = 1.3;

export type Spot = { x: number; y: number; originY: number; scale: number; flip: boolean; depth: number };
/** Where the frames of a cast go. `ground`: where the target's feet are. `big`: the target is large enough to hide what is behind it. */
export function spellSpot(name: string, skill: string, v: { x: number; y: number; tx: number; ty: number }, tierScale: number, ground: number, big = false): Spot {
  const size = SIZE(skill), scale = tierScale * (skill === 'r' ? ULT_SCALE : 1), flip = v.tx < v.x, key = spellSlug(name);
  const behind = depthAt(Math.min(v.y, v.ty)) - 0.0003; // behind both figures: neither is ever covered
  const beside = Object.hasOwn(BESIDE, key) ? BESIDE[key] : undefined;
  if (beside) return { x: v.x + (flip ? -1 : 1) * (BODY + (size / 2 - beside.edge) * scale), y: v.y + FOOT, originY: GROUND_ROW[size] / size, scale, flip, depth: behind };
  const flight = Object.hasOwn(FLIGHT_ROW, key) ? FLIGHT_ROW[key] : 0;
  const reachesCaster = Math.abs(v.tx - v.x) < size / 2 * scale + BODY && Math.abs(v.ty - v.y) < size * scale;
  return { x: v.tx, y: flight ? ground - FOOT : ground, originY: (flight || GROUND_ROW[size]) / size, scale, flip, depth: (big || skill === 'normal') && !reachesCaster ? 15 : behind };
}
