import { midnightOf } from './world-clock.js';
import { healSkill, weaponSkills } from './rules.js';

export const FIELD = 'bicanh:huyet-sa';
export const SIDES = ['Kiếm Các', 'Đao Môn'] as const;
export const CAMPS = [{ x: 220, y: 550 }, { x: 1380, y: 550 }];
export const POINT = { x: 800, y: 550 };
export const RADIUS = 115;
export const arenaStats = { maxHp: 8000, maxMp: 400, power: 100, bonus: 0 };
/** Strikes use the coefficients of weapon-rules.ts with the power above, but everybody reaches as far as the sword: all run at the same speed
 *  and nothing slows anybody here, so a longer reach would be free hits on whoever has to come close. */
export const fieldReach = (skill: string) => weaponSkills('Kiếm')[skill].range;
/** What `e` (and the `r` of Trượng) heals in a fight between players, percent of max health, for the caster alone: a third of its usual worth.
 *  Trượng heals with two skills, so each of them is worth less. Undefined for a skill that strikes. */
export const arenaHealPct = (weapon: string, skill: string): number | undefined =>
  weapon === 'Trượng' && skill === 'r' ? 4 : skill !== 'e' ? undefined : weapon === 'Trượng' ? 5 : healSkill(weapon).healPct / 3;
export const distance = (a: typeof POINT, b: typeof POINT) => Math.hypot(a.x - b.x, a.y - b.y);
export function fieldTime(now: number) {
  const start = Math.round(midnightOf(now)) + 21 * 3600000;
  return { start, signing: start - 600000 <= now && now < start, end: start + 900000 };
}

// At most 121 states per party. Prefer full teams, then the smallest gap, then earlier signups.
export function splitSides(entries: { id: string; party: string }[]) {
  const groups = new Map<string, string[]>();
  for (const { id, party } of entries) {
    const key = party ? 'team:' + party : id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(id);
  }
  type Teams = [string[], string[]];
  const options = new Map<number, Teams>([[0, [[], []]]]);
  for (const group of groups.values()) {
    for (const [a, b] of [...options.values()]) {
      for (const [left, right] of [[[...a, ...group], b], [a, [...b, ...group]]]) {
        const key = left.length * 11 + right.length;
        if (left.length <= 10 && right.length <= 10 && !options.has(key)) options.set(key, [left, right]);
      }
    }
  }
  const rank = ([a, b]: Teams) => (a.length + b.length) * 11 - Math.abs(a.length - b.length);
  return [...options.values()].filter(([a, b]) => Math.min(a.length, b.length) >= 5).sort((a, b) => rank(b) - rank(a))[0];
}
