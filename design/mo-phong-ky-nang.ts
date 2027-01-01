// node design/mo-phong-ky-nang.ts [minutes per hunt]. Compare the same character, equipment and spawns.
import { SKILLS, TOP_LAYER } from '../dist-server/rules.js';
import { grownCast, stageOf, type Growth } from '../dist-server/skill-growth-rules.js';
import { REALMS } from '../dist-server/stats.js';
import { hunt, huntingRates } from './mo-phong-tu-vi.ts';
import { STAGES, damagePerSecond, withCrits } from './mo-phong-vu-khi.ts';

const book = (weapon: string, level: number, mutation?: string) =>
  Object.fromEntries(Object.keys(SKILLS[weapon]).map(slot => [slot, { level, mutation }]));
const percent = (value: number, base: number) => base === 0 ? value === 0 ? 100 : Infinity : 100 * value / base;

// In isolation, the first blow favours strength and repeated casts favour speed. Also check the sustained rotation with real MP.
export function branchRates() {
  return STAGES.flatMap(({ stage, fighter }) => Object.keys(SKILLS).flatMap(weapon =>
    Object.keys(SKILLS[weapon]).map(slot => {
      const rate = (mutation: string) => {
        const growth: Growth = { ...stageOf({ realm: stage, layer: TOP_LAYER }), skills: book(weapon, 9) };
        growth.skills[slot].mutation = mutation;
        const cast = (skill: string) => grownCast({ weapon }, skill, growth);
        const c = cast(slot);
        const burst = c.healPct || withCrits({ weapon, skill: slot, ...fighter, multiplier: c.multiplier, now: 0 }, []).reduce((sum, x) => sum + x.damage, 0);
        return { burst, cycle: burst / c.cooldown, dps: damagePerSecond(weapon, fighter, withCrits, 0, cast, 300_000) };
      };
      const a = rate('A'), b = rate('B');
      return { stage, weapon, slot, openingA: a.burst, openingB: b.burst, cyclePct: percent(a.cycle, b.cycle),
        rotationPct: percent(Math.max(a.dps, b.dps), Math.min(a.dps, b.dps)) };
    })));
}

// The end of the starting realm and each later hunting realm. The final realm has no next cultivation target.
export function incomeRates(minutes = 60) {
  return huntingRates().flatMap((rates, realm) => Object.keys(SKILLS).flatMap(weapon => {
    const { map, layer } = rates.at(-1)!;
    const run = (growth?: Growth) => hunt(realm, layer, map, minutes, undefined, undefined, weapon, true,
      growth && (skill => grownCast({ weapon }, skill, growth)));
    const base = run(), stage = stageOf({ realm: REALMS[realm], layer });
    const first = run({ ...stage, skills: {} });
    return [undefined, 'A', 'B'].map(mutation => {
      const top = run({ ...stage, skills: book(weapon, 9, mutation) });
      return { realm: REALMS[realm], weapon, map, mutation: mutation ?? '–', stones: top.stonesPerHour, cultivation: top.perHour,
        stonesPct: percent(top.stonesPerHour, base.stonesPerHour), cultivationPct: percent(top.perHour, base.perHour),
        vsLevelOneStonesPct: percent(top.stonesPerHour, first.stonesPerHour), vsLevelOneCultivationPct: percent(top.perHour, first.perHour) };
    });
  }));
}

if (import.meta.main) {
  const branches = branchRates();
  console.table(branches);
  const income = incomeRates(Number(process.argv[2] ?? 60));
  console.table(income);
  if (branches.some(x => x.rotationPct > 110 || x.cyclePct > 110 || x.cyclePct < 100 / 1.1) ||
      income.some(x => Math.max(x.stonesPct, x.cultivationPct) > 120)) process.exitCode = 1;
}
