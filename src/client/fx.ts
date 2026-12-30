// No Phaser import here: test/fx.test.ts loads this file directly.

export const FOOT = 42; // a character's feet are this far below its centre
export const FIGURE_SCALE = 0.34; // every figure frame is drawn at this scale, whatever pose it shows
export const WALK_CANVAS_H = 246; // walk frames share this canvas height, feet on its bottom edge
/** Vertical origin of a figure frame. Đạo Ảnh cast frames sit on taller canvases than walk frames, so the origin
 *  moves to keep their feet exactly where the walk frames' feet are (WALK_CANVAS_H / 2 below the centre). */
export const figureOriginY = (key: string, canvasH: number) => key.startsWith('cast-') && canvasH > 0 ? 1 - WALK_CANVAS_H / 2 / canvasH : 0.5;
/** Keep even the southern bank of the tallest map below airborne effects (6.2 and up). */
export const depthAt = (y: number) => 5 + y / 2500;
/** Draw order of a monster whose centre is at `y`: the same Y scale as props, NPCs and players on every map. */
export const monsterDepth = (y: number) => depthAt(y);
/** Farm speech bubbles sit above the light layer (8) and the weather (8.2), just under names (8.4), so they read at night. */
export const BUBBLE_DEPTH = 8.3;

/** Art shown where a skill lands. Fixed per weapon and skill, so a move always looks the same. */
export const HIT_FX: Record<string, { normal: string; q: string; w: string; r: string }> = {
  'Kiếm': { normal: 'fx3-ice-14', q: 'fxdark-15', w: 'fxdark-4', r: 'fx-swordarray' },
  'Đao': { normal: 'fxfire-10', q: 'fxfire-1', w: 'fxfire-7', r: 'fxdark-7' },
  'Trượng': { normal: 'fxwater-4', q: 'fxwater-1', w: 'fx4-nature-2', r: 'fx-waterdragon' },
  'Quyền': { normal: 'fxfire-9', q: 'fx-earthspike', w: 'fx3-fire-7', r: 'fx-palm' },
  'Cung': { normal: 'fxwater-7', q: 'fxdark-2', w: 'fxwater-5', r: 'fx-phoenix' },
  'Quạt': { normal: 'fxwater-2', q: 'fxwater-13', w: 'fx4-nature-6', r: 'fxwater-14' },
  'Thương': { normal: 'fxfire-13', q: 'fxfire-4', w: 'fxfire-15', r: 'fxfire-11' },
  'Bút': { normal: 'fxdark-1', q: 'fxdark-3', w: 'fxdark-5', r: 'fx3-dark-15' },
};
/** Boss ultimates arrive with the weapon `Đao`, but keep their own art. */
export const BOSS_FX = 'fx-meteor';
export function hitFx(weapon: string, skill: string): string {
  const set = Object.hasOwn(HIT_FX, weapon) ? HIT_FX[weapon] : HIT_FX['Kiếm'];
  return Object.hasOwn(set, skill) ? set[skill as keyof typeof set] : set.normal;
}

export const SPELL_FRAMES = 8;
export const spellSlug = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replaceAll('đ', 'd').replaceAll(' ', '-');
/** The drawn frames of a skill, by its Vietnamese name. They replace HIT_FX once their atlas has loaded; placed and timed by skill-frames.ts. */
export const spellFrames = (name: string) => Array.from({ length: SPELL_FRAMES }, (_, i) => `${spellSlug(name)}-${i}`);
/** The atlas with the five skills of a weapon. */
export const spellAtlas = (weapon: string) => `chieu-${spellSlug(weapon)}`;

/** Art that flies from the hand to the target, one look per weapon family. */
const FLIGHT_ART: Record<string, string> = {
  'Kiếm': 'fx-sword', 'Đao': 'fx-fireball', 'Trượng': 'fx-ice', 'Quyền': 'fx-fireball',
  'Cung': 'fx-arrow', 'Quạt': 'fx-ice', 'Thương': 'fx-spear', 'Bút': 'fx-ink',
};
export const flightArt = (weapon: string) => Object.hasOwn(FLIGHT_ART, weapon) ? FLIGHT_ART[weapon] : 'fx-sword';

// Which way the art points as drawn, in degrees (0 = right, -90 = up).
const ART_HEADING: Record<string, number> = { 'fx-sword': -150, 'fx-ice': -90 };
/** Sprite angle that makes the art's tip lead along (dx, dy). */
export const flightAngle = (key: string, dx: number, dy: number) => Math.atan2(dy, dx) * 180 / Math.PI - (ART_HEADING[key] ?? 0);

/** Short enough that the hit still answers the key press, longer for a farther target. */
export const flightMs = (dx: number, dy: number) => Math.round(Math.min(160, Math.max(80, Math.hypot(dx, dy) * 0.8)));

/** A skill leaves the hand once the body has drawn back: the first attack frame of poses.ts lasts this long. Ordinary blows have their own times, BEATS in poses.ts. */
export const RELEASE_MS = 90;
/** Where it leaves from: an arm's length towards the target and below the face, or halfway to a target that is closer. */
export function handAt(x: number, y: number, tx: number, ty: number): { x: number; y: number } {
  const dx = tx - x, dy = ty - y, reach = Math.min(34, Math.hypot(dx, dy) / 2), a = Math.atan2(dy, dx);
  return { x: x + Math.cos(a) * reach, y: y - 4 + Math.sin(a) * reach };
}

/** Hit art drawn growing out of the ground. It stands at the target's feet; everything else hangs over the target. */
const GROUND_FX = new Set(['fxwater-1', 'fxwater-14', 'fxfire-1', 'fxfire-7', 'fxfire-15', 'fx-earthspike', 'fx3-fire-7']);
export const fromGround = (key: string) => GROUND_FX.has(key);

/** The still image of a figure. Players and spirit forms are drawn mid-stride in frame 0, so they stand in frame 1, where the feet are together. */
export const standFrame = (look: string) => look.replace(/^((?:ao\|.+\|)?(?:anim-.+|charf?-(?:down|left|right|up)))-0$/, '$1-1');
