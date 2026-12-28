// Events of the world clock and the weather (issue #241): when they happen and what there is to get. Pure rules, shared with the
// client; only the server makes anything appear or pays for it.
import { DAY_MS, hourAt, midnightOf } from './world-clock.js';
import { SPELL_MS, weatherAt } from './weather.js';

const MINUTE_MS = 60_000;
/** A rare beast that comes out in an evening thunderstorm. Its health and reward are those of `crowd` hunters. */
export const STORM_BEAST = { id: 'storm-beast', name: 'Lôi Văn Thú', map: 'sea', level: 12, x: 450, y: 275, hp: 3000, crowd: 5 };
/** A rare herb that grows for a while after midnight. Everybody may pick it once a night. */
export const NIGHT_HERB = { name: 'Dạ Linh Thảo', map: 'sect', x: 300, y: 310, reach: 90, herbs: 5 };
/** The beast only answers a storm in these hours, Vietnam time: about three spells a day, over before the 20:00 world boss. */
export const STORM_HOURS = { from: 17, to: 20 };
export const STORM_WARN_MS = 5 * MINUTE_MS;
export const HERB_WARN_MS = 10 * MINUTE_MS;
export const HERB_STAY_MS = 30 * MINUTE_MS;

/** One occurrence. `at`, the moment it begins, also identifies it in the database. */
export type EventTurn = { at: number; here: boolean };

/** Whether the spell that begins at `at` brings the beast out. */
const bringsBeast = (at: number) => hourAt(at) >= STORM_HOURS.from && hourAt(at) < STORM_HOURS.to && weatherAt(STORM_BEAST.map, at) === 'giong';
/** The beast's thunderstorm going on, or the one about to break over its map. */
export function stormTurn(now: number): EventTurn | undefined {
  const at = Math.floor(now / SPELL_MS) * SPELL_MS, next = at + SPELL_MS;
  if (bringsBeast(at)) return { at, here: true };
  return next - now <= STORM_WARN_MS && bringsBeast(next) ? { at: next, here: false } : undefined;
}
/** Tonight's herb, growing or about to. */
export function herbTurn(now: number): EventTurn | undefined {
  const midnight = Math.round(midnightOf(now)); // midnightOf() goes through fractions of an hour
  if (now - midnight < HERB_STAY_MS) return { at: midnight, here: true };
  return midnight + DAY_MS - now <= HERB_WARN_MS ? { at: midnight + DAY_MS, here: false } : undefined;
}
export const minutesTo = (turn: EventTurn, now: number) => Math.ceil((turn.at - now) / MINUTE_MS);
