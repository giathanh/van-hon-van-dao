import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveDamage } from '../dist-server/damage-rules.js';
import { defendedHp, elementPct, mitigation, monsterDefense, weaponDamage, type Element } from '../dist-server/defense-rules.js';
import { MONSTERS } from '../dist-server/world.js';

test('all weapon types and affinities have a neutral or favourable target on every hunting map', () => {
  const types = { 'Vật lý': { 'Kiếm': 'Phong', 'Đao': 'Hỏa', 'Quyền': 'Thổ', 'Thương': 'Lôi', 'Cung': 'Vô' },
    'Hồn lực': { 'Trượng': 'Mộc', 'Quạt': 'Ám', 'Bút': 'Quang' } } as const;
  for (const [type, weapons] of Object.entries(types)) for (const [weapon, element] of Object.entries(weapons)) {
    assert.deepEqual(weaponDamage(weapon), { type, element });
    for (const map of new Set(MONSTERS.map(m => m.map)))
      assert.ok(MONSTERS.some(m => m.map === map && elementPct(element, monsterDefense(m).element) >= 100), weapon + ' ' + map);
  }
});

test('the five-element cycle, two symmetric pairs, ice alias and neutral interactions', () => {
  const cycle: Element[] = ['Thủy', 'Hỏa', 'Mộc', 'Thổ', 'Lôi'];
  const elements: Element[] = [...cycle, 'Băng', 'Quang', 'Ám', 'Phong', 'Vô'];
  const index = (a: Element) => cycle.indexOf(a === 'Băng' ? 'Thủy' : a);
  for (const a of elements) for (const b of elements) {
    const gap = index(a) < 0 || index(b) < 0 ? 0 : (index(b) - index(a) + 5) % 5;
    const expected = ['QuangÁm', 'ÁmQuang'].includes(a + b) ? 110 : ['PhongThổ', 'ThổPhong'].includes(a + b) ? 105 : gap === 1 ? 110 : gap === 4 ? 90 : 100;
    assert.equal(elementPct(a, b), expected, a + ' vs ' + b);
  }
});

test('defence scales by type, piercing precedes super crit and the true part bypasses armour', () => {
  const defense = { armor: 200, resistance: 600, element: 'Vô' as const };
  const ratio = (weapon: string, skill: string, crit = false, pure = 0) => mitigation(weapon, skill, 100, crit, defense, pure).factor;
  assert.equal(ratio('Kiếm', 'normal'), .5);
  assert.equal(ratio('Quạt', 'normal'), .25);
  assert.ok(Math.abs(ratio('Kiếm', 'r') - .6) < 1e-10);
  assert.equal(ratio('Kiếm', 'r'), ratio('Kiếm', 'r', false, 10));
  for (const skill of ['normal', 'r']) {
    assert.equal(ratio('Thương', skill), 200 / 320);
    assert.ok(Math.abs(ratio('Thương', skill, true) - 200 / 260) < 1e-10);
  }
  assert.equal(ratio('Thương', 'q'), .5);
  const hit = { weapon: 'Kiếm', skill: 'normal', power: 100, bonus: 0 };
  for (const armor of [0, -200]) assert.equal(resolveDamage({ ...hit, defense: { ...defense, armor } }).finalDamage, 106);
  assert.equal(resolveDamage({ ...hit, defense: { ...defense, armor: 1e10 } }).finalDamage, 1);
  assert.equal(resolveDamage({ ...hit, defense, skill: 'e' }).finalDamage, 0);
  const r = resolveDamage({ ...hit, defense, skill: 'r', roll: .99 });
  assert.equal(r.finalDamage, Math.round(312 * 2.4 * (.2 + .8 * 2 / 3)));
  assert.ok(Math.abs(r.trueShare! - .2 / (.2 + .8 * 2 / 3)) < 1e-10);
});

test('species and boss shells compensate health once, even for a named boss', () => {
  const health = (name: string, boss = false) => defendedHp(100, { name, level: 10, boss });
  assert.deepEqual([health('Linh Thỏ'), health('Nham Giáp Quy'), health('Cổ Hồn Thủ Vực', true), health('Cổ Lôi Giao', true)], [100, 84, 89, 90]);
});
