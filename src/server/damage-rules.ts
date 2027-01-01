import { mitigation, type Defense } from './defense-rules.js';
// What a player's strike does to a monster, shared by server and client: no imports besides other pure modules.
import { SKILL_STATS, plainCast, weaponSkills, type Cast } from './rules.js';

/** How hard a strike lands. Provisional numbers (#375): `chance` in whole percent, all three add up to 100; `damagePct` of an ordinary hit.
 *  On average 6.2% more damage. After a change run the simulations in design/. */
export type HitTier = 'normal' | 'crit' | 'super';
export const HIT_TIERS: Record<HitTier, { chance: number; damagePct: number }> = {
  normal: { chance: 91, damagePct: 100 },
  crit: { chance: 8, damagePct: 160 },
  super: { chance: 1, damagePct: 240 },
};
/** The tier of a random number from 0 up to, not including, 1. The lowest numbers are ordinary hits. */
export function hitTier(roll: number): HitTier {
  let below = 0;
  for (const tier of Object.keys(HIT_TIERS) as HitTier[]) {
    below += HIT_TIERS[tier].chance;
    if (roll < below / 100) return tier;
  }
  return 'normal';
}

export type Strike = {
  weapon: string;
  skill: string;
  power: number; // from realm and layer, see derivedStats()
  bonus: number; // from gear and the rest, see computeBonus()
  multiplier?: number; // of the whole strike, from castStats()
  shield?: number; hp?: number; // health the monster has left; without a monster (the skill sheet) nothing is cut off
  factor?: number; // times the whole hit, 1 without: from behind an armoured monster, see rearFactor()
  sharePct?: number; // per target, from strikeSharePct()
  defense?: Defense;
  portionPct?: number; // direct part of a wound
  roll?: number; // random number for hitTier(); without one the hit is ordinary (the skill sheet, Huyết Sa)
  truePct?: number; // at least this share is true damage, from Lĩnh Vực at R9
};
export type Damage = {
  absorbedByShield: number;
  finalDamage: number; // the whole hit, the number on screen
  hpDamage: number; // what really leaves the health bar, and what rewards are shared by
  overkill: number; // the rest
};

/** Splits a hit into what the health bar loses and the rest. For damage that is already worked out. */
export function landDamage(finalDamage: number, hp: number, shield = 0, weapon = ""): Damage {
  const doubled = weapon === "Quyền" || weapon === "Thương";
  const absorbedByShield = Math.min(shield, finalDamage * (doubled ? 2 : 1));
  // Only the part spent on the shield earns extra damage.
  if (doubled) finalDamage += Math.floor(absorbedByShield / 2);
  const hpDamage = Math.min(finalDamage - absorbedByShield, hp);
  return { finalDamage, absorbedByShield, hpDamage, overkill: finalDamage - hpDamage - absorbedByShield };
}

/** The tier comes before anything that lowers the damage (armour, #396), its multiplier after it, and only the end is rounded.
 *  `sharePct` is the splash share of this target (#397): 100 on the main one, SPLASH.sidePct on the others. */
export function resolveDamage({ weapon, skill, power, bonus, multiplier = 1, shield = 0, hp = Infinity, factor = 1, roll = 0, defense, sharePct = 100, portionPct = 100, truePct }: Strike): Damage & { tier: HitTier; reduced?: boolean; trueShare?: number } {
  const { damage, scalePct } = weaponSkills(weapon)[skill];
  if (!scalePct) return { ...landDamage(0, hp, shield, weapon), tier: 'normal' }; // strikes nobody
  const tier = hitTier(roll);
  // Hundredths and percent, not fractions, so that a half is exact and rounds the same everywhere.
  const hundredths = damage * 100 + (power + bonus) * scalePct;
  const adjusted = defense && mitigation(weapon, skill, power, tier === 'super', defense, truePct);
  const ratio = adjusted?.factor ?? 1;
  const total = Math.max(1, Math.round(hundredths * ratio * HIT_TIERS[tier].damagePct * factor * multiplier * portionPct * sharePct / 100_000_000));
  return { ...landDamage(total, hp, shield, weapon), tier, ...(ratio <= 0.85 && { reduced: true }), ...(adjusted?.trueShare && { trueShare: adjusted.trueShare }) };
}

/** The skills of a weapon as the auto-farm wants them: `strike` is the damage in the hands of this fighter, by the formula above. */
export type AutoSkillInfo = { mp: number; range: number; strike: (power: number, bonus: number) => number };
export const autoSkills = (weapon: string, cast: (skill: string) => Cast = skill => plainCast(weapon, skill)): Record<string, AutoSkillInfo> =>
  Object.fromEntries(Object.keys(SKILL_STATS).map(skill => {
    const { mp, range, multiplier } = cast(skill);
    return [skill, { mp, range, strike: (power: number, bonus: number) => resolveDamage({ weapon, skill, power, bonus, multiplier }).finalDamage }];
  }));
