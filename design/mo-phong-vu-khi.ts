import { BANDS, combatLevel } from '../dist-server/realms.js';
// How fast each weapon kills, before and after the coefficients of src/server/weapon-rules.ts (#374).
// Run: pnpm run build:server && node design/mo-phong-vu-khi.ts
// One player, one target in reach for RUN: the strongest strike that is ready and affordable goes out first, no healing.
// A later rule (critical hits, armour, damage over time, areas) is one more Strike beside `after`: compare(before, mine) reports it the same way.
import { HIT_TIERS, resolveDamage } from '../dist-server/damage-rules.js';
import { OVER_TIME, tickDamage, burstDamage, burstOf, splitOverTime, woundOf } from '../dist-server/damage-over-time.js';
import { arenaStats } from '../dist-server/battlefield.js';
import { SKILLS, mpRegen, plainCast } from '../dist-server/rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';
import { monsterDefense, type Defense } from '../dist-server/defense-rules.js';
import { BASE_MONSTERS, MONSTERS } from '../dist-server/world.js';
import { gearAt } from './mo-phong-tu-vi.ts';

const STEP = 50, REGEN_MS = 1100, RUN = 120_000;
export const LIMIT_PCT = 12; // how far a weapon may drift from what it was

/** `player`: the target is a player, whom damage over time never touches. */
export type Fighter = { power: number; bonus: number; maxMp: number; player?: boolean; defense?: Defense; body?: { boss: boolean; maxHp: number } };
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
/** As in the room: a skill that wounds lands in parts and starts its ticks over, Vọng Nguyệt sets off those that are left. */
export const after: Strike = (blow, pending) => {
  const { weapon, skill, player } = blow, damage = resolveDamage(blow).finalDamage;
  const wound = player ? undefined : woundOf(weapon, skill), burst = player ? undefined : burstOf(weapon, skill);
  const take = (tag: string) => {
    const left = pending.filter((x) => x.tag === tag).map((x) => x.damage);
    pending.splice(0, pending.length, ...pending.filter((x) => x.tag !== tag));
    return left;
  };
  if (burst) return [{ damage: damage + burstDamage(take(burst), blow.body ?? { boss: false, maxHp: 0 }) }];
  if (!wound) return [{ damage }];
  take(wound);
  const { first, ticks } = splitOverTime(damage);
  return [{ damage: first }, ...ticks.map((tick, i) => ({ damage: blow.body ? tickDamage(tick, blow.body) : tick, after: (i + 1) * OVER_TIME.everyMs, tag: wound }))];
};

/** Weight only direct damage by each tier's chance. */
export const withCrits: Strike = (blow, pending) => {
  const parts = after(blow, pending);
  if (blow.player) return parts;
  const whole = resolveDamage(blow).finalDamage;
  const wound = woundOf(blow.weapon, blow.skill);
  const direct = wound ? parts[0].damage : whole;
  let roll = 0;
  parts[0].damage += Object.values(HIT_TIERS).reduce((sum, tier) => {
    const damage = resolveDamage({ ...blow, portionPct: wound ? OVER_TIME.firstPct : 100, roll: (roll + 0.5) / 100 }).finalDamage;
    roll += tier.chance;
    return sum + (damage - direct) * tier.chance / 100;
  }, 0);
  return parts;
};

/** Damage per second against one target. `gap` is the least time between two presses: 0 for a fast player, 500 for the auto-farm.
 *  `careful`: a player who counts the ticks a new blow would throw away, and who wounds right before Vọng Nguyệt. */
