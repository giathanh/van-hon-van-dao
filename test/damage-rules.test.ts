import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HIT_TIERS, autoSkills, hitTier, resolveDamage } from '../dist-server/damage-rules.js';
import { COOLDOWN_MS, SKILLS } from '../dist-server/rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';
import { WEAPON_RULES } from '../dist-server/weapon-rules.js';
import { arenaStats, fieldReach } from '../dist-server/battlefield.js';
import { seeded } from '../design/mo-phong-roi-do.ts';
import { compare, LIMIT_PCT, mapTimes } from '../design/mo-phong-vu-khi.ts';
import { hitStyle } from '../src/client/damage-text.ts';
import { AutoFarm, AutoStrike, DEFAULTS, chooseSkill } from '../src/client/auto-farm.ts';

const BASE = { normal: 16, q: 24, w: 20, r: 52 };
const sword = Object.freeze({ weapon: 'Kiếm', skill: 'normal', power: 2, bonus: 7 });

test('all weapon coefficients apply to strength and equipment before rounding', () => {
  assert.equal(Object.keys(SKILLS).length, 8);
  assert.deepEqual(Object.keys(WEAPON_RULES).sort(), Object.keys(SKILLS).sort());
  for (const [weapon, rule] of Object.entries(WEAPON_RULES)) {
    for (const realm of REALMS) for (let layer = 1; layer <= 9; layer++) for (const bonus of [0, 7, 378]) {
      const { power } = derivedStats(realm, layer, {});
      const damage = (skill: string) => resolveDamage({ weapon, skill, power, bonus }).finalDamage;
      for (const skill of Object.keys(BASE) as (keyof typeof BASE)[]) {
        const scale = rule.scalePct[skill];
        assert.equal(damage(skill), scale ? Math.round(BASE[skill] + (power + bonus) * scale / 100) : 0);
      }
      assert.ok(weapon === 'Trượng' ? damage('r') === 0 : damage('r') >= 2.5 * damage('normal'), weapon);
      assert.equal(damage('e'), 0);
    }
  }
  assert.equal(resolveDamage({ ...sword, bonus: 3 }).finalDamage, 21);
});

test('a killing hit spends only the remaining health, without mutating the strike', () => {
  for (const hp of [5, 24, 25]) {
    const strike = Object.freeze({ ...sword, hp });
    for (let n = 0; n < 10; n++) assert.deepEqual(resolveDamage(strike), {
      tier: 'normal', finalDamage: 24, hpDamage: Math.min(24, hp), absorbedByShield: 0, overkill: Math.max(0, 24 - hp),
    });
  }
});

test('tier boundaries, frequency and separate strike/heal rules', () => {
  assert.deepEqual([0, .9099999, .91, .9899999, .99, .9999999].map(hitTier), ['normal', 'normal', 'crit', 'crit', 'super', 'super']);
  assert.equal(Object.values(HIT_TIERS).reduce((sum, tier) => sum + tier.chance, 0), 100);
  assert.deepEqual([0, .91, .99].map(roll => resolveDamage({ ...sword, roll }).finalDamage), [24, 39, 58]);
  const heal = resolveDamage({ ...sword, weapon: 'Trượng', skill: 'r', roll: .999 });
  assert.deepEqual([heal.finalDamage, heal.tier], [0, 'normal']);
  const random = seeded(375), counts = { normal: 0, crit: 0, super: 0 };
  for (let i = 0; i < 100_000; i++) counts[hitTier(random())]++;
  for (const tier of Object.keys(counts) as (keyof typeof counts)[]) assert.ok(Math.abs(counts[tier] / 1000 - HIT_TIERS[tier].chance) <= .5);
});

test('colour, type size and outline distinguish every tier even without motion', () => {
  const tiers = ['normal', 'crit', 'super'] as const;
  const looks = tiers.map(t => hitStyle(t, false));
  assert.deepEqual(looks.map(x => x.color), ['#F2F4F7', '#FFD54F', '#C285FF']);
  assert.deepEqual(looks.map(x => x.fontSize), ['20px', '26px', '32px']);
  assert.deepEqual(tiers.map(t => hitStyle(t, true).fontSize), ['28px', '36px', '45px']);
  assert.deepEqual(looks.map(x => x.strokeThickness), [4, 5, 6]);
  assert.ok(looks.every(x => x.stroke === '#1d1420'));
});

test('auto-farm ranks skills by current power and keeps inside the plain attack reach', () => {
  const me = { x: 0, y: 0, map: 'village', hp: 100, maxHp: 100, mp: 100, power: 542, bonus: 185 };
  for (const weapon of ['Quạt', 'Bút', 'Kiếm', 'Trượng']) {
    const pick = chooseSkill({ ...me, weapon }, 50, DEFAULTS, k => k !== 'r' || weapon === 'Trượng', autoSkills(weapon));
    assert.equal(pick, weapon === 'Kiếm' ? 'q' : 'w', weapon);
  }
  for (const [weapon, stand] of [['Quyền', 90], ['Cung', 180]] as const) {
    const info = autoSkills(weapon);
    const view = (x: number) => ({ me: { ...me, weapon }, mobs: [{ x, y: 0, map: me.map, alive: true, boss: false, id: 'a' }], now: 1000, busy: false, steering: false });
    const step = (x: number) => new AutoFarm(me, 0, info, COOLDOWN_MS).step(view(x), DEFAULTS);
    assert.equal(step(stand).dx, 0);
    assert.equal(step(stand + 1).dx, 1);
    const due = (x: number) => new AutoStrike().due(view(x), info.normal.range);
    assert.ok(due(stand + 30) && !due(stand + 31));
  }
  assert.deepEqual(['normal', 'q', 'w', 'r'].map(fieldReach), [190, 190, 190, 260]);
  assert.equal(resolveDamage({ ...arenaStats, weapon: 'Cung', skill: 'normal' }).finalDamage, 98);
  assert.equal(resolveDamage({ ...arenaStats, weapon: 'Quyền', skill: 'normal' }).finalDamage, 106);
});

test('weapon and defence simulations stay inside the agreed limits', () => {
  assert.equal(LIMIT_PCT, 12);
  for (const row of compare()) assert.ok(Math.abs(row.percent) <= LIMIT_PCT, JSON.stringify(row));
  for (const row of mapTimes()) assert.ok(row.spread <= .25 && Math.abs(row.change) <= .05, JSON.stringify(row));
});
