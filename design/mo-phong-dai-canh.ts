// Damage of the 8 weapons at R1, R4, R7 and R9, one after another on a training dummy for 60 seconds (#400).
// Run: pnpm run build:server && node design/mo-phong-dai-canh.ts [skill level, 1 to 9]
// The strength of the character stays the same at every stage, as with /dev?stage= on the test server, so only the skills differ.
import { resolveDamage } from '../dist-server/damage-rules.js';
import { SKILLS } from '../dist-server/rules.js';
import { grownCast, type Growth } from '../dist-server/skill-growth-rules.js';
import { STAGES, after, damagePerSecond } from './mo-phong-vu-khi.ts';

const REALMS_TRIED = [1, 4, 7, 9], RUN = 60_000, GAP = 500; // one press every 500 ms, like the auto-farm
const { stage, fighter } = STAGES[1];

export function table(level = 1) {
  return Object.keys(SKILLS).flatMap((weapon) => REALMS_TRIED.map((realm) => {
    const growth: Growth = { realm, layer: 9, skills: Object.fromEntries(Object.keys(SKILLS[weapon]).map((skill) => [skill, { level }])) };
    const cast = (skill: string) => grownCast({ weapon }, skill, growth);
    const hit = (skill: string) => resolveDamage({ weapon, skill, power: fighter.power, bonus: fighter.bonus, multiplier: cast(skill).multiplier }).finalDamage;
    return { weapon, stage: `R${realm}`, normal: hit('normal'), q: hit('q'), w: hit('w'), r: hit('r'), perSecond: damagePerSecond(weapon, fighter, after, GAP, cast, RUN) };
  }));
}

if (import.meta.main) {
  const level = Number(process.argv[2] ?? 1), rows = table(level);
  console.log(`${stage}, power ${fighter.power}, bonus ${fighter.bonus}, skills at level ${level}, ${RUN / 1000} seconds`);
  console.table(rows.map((row) => {
    const first = rows.find((x) => x.weapon === row.weapon)!.perSecond;
    return { ...row, perSecond: row.perSecond.toFixed(1), 'vs R1 %': ((row.perSecond / first - 1) * 100).toFixed(1) };
  }));
}
