// What a player's strike does to a monster, shared by server and client: no imports besides other pure modules.
import { SKILL_STATS, plainCast, weaponSkills, type Cast } from './rules.js';

export type Strike = {
  weapon: string;
  skill: string;
  power: number; // from realm and layer, see derivedStats()
  bonus: number; // from gear and the rest, see computeBonus()
  multiplier?: number; // of the whole strike, from castStats()
  hp?: number; // health the monster has left; without a monster (the skill sheet) nothing is cut off
};
export type Damage = {
  finalDamage: number; // the whole hit, the number on screen
  hpDamage: number; // what really leaves the health bar, and what rewards are shared by
  overkill: number; // the rest
};

/** Splits a hit into what the health bar loses and the rest. For damage that is already worked out. */
export function landDamage(finalDamage: number, hp: number): Damage {
  const hpDamage = Math.min(finalDamage, hp);
  return { finalDamage, hpDamage, overkill: finalDamage - hpDamage };
}

export function resolveDamage({ weapon, skill, power, bonus, multiplier = 1, hp = Infinity }: Strike): Damage {
  const { damage, scalePct } = weaponSkills(weapon)[skill];
  // Percent and not a fraction, so that a half is exact and rounds the same everywhere.
  return landDamage(scalePct && Math.round((damage + (power + bonus) * scalePct / 100) * multiplier), hp);
}

/** The skills of a weapon as the auto-farm wants them: `strike` is the damage in the hands of this fighter, by the formula above. */
export type AutoSkillInfo = { mp: number; range: number; strike: (power: number, bonus: number) => number };
export const autoSkills = (weapon: string, cast: (skill: string) => Cast = skill => plainCast(weapon, skill)): Record<string, AutoSkillInfo> =>
  Object.fromEntries(Object.keys(SKILL_STATS).map(skill => {
    const { mp, range, multiplier } = cast(skill);
    return [skill, { mp, range, strike: (power: number, bonus: number) => resolveDamage({ weapon, skill, power, bonus, multiplier }).finalDamage }];
  }));
