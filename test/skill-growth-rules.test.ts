import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEGACY_REALMS as REALMS } from '../dist-server/realms.js';
import { COOLDOWN_MS, SKILLS, STAFF_HEAL, healSkill, weaponSkills } from '../dist-server/rules.js';
import {
  attemptBreakthrough, breakthroughTier, canAttemptBreakthrough, chooseMutation, raiseSkill,
  resolveSkillAtState, skillDef, stageOf, type Progression,
} from '../dist-server/skill-growth-rules.js';

const sword = skillDef('Kiếm', 'q');
const progress = (realm: number, level = 1): Progression => ({ realm, layer: 9, level });

test('all 20 legacy realms cover all 81 layers in order, including caps and bridge progress', () => {
  const seen = new Set<number>();
  const bounds = [[1, 9], [10, 13], [14, 18], [19, 22], [23, 27], [28, 31], [32, 36],
    [37, 39], [40, 42], [43, 45], [46, 48], [49, 51], [52, 54], [55, 57], [58, 60], [61, 63],
    [64, 67], [68, 72], [73, 80], [81, 81]];
  assert.equal(REALMS.length, bounds.length);
  let previous = 0;
  for (const [i, realm] of REALMS.entries()) {
    for (let pct = 0; pct <= 110; pct++) {
      const stage = stageOf({ realm, cultivation: (60_000 + 35_000 * i) * pct / 100, bridge: Math.floor(pct / 12) });
      const n = (stage.realm - 1) * 9 + stage.layer;
      assert.ok(n >= previous && stage.layer >= 1 && stage.layer <= 9, realm);
      if (pct === 0) assert.equal(n, bounds[i][0]);
      if (pct === 100) assert.equal(n, bounds[i][1]);
      previous = n;
      seen.add(n);
    }
  }
  assert.equal(seen.size, 81);
  for (let layer = 1; layer <= 15; layer++) {
    assert.deepEqual(stageOf({ realm: 'Ngưng Khí', layer }), stageOf({ realm: 'Ngưng Khí', cultivation: 250 * layer * (layer - 1) }));
  }
  assert.throws(() => stageOf({ realm: 'Thần Cảnh' }), RangeError);
});

test('all weapons keep their base stats and only their assigned evolutions at each tier', () => {
  assert.equal(Object.keys(SKILLS).length, 8);
  for (const [index, realm] of [1, 4, 7, 9].entries()) {
    for (const [weapon, slots] of Object.entries(SKILLS)) for (const [slot, name] of Object.entries(slots)) {
      const def = skillDef(weapon, slot), stats = weaponSkills(weapon)[slot];
      const actual = resolveSkillAtState(def, progress(realm));
      const multiplier = [1, 1.08, 1.16, 1.25][index];
      assert.equal(def.name, name);
      assert.equal(actual.multiplier, multiplier);
      assert.equal(actual.vfxTier, index + 1);
      assert.equal(actual.area.expanded, index >= 2);
      const staff = def.id === 'Trượng:r';
      assert.equal(actual.damage, staff ? 0 : stats.damage * multiplier);
      const baseHeal = slot === 'e' ? healSkill(weapon).healPct : staff ? STAFF_HEAL.healPct : 0;
      assert.equal(actual.healPct, baseHeal + (index && def.id === 'Trượng:e' ? 4 : 0));
      const cuts = new Map([['Kiếm:q', 10], ['Quyền:e', 15], ['Thương:r', 10], ['Bút:w', 12]]);
      const cut = index ? cuts.get(def.id) ?? 0 : 0;
      assert.equal(actual.cooldown, COOLDOWN_MS[slot] * (100 - cut) / 100);
      assert.equal(actual.mp, index && def.id === 'Quạt:w' ? stats.mp * 0.7 : stats.mp);
      assert.equal(actual.range, stats.range + (index && ['Cung:normal', 'Cung:q'].includes(def.id) ? 20 : 0));
      const drain = index && ['Đao:q', 'Đao:r'].includes(def.id);
      assert.deepEqual(actual.effects, drain ? [{ kind: 'drain', pct: 5, noProc: true }] : []);
      const inside = resolveSkillAtState(def, progress(realm), { inDomain: true });
      assert.equal(inside.multiplier > multiplier, realm === 9);
    }
  }
  assert.deepEqual(Array.from({ length: 9 }, (_, n) => breakthroughTier(n + 1)), [1, 1, 1, 2, 2, 2, 3, 3, 4]);
  assert.throws(() => breakthroughTier(10), RangeError);
  assert.throws(() => resolveSkillAtState(sword, progress(10)), RangeError);
  assert.throws(() => skillDef('constructor', 'q'), RangeError);
  assert.throws(() => skillDef('Kiếm', '__proto__'), RangeError);
});

