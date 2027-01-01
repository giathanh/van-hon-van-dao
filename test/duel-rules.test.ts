import assert from 'node:assert/strict';
import test from 'node:test';
import { allFights, GAPS, tooShortOrLong } from '../design/mo-phong-dau.ts';
import { DUEL, countDuel, duelMap, outcomeOf, verdict } from '../dist-server/duel-rules.js';
import { castStats } from '../dist-server/cast-rules.js';
import { plainCast, SKILLS, SKILL_STATS } from '../dist-server/rules.js';

test('health, disconnects and remaining fractions settle each duel once', () => {
  const a = { hp: 40, maxHp: 100, awayMs: 0 }, b = { ...a, hp: 50, maxHp: 200 };
  const down = { ...a, hp: 0 }, gone = { ...a, awayMs: DUEL.awayMs };
  assert.equal(verdict([a, b], false), undefined);
  assert.deepEqual(verdict([a, b], true), { winner: 0, ending: 'time' });
  assert.deepEqual(verdict([a, a], true), { winner: -1, ending: 'time' });
  assert.deepEqual(verdict([down, a], false), { winner: 1, ending: 'down' });
  assert.deepEqual(verdict([down, down], false), { winner: -1, ending: 'down' });
  assert.deepEqual(verdict([a, gone], false), { winner: 0, ending: 'away' });
  assert.deepEqual(verdict([gone, gone], false), { winner: -1, ending: 'away' });
  const won = countDuel(undefined, 'a', outcomeOf(0, 0));
  assert.deepEqual(countDuel(won, 'a', 'win'), won);
  assert.deepEqual(countDuel(countDuel(won, 'b', outcomeOf(0, 1)), 'c', outcomeOf(-1, 0)),
    { wins: 1, losses: 1, draws: 1, last: 'c' });
});

test('a test stage cannot override live skill stats or duel normalization', () => {
  for (const weapon of Object.keys(SKILLS)) for (const skill of Object.keys(SKILL_STATS)) {
    const spoofed = { weapon, growth: { realm: 9 }, level: 9, stage: 'R9T9' };
    const plain = plainCast(weapon, skill);
    assert.deepEqual(castStats(spoofed, skill), plain);
    for (const realm of ['Khai Hồn', 'Chí Tôn']) {
      assert.deepEqual(castStats({ ...spoofed, map: duelMap('one'), realm }, skill), plain);
      assert.deepEqual(castStats({ ...spoofed, realm }, skill), castStats({ weapon, realm }, skill));
    }
  }
});

test('all 64 matchups with healing last at least 20 seconds and finish before timeout at every pace', () => {
  const results = allFights();
  assert.equal(results.filter(f => f.heals).length, 64 * GAPS.length);
  assert.deepEqual(tooShortOrLong(results), []);
});

test('training strength, a rear hit and a critical hit scale the entire blow before rounding once', async () => {
  const { resolveDamage } = await import('../dist-server/damage-rules.js');
  for (const weapon of Object.keys(SKILLS)) for (const skill of Object.keys(SKILL_STATS)) {
    const base = { weapon, skill, power: 7, bonus: 4, hp: 25 };
    const { damage, scalePct } = plainCast(weapon, skill);
    assert.deepEqual(resolveDamage(base), resolveDamage({ ...base, multiplier: 1 }));
    const hit = resolveDamage({ ...base, multiplier: 1.25, factor: 1.5, roll: 0.95 });
    const expected = scalePct ? Math.round((damage * 100 + 11 * scalePct) * 3 / 100) : 0;
    assert.equal(hit.finalDamage, expected);
    assert.equal(hit.hpDamage + hit.overkill, expected);
  }
});
