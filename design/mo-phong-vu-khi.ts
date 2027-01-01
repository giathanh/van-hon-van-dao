// How fast each weapon kills, before and after the coefficients of src/server/weapon-rules.ts (#374).
// Run: pnpm run build:server && node design/mo-phong-vu-khi.ts
// One player, one target in reach for RUN: the strongest strike that is ready and affordable goes out first, no healing.
// A later rule (critical hits, armour, damage over time, areas) is one more Strike beside `after`: compare(before, mine) reports it the same way.
import { resolveDamage } from '../dist-server/damage-rules.js';
import { arenaStats } from '../dist-server/battlefield.js';
import { SKILLS, mpRegen, plainCast } from '../dist-server/rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';
import { MONSTERS } from '../dist-server/world.js';
import { gearAt } from './mo-phong-tu-vi.ts';

const STEP = 50, REGEN_MS = 1100, RUN = 120_000;
export const LIMIT_PCT = 12; // how far a weapon may drift from what it was

export type Fighter = { power: number; bonus: number; maxMp: number };
export type Blow = Fighter & { weapon: string; skill: string; now: number; multiplier?: number };
/** What one cast does to the target: one part that lands at once, or several with `after` ms. Keep no state between casts here:
 *  `pending` holds the parts of earlier casts still to come, and may be changed (a refreshed poison drops its old ticks). */
export type Part = { damage: number; after?: number; tag?: string };
export type Pending = { at: number; damage: number; tag?: string };
export type Strike = (blow: Blow, pending: Pending[]) => Part[];

const SKILLS_TRIED = ['r', 'q', 'w', 'normal'];
/** The rules before #374, written out on purpose: every weapon added its whole strength to every strike. */
const BASE: Record<string, number> = { normal: 16, q: 24, w: 20, r: 52 };
export const before: Strike = ({ weapon, skill, power, bonus }) => [{ damage: skill === 'r' && weapon === 'Trượng' ? 0 : BASE[skill] + power + bonus }];
export const after: Strike = (blow) => [{ damage: resolveDamage(blow).finalDamage }];

/** #375: the same with critical hits, as the average of 100 even rolls. That is exact, because the chances are whole percents. */
export const withCrits: Strike = (blow) => [{ damage: Array.from({ length: 100 }, (_, i) => resolveDamage({ ...blow, roll: (i + 0.5) / 100 }).finalDamage).reduce((a, b) => a + b) / 100 }];

/** Damage per second against one target. `gap` is the least time between two presses: 0 for a fast player, 500 for the auto-farm.
 *  `cast`: cooldown, spirit power and multiplier of each skill, for a character that grew its skills (mo-phong-dai-canh.ts). */
export function damagePerSecond(weapon: string, fighter: Fighter, strike: Strike, gap = 0, cast = (skill: string) => plainCast(weapon, skill), run = RUN): number {
  const casts = Object.fromEntries(SKILLS_TRIED.map((skill) => [skill, cast(skill)]));
  const worth = (skill: string) => strike({ ...fighter, weapon, skill, now: 0, multiplier: casts[skill].multiplier }, []).reduce((sum, x) => sum + x.damage, 0);
  const order = SKILLS_TRIED.map((skill) => ({ skill, worth: worth(skill) })).filter((x) => x.worth > 0).sort((a, b) => b.worth - a.worth).map((x) => x.skill);
  const ready: Record<string, number> = {};
  let pending: Pending[] = [], mp = fighter.maxMp, next = 0, dealt = 0;
  for (let now = 0; now < run; now += STEP) {
    if (now % REGEN_MS < STEP) mp = Math.min(fighter.maxMp, mp + mpRegen(fighter.maxMp));
    for (const x of pending) if (x.at <= now) dealt += x.damage;
    pending = pending.filter((x) => x.at > now);
    for (const skill of order) {
      if (now < next || now < (ready[skill] ?? 0) || mp < casts[skill].mp) continue;
      mp -= casts[skill].mp; ready[skill] = now + casts[skill].cooldown; next = now + gap;
      for (const { damage, after = 0, tag } of strike({ ...fighter, weapon, skill, now, multiplier: casts[skill].multiplier }, pending)) {
        if (after) pending.push({ at: now + after, damage, tag }); else dealt += damage;
      }
    }
  }
  return dealt / (run / 1000);
}

/** The first, the middle and the last realm, in the gear of that realm, and the monster closest to its level. */
export const STAGES = [0, Math.floor(REALMS.length / 2), REALMS.length - 1].map((realm) => {
  const { power, bonus, maxMp } = derivedStats(REALMS[realm], 1, { equipment: gearAt(realm) });
  const far = (m: { level: number }) => Math.abs(m.level - realm - 1);
  const mob = MONSTERS.filter((m) => !m.boss).reduce((a, b) => (far(b) < far(a) ? b : a));
  return { stage: REALMS[realm], target: mob.name, hp: mob.maxHp, fighter: { power, bonus, maxMp } };
});
/** Huyết Sa gives everybody the same strength, so it is a fight of weapons alone. */
export const FIELD_STAGE = { stage: 'Huyết Sa', target: 'người chơi', hp: arenaStats.maxHp, fighter: arenaStats };

export type Row = { weapon: string; stage: string; target: string; gap: number; old: number; now: number; percent: number };
/** Seconds to take the target's health, averaged over a long fight, and how much longer that is than before. */
export const compare = (old: Strike = before, now: Strike = after, stages = [...STAGES, FIELD_STAGE], gaps = [0, 500]): Row[] =>
  stages.flatMap(({ stage, target, hp, fighter }) => Object.keys(SKILLS).flatMap((weapon) => gaps.map((gap) => {
    const a = hp / damagePerSecond(weapon, fighter, old, gap), b = hp / damagePerSecond(weapon, fighter, now, gap);
    return { weapon, stage, target, gap, old: a, now: b, percent: (b / a - 1) * 100 };
  })));

if (import.meta.main) {
  const rows = compare();
  console.table(rows.map((x) => ({ stage: x.stage, target: x.target, weapon: x.weapon, 'ms between presses': x.gap,
    'before (s)': x.old.toFixed(2), 'after (s)': x.now.toFixed(2), 'change %': x.percent.toFixed(1) })));
  const worst = rows.reduce((a, b) => (Math.abs(b.percent) > Math.abs(a.percent) ? b : a));
  console.log(`largest change: ${worst.weapon}, ${worst.stage}, ${worst.percent.toFixed(1)}% (limit ${LIMIT_PCT}%)`);
  const crits = compare(after, withCrits, STAGES).map((x) => x.percent); // not in Huyết Sa
  console.log(`critical hits change the time by ${Math.min(...crits).toFixed(1)}% to ${Math.max(...crits).toFixed(1)}%`);
  if (Math.abs(worst.percent) > LIMIT_PCT) process.exitCode = 1;
}
