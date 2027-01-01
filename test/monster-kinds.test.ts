import test from 'node:test';
import assert from 'node:assert/strict';
import { CHIEFTAIN_SLAM, TIERS, bodyOf, kindHit, kindHp, kindPay, reachTo, rearFactor, sizeOf, stanceOf, turnTo, type Tier } from '../dist-server/monster-kinds.js';
import { monsterLook } from '../src/client/monster-tex.ts';
import { CHIEF, ChiefDefense } from '../dist-server/chief-defense.js';
import { landDamage, resolveDamage } from '../dist-server/damage-rules.js';

test('old monsters keep their stats and bigger tiers grow upwards, extending reach by their body', () => {
  assert.deepEqual([sizeOf({}), bodyOf({}), kindPay({}), kindHp({ maxHp: 76 }), kindHit({}, 52)], [1, 0, 1, 76, 52]);
  assert.equal(monsterLook('mob-fox', true, 0).scale, 0.55);
  const sizes = [1, 1.3, 1.7, 2.3], timers = [undefined, 60000, 300000, 1800000];
  for (const [i, tier] of (Object.keys(TIERS) as Tier[]).entries()) {
    const size = sizeOf({ tier });
    assert.equal(size, sizes[i]);
    assert.equal(TIERS[tier].respawnMs, timers[i]);
    const { scale, rise, tagUp } = monsterLook('mob-fox', tier === 'boss', size);
    assert.ok(Math.abs(124 * scale - rise - 124 * 0.26) < 1e-8);
    if (size > 1) assert.ok(tagUp + 14 > 124 * scale + rise);
    assert.equal(reachTo({ x: 0, y: 0 }, { x: 120, y: 0, tier }), 120 - Math.round((size - 1) * 32));
  }
  assert.ok(CHIEFTAIN_SLAM.warningMs * 240 / 1000 > CHIEFTAIN_SLAM.radius);
});

test('armour protects front and flanks, turns take the short arc and shooters keep their distance', () => {
  const m = { x: 0, y: 0, facing: 0, role: 'armoured' as const };
  assert.deepEqual([[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, y]) => rearFactor(m, { x, y })), [1, 1, 1.5, 1]);
  assert.equal(turnTo(358, m, { x: 0, y: 1 }, 18), 16);
  assert.equal(turnTo(2, m, { x: 0, y: -1 }, 18), 344);
  assert.deepEqual([149, 150, 240, 241].map(d => stanceOf({ role: 'ranged' }, d, 64)), ['back', 'hold', 'hold', 'close']);
});

test('a shield takes even true damage first, only the absorbed part gets doubled', () => {
  for (const weapon of ['Quyền', 'Thương', 'Kiếm']) for (const shield of [0, 1, 9, 10, 99, 100, 200]) {
    const hit = landDamage(50, 25, shield, weapon);
    const cost = weapon === 'Kiếm' ? shield : Math.ceil(shield / 2);
    assert.equal(hit.hpDamage, Math.max(0, Math.min(25, 50 - cost)));
    assert.equal(hit.absorbedByShield + hit.hpDamage + hit.overkill, hit.finalDamage);
  }
  const hit = resolveDamage({ weapon: 'Kiếm', skill: 'r', power: 100, bonus: 0, truePct: 100, shield: 10000 });
  assert.equal(hit.absorbedByShield, hit.finalDamage);
  assert.equal(hit.hpDamage, 0);
});

test('spikes have a warning and two finite windows, shields expire or break once per encounter', () => {
  for (const broken of [true, false]) {
    const c = new ChiefDefense(), m = { hp: 60, maxHp: 100, shield: 0, spikes: '' };
    c.advance(m, 1);
    assert.deepEqual([m.shield, m.spikes], [20, 'Sắp mọc gai']);
    if (broken) m.shield = 0;
    c.advance(m, 1 + CHIEF.warningMs);
    assert.deepEqual([m.shield, m.spikes], [broken ? 0 : 20, 'Gai phản']);
    c.advance(m, 1 + CHIEF.warningMs + CHIEF.activeMs);
    assert.equal(m.spikes, '');
    m.hp = 35;
    c.advance(m, 1 + CHIEF.shieldMs);
    assert.deepEqual([m.shield, m.spikes], [0, 'Sắp mọc gai']);
    c.advance(m, 30000);
    assert.deepEqual([m.shield, m.spikes, c.uses], [0, '', 2]);
  }
});

test('an hour of every camp composition stays below the 20% income ceiling', async () => {
  const { hourly } = await import('../design/mo-phong-roi-do.ts');
  const rows = hourly();
  assert.equal(new Set(rows.map(row => row.roles)).size, 7);
  for (const { map, roles, ratio } of rows) {
    for (const [what, value] of Object.entries(ratio)) assert.ok(value >= 0 && value <= 1.2, [map, roles, what, value].join(' '));
  }
});
