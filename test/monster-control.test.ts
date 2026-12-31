import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COOLDOWN_MS, MonsterControl, strikeEffect } from '../dist-server/rules.js';

test('five weapon skills have distinct effects, normal attacks have none', () => {
  assert.equal(strikeEffect('Quyền', 'q'), 'slow');
  assert.equal(strikeEffect('Thương', 'w'), 'slow');
  assert.equal(strikeEffect('Bút', 'q'), 'root');
  assert.equal(strikeEffect('Quyền', 'w'), 'stun');
  assert.equal(strikeEffect('Đao', 'r'), 'drain');
  assert.equal(strikeEffect('Đao', 'normal'), undefined);
});
test('a root stops movement only, shares immunity with stun and can overlap a slow', () => {
  const c = new MonsterControl();
  c.apply('root', false, 0);
  c.apply('slow', false, 100);
  c.apply('stun', false, 101);
  assert.equal(c.stunned(102), false);
  assert.equal(c.label(102), 'Trói · Chậm');
  assert.equal(c.speed(false, 1499), 0);
  assert.equal(c.speed(false, 1500), 0.7);
  assert.equal(c.speed(false, 2100), 1);
  c.apply('stun', false, 7499);
  assert.equal(c.stunned(7499), false);
  c.apply('stun', false, 7500);
  assert.equal(c.stunned(8499), true);
  assert.equal(c.stunned(8500), false);
  c.clear();
  c.apply('stun', false, 8501);
  assert.equal(c.stunned(8501), true);
});
test('resistant monsters ignore holds and take only half the slow', () => {
  const c = new MonsterControl();
  c.apply('root', true, 0);
  c.apply('stun', true, 0);
  c.apply('slow', true, 0);
  assert.equal(c.label(1), 'Chậm');
  assert.equal(c.speed(true, 1), 0.85);
});

for (const attackers of [['Bút'], ['Quyền'], ['Bút', 'Quyền', 'Bút']]) {
  test(attackers.join(' + ') + ' cannot hold a shared target for over 25% of 30 seconds', () => {
    const target = new MonsterControl();
    const casts = attackers.map((weapon, i) => {
      const skill = weapon === 'Bút' ? 'q' : 'w';
      return { effect: strikeEffect(weapon, skill), next: i * 300, cooldown: COOLDOWN_MS[skill] };
    });
    let heldMs = 0;
    for (let now = 0; now < 30_000; now++) {
      for (const cast of casts) {
        if (now < cast.next) continue;
        target.apply(cast.effect, false, now);
        cast.next += cast.cooldown;
      }
      if (target.speed(false, now) === 0) heldMs++;
    }
    assert.ok(heldMs > 1500 && heldMs <= 7500, 'held for ' + heldMs + ' ms');
  });
}
