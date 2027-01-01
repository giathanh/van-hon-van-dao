// pnpm run build:server && node design/mo-phong-hon-ky.ts
// Sustained single-target damage. Enumerate both active slots independently, including out-of-band qualities.
import { castStats } from '../dist-server/cast-rules.js';
import { resolveDamage } from '../dist-server/damage-rules.js';
import { QUALITIES, standardRing } from '../dist-server/soul-ring-rules.js';
import { SOUL_CORES, SOUL_TRAITS, soulBonus, soulMultiplier, soulProcs, soulSkill } from '../dist-server/soul-skill-rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';
import { damagePerSecond, after } from './mo-phong-vu-khi.ts';

let low = Infinity, high = 0, count = 0;
for (const realm of REALMS.slice(5)) {
  const stats = derivedStats(realm, 1, {});
  for (const weapon of Object.keys(SOUL_CORES)) {
    const base = { weapon, realm, layer: 1, ...stats };
    const before = damagePerSecond(weapon, base, after, 0, k => castStats(base, k));
    let min = Infinity, max = 0;
    for (const quality of QUALITIES) {
      const soulBook = JSON.stringify({ rings: [{ ...standardRing(5), quality }], equipped: [1, 2] });
      const who = { ...base, soulBook };
      const cast = (k: string) => castStats(who, k);
      const passive = damagePerSecond(weapon, who, after, 0, cast);
      const choices = [1, 2, 3, 4].flatMap(slot => SOUL_TRAITS.flatMap(trait => QUALITIES.map(q => {
        const soul = soulSkill(weapon, { ...standardRing(slot), trait, quality: q })!;
        const hit = soulMultiplier(who, soul, cast);
        const dps = (trigger: boolean) => {
          const factor = trigger ? soulBonus(weapon, weapon === 'Thương' ? 110 : 50, { hp: 1, maxHp: 10, wounds: 'poison' }) : 1;
          const amount = resolveDamage({ ...who, skill: 'normal', multiplier: hit * factor }).finalDamage;
          const extra = soulProcs({ amount }, soul, weapon, trigger).reduce((n, p) => n + (p.kind === 'drain' ? 0 : p.amount), 0);
          return (amount + extra) * 1000 / soul.cooldown;
        };
        return { slot, lower: dps(false), upper: dps(true) };
      })));
      for (const a of choices) for (const b of choices) if (a.slot < b.slot) {
        count++;
        min = Math.min(min, (passive + a.lower + b.lower) / before * 100 - 100);
        max = Math.max(max, (passive + a.upper + b.upper) / before * 100 - 100);
      }
    }
    console.log(realm, weapon, min.toFixed(2), max.toFixed(2));
    low = Math.min(low, min); high = Math.max(high, max);
  }
}
console.log({ count, low, high });
if (low < 15 || high > 30) process.exitCode = 1;
