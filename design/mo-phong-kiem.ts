// How much damage Thanh Phong Bất Tuyệt adds. Run: pnpm run build:server && node design/mo-phong-kiem.ts
// One target for ten minutes: every attack goes out as soon as it is ready and affordable, `e` whenever it is ready,
// with and without the shorter waits. Checked by test/heal-skills.test.ts.
import { resolveDamage } from '../dist-server/damage-rules.js';
import { castStats } from '../dist-server/cast-rules.js';
import { CUT_SKILLS, HEAL_SKILLS, mpRegen } from '../dist-server/rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';

const STEP = 50, RUN = 600_000, REGEN_MS = 1100;

/** Damage per second. `gap` is the least time between two key presses: 0 for a fast player, 500 for the auto-farm. */
export function damagePerSecond(realm: string, gap: number, cut: boolean, qFirst = false): number {
  const { maxMp, power } = derivedStats(realm, 1, {}), kiem = HEAL_SKILLS['Kiếm'];
  const order = qFirst ? ['e', 'r', 'q', 'w', 'normal'] : ['e', 'r', 'w', 'q', 'normal'];
  const casts = Object.fromEntries(order.map(k => [k, castStats({ realm, layer: 1, weapon: 'Kiếm' }, k)]));
  const ready: Record<string, number> = { normal: 0, q: 0, w: 0, e: 0, r: 0 };
  let mp = maxMp, dealt = 0, next = 0, until = 0;
  for (let now = 0; now < RUN; now += STEP) {
    if (now % REGEN_MS < STEP) mp = Math.min(maxMp, mp + mpRegen(maxMp));
    for (const k of order) {
      if (now < next || now < ready[k] || mp < casts[k].mp) continue;
      mp -= casts[k].mp; ready[k] = now + casts[k].cooldown; next = now + gap;
      if (k === 'e') { if (cut) until = now + kiem.ms!; continue; }
      dealt += resolveDamage({ weapon: 'Kiếm', skill: k, power, bonus: 0, multiplier: casts[k].multiplier }).finalDamage;
      if (now < until) for (const other of CUT_SKILLS) if (other !== k && ready[other] > now) ready[other] -= kiem.cutMs!;
    }
  }
  return dealt / (RUN / 1000);
}

export const gains = () => [REALMS[0], REALMS[Math.floor(REALMS.length / 2)], REALMS.at(-1)!].flatMap((realm) => [0, 500].flatMap((gap) => [false, true].map(qFirst => {
  const before = damagePerSecond(realm, gap, false, qFirst), after = damagePerSecond(realm, gap, true, qFirst);
  return { realm, gap, qFirst, before, after, percent: (after / before - 1) * 100 };
})));

if (import.meta.main) console.table(gains().map((x) => ({ realm: x.realm, order: x.qFirst ? 'RQW' : 'RWQ', 'ms between presses': x.gap, before: x.before.toFixed(1), after: x.after.toFixed(1), 'gain %': x.percent.toFixed(1) })));
