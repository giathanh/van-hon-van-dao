import { defendedHp } from './defense-rules.js';
// When the world boss comes, how strong it is and what is said about it. Pure rules, shared with the client.
import { DAY_MS, HOUR_MS, midnightOf } from './world-clock.js';

const MINUTE_MS = 60_000;
export const WORLD_BOSS_ID = 'world-boss';
export const WORLD_BOSS = { id: WORLD_BOSS_ID, name: 'Cổ Lôi Giao', map: 'sea', level: 18, x: 800, y: 500, boss: true };
export const WORLD_BOSS_HP = defendedHp(20_000, WORLD_BOSS), WORLD_BOSS_HP_PER_EXTRA = defendedHp(10_000, WORLD_BOSS); // the second fighter and every one after adds the latter
const HOURS = [12, 20, 22]; // Vietnam time, on the world clock
const WARN_MS = 10 * MINUTE_MS;
const STAY_MS = 30 * MINUTE_MS;

/** One appearance of the boss. `at`, the moment it comes, also identifies it in the database. */
export type BossTurn = { at: number; here: boolean };
/** The appearance going on or announced at `now`. */
export function bossTurn(now: number): BossTurn | undefined {
  const midnight = Math.round(midnightOf(now)); // midnightOf() goes through fractions of an hour
  const starts = [...HOURS.map(h => midnight + h * HOUR_MS), midnight + DAY_MS + HOURS[0] * HOUR_MS];
  const at = starts.find(t => now >= t && now < t + STAY_MS) ?? starts.find(t => now >= t - WARN_MS && now < t);
  return at === undefined ? undefined : { at, here: now >= at };
}
export const minutesUntil = (turn: BossTurn, now: number) => Math.ceil((turn.at - now) / MINUTE_MS);
export const BOSS_HOURS_TEXT = `${HOURS.slice(0, -1).join(', ')} và ${HOURS.at(-1)} giờ`;
