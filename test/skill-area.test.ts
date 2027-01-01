import assert from 'node:assert/strict';
import test from 'node:test';
import { areaText, inZone, skillArea, splashMayHit, strikeSharePct, strikeTargets, strikeZone } from '../dist-server/skill-area.js';

const caster = { x: 0, y: 0 }, main = { x: 0, y: 190 };
test('circle skills use the correct centre, radius and inclusive edge', () => {
  for (const [weapon, radius] of Object.entries({ 'Kiếm': 140, 'Đao': 140, 'Quyền': 140, 'Trượng': 180, 'Cung': 160, 'Quạt': 170, 'Bút': 170 })) {
    for (const skill of radius === 170 ? ['w', 'r'] : ['w']) {
      const centre = radius === 140 ? caster : main;
      const zone = strikeZone(skillArea(weapon, skill)!, caster, main);
      assert.deepEqual(zone, { shape: 'circle', ...centre, radius });
      assert.ok(inZone(zone, { ...centre, x: radius }));
      assert.ok(!inZone(zone, { ...centre, x: radius + .01 }));
      assert.match(areaText(weapon, skill), /Tối đa 5 quái .*60%/);
      const grown = strikeZone(skillArea(weapon, skill, true)!, caster, main);
      assert.deepEqual(grown, { ...zone, radius: radius * 1.2 });
    }
  }
});

test('a spear sweeps along its facing angle, stopping on the edge of the line', () => {
  const zone = strikeZone(skillArea('Thương', 'r')!, caster, main);
  for (const [x, y] of [[45, 320], [-45, 0], [0, 320]]) assert.ok(inZone(zone, { x, y }));
  for (const [x, y] of [[45.1, 320], [-45.1, 0], [0, -.1], [0, 320.1]]) assert.ok(!inZone(zone, { x, y }));
  assert.deepEqual(skillArea('Thương', 'r', true), { shape: 'line', length: 384, width: 108 });
  assert.equal(skillArea('Thương', 'w'), undefined);
});

test('one guaranteed main target, four unique nearest neighbours and no incidental boss aggro', () => {
  const others = Array.from({ length: 8 }, (_, x) => ({ x: x + 1, y: 0 }));
  for (const weapon of ['Kiếm', 'Đao', 'Quyền']) {
    const targets = strikeTargets(weapon, 'w', caster, main, [main, ...others.slice().reverse(), ...others]);
    assert.deepEqual(targets, [main, ...others.slice(0, 4)]);
    assert.deepEqual(targets.map((_, i) => strikeSharePct(i)), [100, 60, 60, 60, 60]);
    assert.deepEqual(strikeTargets(weapon, 'r', caster, main, others), [main]);
  }
  assert.equal(skillArea('Trượng', 'r'), undefined);
  for (const boss of [true, false]) for (const event of [true, false]) {
    assert.equal(splashMayHit({ boss, event }, false), !(boss || event));
    assert.ok(splashMayHit({ boss, event }, true));
  }
});

test('five to seven monsters per camp stay within the income cap without sacrificing single-target weapons', async () => {
  const { splashHourly } = await import('../design/mo-phong-roi-do.ts');
  for (const count of [5, 6, 7]) {
    const rows = splashHourly(count);
    assert.equal(rows.length, 8);
    for (const { weapon, ratio } of rows) for (const [reward, value] of Object.entries(ratio))
      assert.ok(value <= 1.2, [count, weapon, reward, value].join(' '));
    const stats = (weapon: string) => rows.find(row => row.weapon === weapon)!;
    const average = rows.reduce((sum, row) => sum + row.kills, 0) / rows.length;
    assert.ok(stats('Thương').kills >= average * .85);
    for (const melee of ['Kiếm', 'Đao', 'Quyền', 'Thương']) for (const caster of ['Trượng', 'Quạt', 'Bút'])
      assert.ok(stats(melee).ttk <= stats(caster).ttk, [melee, stats(melee).ttk, caster, stats(caster).ttk].join(' '));
  }
});
