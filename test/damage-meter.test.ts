import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({ resolve: (s, ctx, next) => next(s === '../server/defense-rules' ? new URL('../dist-server/defense-rules.js', import.meta.url).href : s, ctx) });
const { addHit, newMeter, report } = await import('../src/client/damage-meter.ts');

test('empty and sub-second fights have finite rates, heals and excess damage do not count', () => {
  const meter = newMeter();
  addHit(meter, { at: 1, skill: 'e' });
  const empty = report(meter);
  assert.deepEqual([empty.total, empty.seconds, empty.perSecond], [0, 0, 0]);
  assert.deepEqual(empty.parts[0].rows.map(r => r.label), ['Thường', 'Q', 'W', 'R']);
  assert.ok(empty.parts.every(p => p.rows.every(r => r.percent === 0 && !r.hits)));
  const hit = { at: 1000, skill: 'q' as const, dmg: 100, hpDamage: 9, absorbedByShield: 20 };
  addHit(meter, hit);
  const one = report(meter);
  assert.equal(meter.shield, 20);
  assert.deepEqual([one.total, one.seconds, one.perSecond], [9, 0, 9]);
});

test('three seconds count, one millisecond longer does not, and shares include splash and true damage', () => {
  const meter = newMeter();
  addHit(meter, { at: 0, skill: 'q', hpDamage: 20 });
  addHit(meter, { at: 3000, skill: 'q', hpDamage: 10, side: true });
  addHit(meter, { at: 6001, skill: 'r', hpDamage: 90, weapon: 'Kiếm', trueShare: 0.2 });
  const r = report(meter);
  assert.deepEqual([r.total, r.seconds, r.perSecond], [120, 3, 40]);
  const row = (label: string) => r.parts.flatMap(p => p.rows).find(p => p.label === label);
  assert.deepEqual(row('Q'), { label: 'Q', damage: 30, hits: 2, percent: 25 });
  assert.equal(row('Các con khác')?.damage, 10);
  assert.equal(row('Chân thương')?.damage, 18);
  assert.equal(row('Vật lý')?.damage, 72);
});

test('tier, weapon, time and splash rows attribute only HP removed by each part of a burst', () => {
  const meter = newMeter();
  const totals = (id: string) => report(meter).parts.find(p => p.id === id)!.rows.map(row => row.damage);
  assert.deepEqual(totals('tier'), [0, 0, 0]);
  addHit(meter, { at: 0, skill: 'w', weapon: 'Quạt', hpDamage: 10, hitTier: 'crit' });
  addHit(meter, { at: 1000, skill: 'w', weapon: 'Quạt', hpDamage: 3, side: true, overTime: true });
  addHit(meter, { at: 1100, skill: 'r', weapon: 'Quạt', hpDamage: 50, hitTier: 'super', side: true, burst: { dmg: 60, hpDamage: 2 } });
  addHit(meter, { at: 1800, skill: 'r', weapon: 'Kiếm', hpDamage: 35, hitTier: 'normal', trueShare: .2 });
  assert.equal(meter.total, 100);
  assert.deepEqual(totals('skill'), [0, 0, 13, 87]);
  assert.deepEqual(totals('tier'), [35, 10, 50]);
  assert.deepEqual(totals('type'), [28, 65, 7]);
  assert.deepEqual(totals('time'), [95, 5]);
  assert.deepEqual(totals('splash'), [45, 55]);
});
