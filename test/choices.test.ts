import { test } from 'node:test';
import assert from 'node:assert/strict';
import { YI_JING, ORIGINS, cultivationBonus, derivedStats } from '../dist-server/stats.js';

test('choices exchange attack for health and mana at the documented rate', () => {
  const base = derivedStats('Ngưng Khí', 1, {});
  for (const [table, budget] of [[YI_JING, 80], [ORIGINS, 60]] as const) {
    for (const [key, { atk, hp, mp }] of Object.entries(table)) {
      assert.equal(atk * 10 + hp + 2 * mp, budget, key);
      const bonus = table === YI_JING ? { yiJing: key } : { origins: [key, key] };
      const stats = derivedStats('Ngưng Khí', 1, bonus);
      assert.deepEqual([stats.bonus - base.bonus, stats.maxHp - base.maxHp, stats.maxMp - base.maxMp], [atk, hp, mp], key);
    }
  }
});
test('only three distinct known origins count', () => {
  assert.deepEqual(cultivationBonus({ yiJing: 'constructor', origins: ['__proto__', 'Kim', 'Kim', 'Thủy', 'Mộc', 'Hỏa'] }), { atk: 5, hp: 70, mp: 30 });
});
