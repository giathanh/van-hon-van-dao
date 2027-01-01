// How long a duel on Vấn Kiếm Đài lasts for each of the 64 pairs of weapons, heals included, and who wins (#376).
// Run: pnpm run build:server && node design/mo-phong-dau.ts
// Two players in reach of each other press without a pause: a heal as soon as it is not wasted, else the strongest strike that is ready and affordable.
// Real fights are longer, because nobody stays in reach all the time.
import { DUEL, duelDamage, duelHeal, verdict } from '../dist-server/duel-rules.js';
import {  SKILLS, plainCast, mpRegen } from '../dist-server/rules.js';

const STEP = 50, REGEN_MS = 1100; // TICK_MS of the room
export const SHORTEST_MS = 20_000;
/** Least time between two presses: 0 for somebody who holds every key down, 250 for a quick hand, 500 for a slow one. */
export const GAPS = [0, 250, 500];

type Side = { weapon: string; gap: number; heals: boolean; hp: number; mp: number; next: number; ready: Record<string, number>; order: string[] };
const fighter = (weapon: string, gap: number, heals: boolean): Side => ({
  weapon, gap, heals, hp: DUEL.stats.maxHp, mp: DUEL.stats.maxMp, next: 0, ready: {},
  order: ['normal', 'q', 'w', 'r'].filter((s) => duelHeal(weapon, s) === undefined).sort((a, b) => duelDamage(weapon, b) - duelDamage(weapon, a)),
});
/** Presses what is worth it at this moment and returns the damage dealt. */
function press(side: Side, now: number): number {
  let dealt = 0;
  for (const skill of [...(side.heals ? ['e', 'r'].filter((s) => duelHeal(side.weapon, s) !== undefined) : []), ...side.order]) {
    if (now < side.next || now < (side.ready[skill] ?? 0) || side.mp < plainCast(side.weapon, skill).mp) continue;
    const heal = duelHeal(side.weapon, skill);
    if (heal !== undefined && DUEL.stats.maxHp - side.hp < heal) continue;
    side.mp -= plainCast(side.weapon, skill).mp; side.ready[skill] = now + plainCast(side.weapon, skill).cooldown; side.next = now + side.gap;
    if (heal !== undefined) side.hp += heal; else dealt += duelDamage(side.weapon, skill);
  }
  return dealt;
}

export type Fight = { a: string; b: string; gap: number; heals: boolean; ms: number; winner: -1 | 0 | 1; ending: string };
export function fight(a: string, b: string, gap: number, heals = true): Fight {
  const sides: [Side, Side] = [fighter(a, gap, heals), fighter(b, gap, heals)];
  for (let now = 0; ; now += STEP) {
    if (now && now % REGEN_MS < STEP) for (const s of sides) s.mp = Math.min(DUEL.stats.maxMp, s.mp + mpRegen(DUEL.stats.maxMp));
    const dealt = sides.map((s) => press(s, now)); // both strike before either falls
    sides.forEach((s, i) => { s.hp = Math.max(0, s.hp - dealt[1 - i]); });
    const standing = (s: Side) => ({ hp: s.hp, maxHp: DUEL.stats.maxHp, awayMs: 0 });
    const end = verdict([standing(sides[0]), standing(sides[1])], now >= DUEL.fightMs);
    if (end) return { a, b, gap, heals, ms: now, ...end };
  }
}
const weapons = Object.keys(SKILLS);
/** All 64 pairs at each pace, with the heals, and without them as the quickest end there can be. */
export const allFights = (): Fight[] => [true, false].flatMap((heals) => GAPS.flatMap((gap) => weapons.flatMap((a) => weapons.map((b) => fight(a, b, gap, heals)))));
/** Only fights in which both heal: without heals the times are shown, but two players who never press E may well be quicker. */
export const tooShortOrLong = (fights: Fight[]) => fights.filter((f) => f.heals && (f.ms < SHORTEST_MS || f.ending === 'time'));

if (import.meta.main) {
  const fights = allFights(), seconds = (ms: number) => (ms / 1000).toFixed(1);
  for (const gap of GAPS) {
    console.log(`\n${gap} ms between presses, heals used: seconds, and who wins (row < column: the row loses)`);
    console.table(Object.fromEntries(weapons.map((a) => [a, Object.fromEntries(weapons.map((b) => {
      const f = fights.find((x) => x.a === a && x.b === b && x.gap === gap && x.heals)!;
      return [b, `${seconds(f.ms)} ${f.winner < 0 ? '=' : f.winner ? '<' : '>'}`];
    }))])));
  }
  for (const heals of [true, false]) for (const gap of GAPS) {
    const times = fights.filter((f) => f.heals === heals && f.gap === gap).map((f) => f.ms);
    console.log(`${heals ? 'with' : 'without'} heals, ${gap} ms: ${seconds(Math.min(...times))} to ${seconds(Math.max(...times))} s`);
  }
  console.log('\nwins of 7 opponents:', weapons.map((w) => `${w} ${GAPS.map((gap) => fights.filter((f) => f.a === w && f.b !== w && f.gap === gap && f.heals && f.winner === 0).length).join('/')}`).join(', '));
  const bad = tooShortOrLong(fights);
  console.log(bad.length ? `${bad.length} fights outside ${SHORTEST_MS / 1000}-${DUEL.fightMs / 1000} s` : 'every fight is between the limits');
  if (bad.length) { console.table(bad.slice(0, 20)); process.exitCode = 1; }
}
