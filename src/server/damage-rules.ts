// What a player's strike does to a monster, shared by server and client: no imports besides other pure modules.
import { SKILL_STATS } from './rules.js';

export type Strike = {
  weapon: string;
  skill: string;
  power: number; // from realm and layer, see derivedStats()
  bonus: number; // from gear and the rest, see computeBonus()
  hp?: number; // health the monster has left; without a monster (the skill sheet) nothing is cut off
  factor?: number; // times the whole hit, 1 without: from behind an armoured monster, see rearFactor()
};
export type Damage = {
  finalDamage: number; // the whole hit, the number on screen
  hpDamage: number; // what really leaves the health bar, and what rewards are shared by
  overkill: number; // the rest
};

/** `e` of every weapon and `r` of the staff heal and strike nobody. */
const heals = (weapon: string, skill: string) => skill === 'e' || (skill === 'r' && weapon === 'Trượng');

export function resolveDamage({ weapon, skill, power, bonus, hp = Infinity, factor = 1 }: Strike): Damage {
  const finalDamage = heals(weapon, skill) ? 0 : Math.round((SKILL_STATS[skill].damage + power + bonus) * factor);
  const hpDamage = Math.min(finalDamage, hp);
  return { finalDamage, hpDamage, overkill: finalDamage - hpDamage };
}
