// How much of other players is drawn when many of them share the screen (issue #387): their skills, and the figures themselves.
// Numbers and rules only, no Phaser. Our own skills never pass through here; skill-tiers.ts decides those.
import type { Level, Plan } from './skill-tiers';

/** 0: a few people. 3: a crowd, where a skill is only the path of the blow and the point it touches. */
export type Step = 0 | 1 | 2 | 3;
/** What one cast of somebody else draws. */
export type OtherLook = {
  size: number; alpha: number; // against the same skill cast by the player on this screen
  phantoms: number; // at most this many
  aura: boolean; // the nascent soul and the seal behind the caster
  ring: boolean; // the formation under the feet
  art: boolean; // the picture of the skill; without it, the path and the touch alone
  over: boolean; // that picture may lie over the figures
  sparks: number; // share of the sparks
  words: boolean; // the name of the skill, and its damage
};
/** The one table to tune. `from`: how many other players on screen start the step. */
export const OTHER_LOOKS: readonly (OtherLook & { from: number })[] = [
  { from: 0, size: 0.8, alpha: 0.8, phantoms: 3, aura: true, ring: true, art: true, over: true, sparks: 0.5, words: true },
  { from: 5, size: 0.68, alpha: 0.65, phantoms: 2, aura: false, ring: true, art: true, over: false, sparks: 0.35, words: true },
  { from: 13, size: 0.55, alpha: 0.5, phantoms: 0, aura: false, ring: true, art: true, over: false, sparks: 0.2, words: false },
  { from: 25, size: 0.45, alpha: 0.45, phantoms: 0, aura: false, ring: false, art: false, over: false, sparks: 0, words: false },
];
/** What "full" shows while few people are around. */
export const FULL_LOOK: OtherLook = { size: 0.9, alpha: 0.9, phantoms: 9, aura: true, ring: true, art: true, over: true, sparks: 0.8, words: true };
const LAST = 3 satisfies Step;
/** A step ends only when this many people fewer than it starts with are left. */
export const STEP_SLACK = 2;

/** The step for `others` people on screen, coming from `before`. */
export function crowdStep(others: number, before: Step): Step {
  let step = before;
  while (step < LAST && others >= OTHER_LOOKS[step + 1].from) step++;
  while (step > 0 && others < OTHER_LOOKS[step].from - STEP_SLACK) step--;
  return step;
}
/** The step that is drawn. "Full" always shows one more than "auto" and ignores the frame rate; "lean" never goes above step 2. `plain`: the caster is not among those drawn in full. */
export function shownStep(level: Level, step: Step, slow: boolean, plain = false): Step {
  if (plain) return LAST;
  if (level === 'full') return Math.max(0, step - 1) as Step;
  return Math.max(level === 'lean' ? 2 : 0, Math.min(LAST, step + (slow ? 1 : 0))) as Step;
}

export const otherLook = (level: Level, step: Step, slow: boolean, plain = false): OtherLook =>
  level === 'full' && step === 0 && !plain ? FULL_LOOK : OTHER_LOOKS[shownStep(level, step, slow, plain)];

/** The layers of somebody else's cast. Never the domain: it darkens the ground for everybody. */
export const otherPlan = (plan: Plan, look: OtherLook): Plan => ({
  ...plan, size: look.size, scale: plan.scale * look.size, trail: false, domain: 0, rocks: 0, bolts: 0,
  ring: look.ring ? plan.ring * look.size : 0, sigil: look.aura && plan.sigil, spirit: look.aura ? plan.spirit * look.size : 0,
  phantoms: Math.min(plan.phantoms, look.phantoms),
});

/** How far in front of the middle of the target a blow touches, so that thirty of them stand around a boss and not on its face. */
const TOUCH_PX = 34;
export function touchPoint({ x, y, tx, ty }: { x: number; y: number; tx: number; ty: number }): { x: number; y: number } {
  const dx = x - tx, dy = y - ty, d = Math.hypot(dx, dy), k = d ? Math.min(TOUCH_PX, d / 2) / d : 0;
  return { x: tx + dx * k, y: ty + dy * k };
}

type View = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
/** Whether a point is in the view or at most `margin` outside. */
export const inView = (view: View, { x, y }: Point, margin: number) => x > view.x - margin && x < view.x + view.width + margin && y > view.y - margin && y < view.y + view.height + margin;
/** The server tells the whole map about a cast. This far outside the view nothing of it can be seen. */
export const CAST_MARGIN = 260;
export const castInView = (view: View, { x, y, tx, ty }: { x: number; y: number; tx: number; ty: number }) => inView(view, { x, y }, CAST_MARGIN) || inView(view, { x: tx, y: ty }, CAST_MARGIN);

/** How many people are drawn in full besides ourselves and our party, how much nearer somebody must be to take the place of another, and how often this is decided. */
export const CLEAR = { people: 30, stickPx: 70, everyMs: 250 };
export type Neighbour = { id: string; distance: number; party: boolean };
/** Who is drawn in full. `before` is the last answer: those people count as `stickPx` nearer, so nobody at the edge flickers. */
export function clearPeople(others: Iterable<Neighbour>, before: ReadonlySet<string>, { people, stickPx } = CLEAR): Set<string> {
  const clear = new Set<string>(), rest: { id: string; reach: number }[] = [];
  for (const { id, distance, party } of others) { if (party) clear.add(id); else rest.push({ id, reach: distance - (before.has(id) ? stickPx : 0) }); }
  if (rest.length > people) rest.sort((a, b) => a.reach - b.reach || (a.id < b.id ? -1 : 1));
  for (const { id } of rest.slice(0, people)) clear.add(id);
  return clear;
}