export function damagePerSecond(weapon: string, fighter: Fighter, strike: Strike, gap = 0, cast = (skill: string) => plainCast(weapon, skill), run = RUN, careful = false): number {
  const casts = Object.fromEntries(SKILLS_TRIED.map((skill) => [skill, cast(skill)]));
  const sum = (parts: { damage: number }[]) => parts.reduce((total, x) => total + x.damage, 0);
  const worth = (skill: string, running: Pending[] = []) => {
    const left = [...running];
    return sum(strike({ ...fighter, weapon, skill, now: 0, multiplier: casts[skill].multiplier }, left)) + sum(left) - sum(running);
  };
  const ranked = (running?: Pending[]) => SKILLS_TRIED.map((skill) => ({ skill, worth: worth(skill, running) })).filter((x) => x.worth > 0).sort((a, b) => b.worth - a.worth).map((x) => x.skill);
  const plain = ranked();
  const ready: Record<string, number> = {};
  let pending: Pending[] = [], mp = fighter.maxMp, next = 0, dealt = 0;
  for (let now = 0; now < run; now += STEP) {
    if (now % REGEN_MS < STEP) mp = Math.min(fighter.maxMp, mp + mpRegen(fighter.maxMp));
    for (const x of pending) if (x.at <= now) dealt += x.damage;
    pending = pending.filter((x) => x.at > now);
    const free = (skill: string) => now >= (ready[skill] ?? 0) && mp >= casts[skill].mp;
    const combo = careful && burstOf(weapon, 'r') && free('r') && free('w') && mp >= casts.r.mp + casts.w.mp;
    for (const skill of combo ? ['w', ...plain.filter((x) => x !== 'w')] : careful ? ranked(pending) : plain) {
      if (now < next || !free(skill)) continue;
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
  const far = (m: { level: number }) => Math.abs(m.level - combatLevel(REALMS[realm]));
  const mob = MONSTERS.filter((m) => !m.boss).reduce((a, b) => (far(b) < far(a) ? b : a));
  return { stage: REALMS[realm], target: mob.name, hp: mob.maxHp, fighter: { power, bonus, maxMp } };
});
/** Huyết Sa gives everybody the same strength, so it is a fight of weapons alone. */
export const FIELD_STAGE = { stage: 'Huyết Sa', target: 'người chơi', hp: arenaStats.maxHp, fighter: { ...arenaStats, player: true } };

export type Row = { weapon: string; careful: boolean; stage: string; target: string; gap: number; old: number; now: number; percent: number };
/** Seconds to take the target's health, averaged over a long fight, and how much longer that is than before. */
export const compare = (old: Strike = before, now: Strike = after, stages = [...STAGES, FIELD_STAGE], gaps = [0, 500]): Row[] =>
  stages.flatMap(({ stage, target, hp, fighter }) => Object.keys(SKILLS).flatMap((weapon) => gaps.flatMap((gap) => (woundOf(weapon, 'w') ? [false, true] : [false]).map((careful) => {
    const a = hp / damagePerSecond(weapon, fighter, old, gap), b = hp / damagePerSecond(weapon, fighter, now, gap, undefined, RUN, careful);
    return { weapon, careful, stage, target, gap, old: a, now: b, percent: (b / a - 1) * 100 };
  }))));

if (import.meta.main) {
  const rows = compare();
  console.table(rows.map((x) => ({ stage: x.stage, target: x.target, weapon: x.weapon, 'ms between presses': x.gap, careful: x.careful,
    'before (s)': x.old.toFixed(2), 'after (s)': x.now.toFixed(2), 'change %': x.percent.toFixed(1) })));
  const worst = rows.reduce((a, b) => (Math.abs(b.percent) > Math.abs(a.percent) ? b : a));
  console.log(`largest change: ${worst.weapon}, ${worst.stage}, ${worst.percent.toFixed(1)}% (limit ${LIMIT_PCT}%)`);
  const crits = compare(after, withCrits, STAGES).map((x) => x.percent); // not in Huyết Sa
  console.log(`critical hits change the time by ${Math.min(...crits).toFixed(1)}% to ${Math.max(...crits).toFixed(1)}%`);
  if (Math.abs(worst.percent) > LIMIT_PCT) process.exitCode = 1;
}

/** #396. One round through the actual spawns, in the gear of the map's entry realm.
 *  Both sides include the boss cap on ticks, each at its own max health. */
export function mapTimes() {
  return [...new Set(MONSTERS.map(m => m.map))].flatMap(map => {
    const here = MONSTERS.filter(m => m.map === map);
    const [stage, layer] = BANDS[Math.min(BANDS.length, ...here.map(m => m.level)) - 1], realm = stage - 1;
    const stats = derivedStats(REALMS[realm], layer, { equipment: gearAt(realm) });
    return [0, 500].map(gap => {
      const times = Object.keys(SKILLS).map(weapon => {
        const cache = new Map<string, number>();
        const run = (m: typeof MONSTERS[number], defended: boolean) => {
          const key = m.name + defended;
          if (!cache.has(key)) {
            const fighter = { ...stats, body: m, defense: defended ? monsterDefense(m) : undefined };
            cache.set(key, m.maxHp / damagePerSecond(weapon, fighter, withCrits, gap));
          }
          return cache.get(key)!;
        };
        const old = BASE_MONSTERS.filter(m => m.map === map).reduce((sum, m) => sum + run(m, false), 0);
        const now = here.reduce((sum, m) => sum + run(m, true), 0);
        return { weapon, old, now };
      }).sort((a, b) => a.now - b.now);
      const fastest = times[0], slowest = times[times.length - 1];
      const change = times.reduce((sum, t) => sum + t.now, 0) / times.reduce((sum, t) => sum + t.old, 0) - 1;
      return { map, gap, fastest: fastest.weapon, slowest: slowest.weapon, spread: slowest.now / fastest.now - 1, change };
    });
  });
}
if (import.meta.main) {
  const maps = mapTimes();
  console.table(maps.map(x => ({ ...x, spread: (100 * x.spread).toFixed(2) + '%', change: (100 * x.change).toFixed(2) + '%' })));
  if (maps.some(x => x.spread > 0.25 || Math.abs(x.change) > 0.05)) process.exitCode = 1;
}
