import assert from 'node:assert/strict';
import test from 'node:test';
import { Wounds, burstDamage, burstOf, splitOverTime, tickDamage, woundOf } from '../dist-server/damage-over-time.js';
import { resolveDamage } from '../dist-server/damage-rules.js';
import { derivedStats } from '../dist-server/stats.js';

const mob = () => ({ id: 'same', maxHp: 1000, boss: false, wounds: '' });
const alive = () => true;
test('the five ticks bring the first hit to exactly 115% after rounding', () => {
  for (let damage = 1; damage <= 5000; damage++) {
    const { first, ticks } = splitOverTime(damage);
    assert.equal(first, Math.round(40 * damage / 100));
    assert.equal(ticks.length, 5);
    assert.equal(first + ticks.reduce((a, b) => a + b, 0), Math.round(115 * damage / 100));
  }
  assert.deepEqual(['Quạt', 'Trượng', 'Bút', 'Kiếm'].map(w => woundOf(w, 'w')), ['bleed', 'poison', 'death', undefined]);
  assert.equal(burstOf('Quạt', 'r'), 'bleed');
  assert.equal(burstOf('Quạt', 'w'), undefined);
});

test('ticks use their original snapshot, refresh starts over and the marker clears', () => {
  const book = new Wounds(), m = mob(), ticks = [10, 11, 12, 13, 14];
  book.start(m, 'a', 'poison', [1, 2, 3], 0);
  book.start(m, 'a', 'poison', ticks, 800, true);
  ticks.fill(99);
  for (let i = 0; i < 5; i++) {
    const time = 1800 + 1000 * i;
    assert.equal(m.wounds, 'poison');
    assert.deepEqual(book.due(time - 1, alive), []);
    assert.deepEqual(book.due(time, alive), [{ mob: m, attacker: 'a', kind: 'poison', damage: 10 + i, side: true }]);
  }
  assert.equal(m.wounds, '');
  assert.deepEqual(book.due(10000, alive), []);
});

test('burst consumes only the remaining bleed of its caster, never poison or death', () => {
  const book = new Wounds(), m = mob();
  for (const [id, kind] of [['a', 'bleed'], ['b', 'bleed'], ['c', 'poison'], ['d', 'death']] as const) book.start(m, id, kind, [2, 3, 4], 0);
  assert.equal(book.due(1000, alive).length, 4);
  assert.equal(book.burst(m, 'a', 'bleed'), 14);
  for (const id of ['a', 'c', 'd']) assert.equal(book.burst(m, id, 'bleed'), 0);
  assert.equal(m.wounds, 'bleed,poison,death');
  assert.deepEqual(book.due(3000, alive).map(h => h.attacker), ['b', 'b', 'c', 'c', 'd', 'd']);
  assert.equal(m.wounds, '');
});

test('death, replacement, map exit and dropping an attacker clear weapon and soul wounds', () => {
  const book = new Wounds(), old = mob(), next = mob();
  book.start(old, 'a', 'bleed', [1], 0);
  assert.equal(book.burst(next, 'a', 'bleed'), 0);
  book.clear(old);
  assert.equal(old.wounds, '');
  book.start(next, 'a', 'poison', [10], 0, false, 1);
  book.start(next, 'a', 'bleed', [1], 0);
  book.start(next, 'b', 'death', [1], 0);
  book.dropAttacker('a');
  assert.equal(next.wounds, 'death');
  assert.deepEqual(book.due(1000, () => false), []);
  assert.equal(next.wounds, '');
  assert.deepEqual(book.due(2000, alive), []);
});

test('even at Chí Tôn the boss cap applies individually after doubling each remaining tick', () => {
  const boss = { ...mob(), boss: true };
  const whole = resolveDamage({ ...derivedStats('Chí Tôn', 9, {}), skill: 'w', weapon: 'Quạt' }).finalDamage;
  const { ticks } = splitOverTime(whole);
  for (const tick of ticks) assert.equal(tickDamage(tick, boss), 5);
  assert.equal(burstDamage([1, 3, ...ticks], boss), 2 + 5 + 25);
});
