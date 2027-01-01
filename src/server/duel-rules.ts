// Vấn Kiếm Đài, a duel of two players who both agreed (#376): numbers and verdicts, shared by server and client. Pure, no imports besides
// other pure modules. The running matches are in duel.ts. Change a number here, then run design/mo-phong-dau.ts.
import { FIELD, arenaHealPct, arenaStats, fieldReach } from './battlefield.js';
import { resolveDamage } from './damage-rules.js';
import { healAmount } from './rules.js';

/** Provisional numbers. */
export const DUEL = {
  inviteMs: 30_000, // to answer an invitation
  inviteGapMs: 5000, // between two invitations of one player
  countdownMs: 3000, // in the arena before the first strike may land
  fightMs: 90_000,
  awayMs: 10_000, // out of the game for this long, all absences of a match together, loses it
  /** Percent of a strike that lands, heals are whole. Above 91 the quickest pair needs less than 20 seconds. */
  damagePct: 90,
  /** What the `r` of Trượng heals here, percent. At the 4 of Huyết Sa two slow players with Trượng are still standing when the time is up. */
  staffUltHealPct: 3,
  /** Everybody fights with the same body, whatever their realm and gear. */
  stats: arenaStats,
  /** Near enough to read each other, too far for any strike but the ultimate. Both are open ground of the secret realm. */
  starts: [{ x: 680, y: 620 }, { x: 920, y: 620 }],
};
const PREFIX = 'bicanh:vankiemdai-'; // supportParty() in WorldRoom.ts keeps allies out by the start of it
export const duelMap = (id: string) => PREFIX + id;
export const isDuelMap = (map: string) => map.startsWith(PREFIX);
/** The one question other rules should ask: is this player in a duel now, countdown included? */
export const inDuel = (p: { map: string } | undefined) => !!p && isDuelMap(p.map);
/** Any place where players fight each other: own numbers for everybody, no pills, no artifact, no meditation. Its name, '' elsewhere. */
export const arenaName = (map: string) => map === FIELD ? 'Huyết Sa' : isDuelMap(map) ? 'Vấn Kiếm Đài' : '';

/** As in Huyết Sa, everybody reaches as far as the sword. */
export const duelReach = fieldReach;
/** What a strike takes. Only the weapon and the first rank of a branch count. The effects on monsters (slow, root, stun, drain) stay out. */
export const duelDamage = (weapon: string, skill: string, multiplier = 1) =>
  Math.round(resolveDamage({ weapon, skill, multiplier, power: DUEL.stats.power, bonus: DUEL.stats.bonus }).finalDamage * DUEL.damagePct / 100);
export const duelHealPct = (weapon: string, skill: string, multiplier = 1) => {
  const pct = weapon === 'Trượng' && skill === 'r' ? DUEL.staffUltHealPct : arenaHealPct(weapon, skill);
  return pct === undefined ? undefined : pct * multiplier;
};
/** What a skill heals of the caster, undefined for one that strikes. */
export const duelHeal = (weapon: string, skill: string) => {
  const pct = duelHealPct(weapon, skill);
  return pct === undefined ? undefined : healAmount(DUEL.stats.maxHp, pct);
};

export type Outcome = 'win' | 'loss' | 'draw';
export type Ending = 'down' | 'time' | 'away';
export type Standing = { hp: number; maxHp: number; awayMs: number };
/** Who has won and why, or undefined while the duel goes on. `winner` is the place in `sides`, -1 for a draw.
 *  Call it once all blows of a moment have landed, so that two who fall together draw. */
export function verdict(sides: readonly [Standing, Standing], over: boolean): { winner: -1 | 0 | 1; ending: Ending } | undefined {
  const between = (lost: [boolean, boolean]): -1 | 0 | 1 => lost[0] === lost[1] ? -1 : lost[0] ? 1 : 0;
  const down = sides.map(s => s.hp <= 0) as [boolean, boolean];
  if (down[0] || down[1]) return { winner: between(down), ending: 'down' };
  const away = sides.map(s => s.awayMs >= DUEL.awayMs) as [boolean, boolean];
  if (away[0] || away[1]) return { winner: between(away), ending: 'away' };
  if (!over) return undefined;
  const [a, b] = sides.map(s => s.hp / s.maxHp);
  return { winner: a === b ? -1 : a > b ? 0 : 1, ending: 'time' };
}
export const outcomeOf = (winner: number, side: number): Outcome => winner < 0 ? 'draw' : winner === side ? 'win' : 'loss';

/** Saved in `state.duel`. `last` is the match counted most recently, so that a repeated write counts nothing twice. */
export type DuelRecord = { wins: number; losses: number; draws: number; last?: string };
/** Counts a match in once. */
export function countDuel(record: DuelRecord | undefined, match: string, outcome: Outcome): DuelRecord {
  const { wins = 0, losses = 0, draws = 0, last } = record ?? {};
  if (last === match) return { wins, losses, draws, last };
  return { wins: wins + Number(outcome === 'win'), losses: losses + Number(outcome === 'loss'), draws: draws + Number(outcome === 'draw'), last: match };
}
/** As the profile says it. */
export const duelRecordText = (record: Partial<DuelRecord> | undefined) => `${record?.wins ?? 0} thắng, ${record?.losses ?? 0} thua, ${record?.draws ?? 0} hòa`;

/** `duelCall` message: an invitation that waits for an answer, null when it is gone. */
export type DuelCall = { id: string; from: string; realm: string; ms: number } | null;
/** `duel` message, about once a second and at every turn of the match. */
export type DuelStatus =
  | { phase: 'ready' | 'fight'; ms: number; foe: string; foeId: string; /** how long the opponent may still stay away, when they are */ awayMs?: number }
  | { phase: 'over'; outcome: Outcome; ending: Ending; foe: string };
