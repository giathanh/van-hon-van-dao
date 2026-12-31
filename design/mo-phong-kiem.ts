// How much damage Thanh Phong Bất Tuyệt adds. Run: pnpm run build:server && node design/mo-phong-kiem.ts
// One target for ten minutes: every attack goes out as soon as it is ready and affordable, `e` whenever it is ready,
// with and without the shorter waits. Checked by test/heal-skills.test.ts.
import { resolveDamage } from '../dist-server/damage-rules.js';
import { COOLDOWN_MS, CUT_SKILLS, HEAL_SKILLS, SKILL_STATS, mpRegen } from '../dist-server/rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';

const STEP = 50, RUN = 600_000, REGEN_MS = 1100;

/** Damage per second. `gap` is the least time between two key presses: 0 for a fast player, 500 for the auto-farm. */
export function damagePerSecond(realm: string, gap: number, cut: boolean): number {
  const { maxMp, power } = derivedStats(realm, 1, {}), kiem = HEAL_SKILLS['Kiếm'];
  const ready: Record<string, number> = { normal: 0, q: 0, w: 0, e: 0, r: 0 };
  let mp = maxMp, dealt = 0, next = 0, until = 0;
  for (let now = 0; now < RUN; now += STEP) {
    if (now % REGEN_MS < STEP) mp = Math.min(maxMp, mp + mpRegen(maxMp));
    for (const k of ['e', 'r', 'w', 'q', 'normal']) {
      if (now < next || now < ready[k] || mp < SKILL_STATS[k].mp) continue;
      mp -= SKILL_STATS[k].mp; ready[k] = now + COOLDOWN_MS[k]; next = now + gap;
      if (k === 'e') { if (cut) until = now + kiem.ms!; continue; }
      dealt += resolveDamage({ weapon: 'Kiếm', skill: k, power, bonus: 0 }).finalDamage;
      if (now < until) for (const other of CUT_SKILLS) if (other !== k && ready[other] > now) ready[other] -= kiem.cutMs!;
    }
  }
  return dealt / (RUN / 1000);
}

export const gains = () => [REALMS[0], REALMS[Math.floor(REALMS.length / 2)], REALMS.at(-1)!].flatMap((realm) => [0, 500].map((gap) => {
  const before = damagePerSecond(realm, gap, false), after = damagePerSecond(realm, gap, true);
  return { realm, gap, before, after, percent: (after / before - 1) * 100 };
}));

if (import.meta.main) console.table(gains().map((x) => ({ realm: x.realm, 'ms between presses': x.gap, before: x.before.toFixed(1), after: x.after.toFixed(1), 'gain %': x.percent.toFixed(1) })));