test('raising a skill respects its unlock, current layer and previous-realm cap', () => {
  const p = { realm: 1, layer: 3, level: 3 };
  const blocked = raiseSkill(sword, p);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.ok(blocked.reason);
  assert.equal(raiseSkill({ ...sword, realmReq: 2 }, p).ok, false);
  assert.equal(raiseSkill({ ...sword, layerReq: 4 }, p).ok, false);
  assert.equal(resolveSkillAtState(sword, p).multiplier, 1.02);
  const next = attemptBreakthrough(progress(1, 8), true).state;
  assert.deepEqual(next, { realm: 2, layer: 1, level: 8 });
  const raised = raiseSkill(sword, next);
  assert.equal(raised.state.level, 9);
  assert.equal(raiseSkill(sword, raised.state).ok, false);
  assert.equal(resolveSkillAtState(sword, raised.state).multiplier, 1.08);
});

test('switching branches replaces the effect at each milestone, and secondary effects cannot chain', () => {
  const blade = skillDef('Đao', 'q');
  assert.equal(chooseMutation(blade, progress(4, 2), 'A').ok, false);
  assert.equal(chooseMutation(blade, progress(4, 3), 'C').ok, false);
  for (const level of [3, 5, 6, 8, 9]) {
    let p = progress(4, level);
    for (const branch of ['A', 'B', 'A', 'B']) {
      p = chooseMutation(blade, p, branch).state;
      const { effects, mutation } = resolveSkillAtState(blade, p);
      assert.equal(mutation, branch);
      assert.deepEqual(effects, [{ kind: 'drain', pct: 5, noProc: true },
        { kind: 'mutation', branch, rank: Math.floor(level / 3), noProc: true }]);
      for (const source of effects) assert.deepEqual(resolveSkillAtState(blade, p, { source }).effects, []);
    }
  }
});

test('failure preserves the original stage and allows a retry, R10 is never playable', () => {
  const p = progress(3, 7);
  assert.equal(canAttemptBreakthrough({ ...p, layer: 8 }), false);
  assert.equal(canAttemptBreakthrough(progress(9)), false);
  assert.throws(() => attemptBreakthrough(progress(10), true), RangeError);
  const failed = attemptBreakthrough(p, false);
  assert.deepEqual(failed, { ok: false, state: { realm: 3, layer: 9, level: 7 } });
  assert.ok(canAttemptBreakthrough(failed.state));
  assert.deepEqual(attemptBreakthrough(failed.state, true), { ok: true, state: { realm: 4, layer: 1, level: 7 } });
});

test('live growth keeps the base cast, scales milestones once and normalizes both arenas', async () => {
  const { castStats } = await import('../dist-server/cast-rules.js');
  assert.deepEqual(castStats({ weapon: 'Kiếm', realm: 'Khai Hồn', layer: 3 }, 'r').notes?.[0], ['Đại cảnh', 'Khai Hồn tầng 3']);
  const { plainCast } = await import('../dist-server/rules.js');
  const { FIELD } = await import('../dist-server/battlefield.js');
  const { duelMap } = await import('../dist-server/duel-rules.js');
  for (const weapon of Object.keys(SKILLS)) for (const slot of Object.keys(SKILLS[weapon])) {
    const who = { weapon, realm: 'Khai Hồn', layer: 9 };
    const base = plainCast(weapon, slot), fresh = castStats(who, slot);
    for (const key of ['cooldown', 'range', 'mp', 'healPct', 'multiplier', 'drainPct'] as const) assert.equal(fresh[key], base[key]);
    for (const level of [3, 6, 9]) {
      const cast = (mutation: string, map?: string) => castStats({ ...who, skillBook: JSON.stringify({ [slot]: { level, mutation } }), map }, slot);
      const strength = (1 + (level - 1) / 100) * (1 + level / 3 * 0.02);
      assert.equal(cast('A').multiplier, strength);
      assert.equal(cast('A').healPct, Math.round(base.healPct * strength * 100) / 100);
      assert.equal(cast('B').cooldown, Math.round(base.cooldown * (1 - level / 3 * 0.02)));
      assert.deepEqual(cast('A', FIELD), base);
      assert.equal(cast('A', duelMap('match')).multiplier, 1.02);
      assert.equal(cast('B', duelMap('match')).cooldown, Math.round(base.cooldown * 0.98));
    }
  }
});
