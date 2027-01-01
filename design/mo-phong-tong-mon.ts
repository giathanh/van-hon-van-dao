// Run after pnpm run build:server. Isolate the sect by giving every fighter the same sword and level.
import { resolveDamage } from '../dist-server/damage-rules.js';
import { SKILL_STATS } from '../dist-server/rules.js';
import { SECTS } from '../dist-server/sects.js';
import { derivedStats } from '../dist-server/stats.js';

const veteran = {
  bodyStar: 9, title: 'Đạp Thiên Giả', yiJing: 'Sinh Tử', origins: ['Kim', 'Hỏa', 'Lôi'],
  activeBeast: 'Companion', beasts: [{ name: 'Companion', level: 21, stage: 'Tiến hóa' }],
  equipment: { weapon: { atk: 120 } },
};

export function simulateSects(sectContribution: number) {
  return SECTS.map((sect) => {
    const state = { sect, sectContribution };
    const stats = derivedStats('Ngưng Khí', 1, state);
    const endgame = derivedStats('Đạp Thiên', 1, { ...veteran, ...state });
    const burst = (fighter: typeof stats) => ['q', 'w', 'r'].reduce((sum, skill) =>
      sum + resolveDamage({ weapon: 'Kiếm', skill, ...fighter }).finalDamage, 0);
    // Separate trials from full HP/MP, with no regeneration, potions or healing.
    return {
      sect, burst: burst(stats), hitsToDefeat: Math.ceil(stats.maxHp / 6),
      qCasts: Math.floor(stats.maxMp / SKILL_STATS.q.mp),
      endgameBonus: endgame.bonus, endgameBurst: burst(endgame),
    };
  });
}

if (import.meta.main) for (const credit of [40, 100]) {
  console.log(credit, 'cống hiến');
  console.table(simulateSects(credit));
}
