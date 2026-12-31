// The one formula for a player's strike on a monster (issue #373). How the room uses it: test/shared-kill.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveDamage } from '../dist-server/damage-rules.js';
import type { Strike } from '../dist-server/damage-rules.js';
import { SKILLS } from '../dist-server/rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';

/** Base damage as it was when the formula still stood in WorldRoom.ts, written out so that a change of SKILL_STATS shows here. */
const BASE = { normal: 16, q: 24, w: 20, r: 52 };
const WEAPONS = ['Kiếm', 'Đao', 'Trượng', 'Quyền', 'Cung', 'Quạt', 'Thương', 'Bút'];

test('all 8 weapons and 4 striking skills deal base + power + bonus, as before', () => {
  assert.deepEqual(Object.keys(SKILLS).sort(), [...WEAPONS].sort());
  const fighters = [
    { power: 2, bonus: 7 }, // a new character with starting gear
    { power: 2, bonus: 57 },
    { power: 572, bonus: 378 },
    ...REALMS.map((realm) => derivedStats(realm, 1, {})),
  ];
  for (const weapon of WEAPONS) for (const [skill, base] of Object.entries(BASE)) for (const { power, bonus } of fighters) {
    // The one exception: the staff ultimate heals and has struck nobody since PR #480.
    const old = weapon === 'Trượng' && skill === 'r' ? 0 : base + power + bonus;
    const label = `${weapon} ${skill} ${power}+${bonus}`;
    assert.deepEqual(resolveDamage({ weapon, skill, power, bonus, hp: 1e6 }), { finalDamage: old, hpDamage: old, overkill: 0 }, label);
    assert.equal(resolveDamage({ weapon, skill, power, bonus }).finalDamage, old, `${label}, on the skill sheet`);
  }
});

test('healing with E is no strike', () => {
  for (const weapon of WEAPONS) assert.equal(resolveDamage({ weapon, skill: 'e', power: 2, bonus: 7, hp: 55 }).finalDamage, 0, weapon);
});

test('the killing blow takes only the health that is left', () => {
  const strike = { weapon: 'Kiếm', skill: 'normal', power: 2, bonus: 7 };
  assert.deepEqual(resolveDamage({ ...strike, hp: 5 }), { finalDamage: 25, hpDamage: 5, overkill: 20 });
  assert.deepEqual(resolveDamage({ ...strike, hp: 25 }), { finalDamage: 25, hpDamage: 25, overkill: 0 });
  assert.deepEqual(resolveDamage({ ...strike, hp: 26 }), { finalDamage: 25, hpDamage: 25, overkill: 0 });
});

test('the same strike always gives the same result and is not changed by it', () => {
  const strike: Strike = Object.freeze({ weapon: 'Bút', skill: 'q', power: 30, bonus: 12, hp: 40 });
  const first = resolveDamage(strike);
  for (let i = 0; i < 100; i++) assert.deepEqual(resolveDamage(strike), first);
});
