import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REALMS, LEGACY_REALMS, stageOf, baseStats, combatLevel } from '../dist-server/realms.js';
import { GEAR, DROP_GEAR, gearRefusal, GRADES } from '../dist-server/shop-rules.js';
import { QUALITIES, RING_YEARS, SOUL_BEASTS, SOUL_DROP, absorbGranted, discardRing, grantPassed, huntYears, nextRingSlot, qualityOf, readBag, receiveRing, ringFit, rollDungeonRing, rollHuntDrop, standardRing, validForSlot } from '../dist-server/soul-ring-rules.js';
import { SOUL_CORES, SOUL_TRAITS, soulBook, soulSlots, soulSkill, soulProcs } from '../dist-server/soul-skill-rules.js';
import { trialLack, trialHp, lightningPlan, failLoss, woundText, strikeDamage } from '../dist-server/tribulation-rules.js';
import { FIELD } from '../dist-server/battlefield.js';
import { Wounds } from '../dist-server/damage-over-time.js';
import { duelMap } from '../dist-server/duel-rules.js';
import { castStats } from '../dist-server/cast-rules.js';
import { plainCast, tribulationNeed } from '../dist-server/rules.js';

test('every legacy band preserves power, health, spirit, relative order and wearable equipment', () => {
  const byGrade = [1, 1, 2, 3, 4, 7, 10, 13, 16, 19];
  let previous = 0;
  for (const [i, old] of LEGACY_REALMS.entries()) for (let layer = 1; layer <= (i ? 1 : 15); layer++) {
    const next = stageOf({ realm: old, layer }), realm = REALMS[next.realm - 1];
    const base = baseStats(realm, next.layer);
    assert.equal(combatLevel(realm, next.layer), i + 1);
    assert.ok(base.maxHp >= (i ? 288 + 80 * i : 120 + (layer - 1) * 12));
    assert.ok(base.power >= 2 + (i ? 30 * i : 2 * (layer - 1)));
    assert.ok(base.maxMp >= 80 + 40 * i);
    assert.ok(next.realm * 9 + next.layer >= previous);
    previous = next.realm * 9 + next.layer;
    for (const item of [...Object.values(GEAR), ...Object.values(DROP_GEAR)]) {
      if (byGrade[GRADES.indexOf(item.grade)] <= i + 1) assert.equal(gearRefusal(item, realm, undefined, next.layer), '', item.name);
    }
  }
});

test('each trial checks ring boundaries, cultivation and the story gate even when wounded', () => {
  assert.deepEqual([10, 100, 1000, 10000, 100000].map(qualityOf), QUALITIES);
  for (const { slot, standard: [lo, hi], safeMax } of RING_YEARS) {
    const realm = REALMS[slot - 1], cultivation = tribulationNeed(slot - 1);
    const years = [lo - 1, lo, hi, safeMax, safeMax + 1];
    assert.deepEqual(years.map(y => ringFit(slot, y)), ['below', 'standard', 'standard', 'safe', 'over']);
    assert.deepEqual(years.map(y => validForSlot(slot, y)), [false, true, true, true, false]);
    const trial = { realm, layer: 9, cultivation, honor: 30, yiJing: 'Sinh Tử', kienTuongMs: 60000, rings: [standardRing(slot)], woundUntil: Date.now() + 60000 };
    assert.equal(trialLack(trial), '');
    assert.match(trialLack({ ...trial, layer: 8 }), /9 tầng/);
    assert.match(trialLack({ ...trial, cultivation: cultivation - 1 }), /tu vi/);
    assert.match(trialLack({ ...trial, rings: [] }), /hồn hoàn/);
    assert.match(trialLack({ ...trial, rings: [{ ...standardRing(slot), years: safeMax + 1 }] }), /hồn hoàn/);
    if (slot === 4) assert.match(trialLack({ ...trial, kienTuongMs: 59999 }), /Kiến Tướng/);
    if (slot === 6) assert.match(trialLack({ ...trial, yiJing: '' }), /Ý Cảnh/);
    if (slot === 8) assert.match(trialLack({ ...trial, honor: 29 }), /30 chiến công/);
  }
  assert.equal(nextRingSlot('Chí Tôn'), 0);
  assert.ok(lightningPlan(7).length > lightningPlan(0).length);
  assert.equal(trialHp(100, true, 3), 178);
  for (let n = 0; n < 100; n++) assert.ok(failLoss(n) >= 0 && failLoss(n) <= n);
  assert.equal(strikeDamage({ woundUntil: 600000 }, 100, 599999), 85);
  assert.match(woundText(600000, 0), /10 phút/);
  assert.equal(strikeDamage({ woundUntil: 600000 }, 100, 600000), 100);
  assert.equal(woundText(600000, 600000), '');
});

test('one weighted drop, pity priority, capped hunt years, and high slots from chests', () => {
  for (const name of ['Tuyết Lang', 'Sương Ưng', 'Hỏa Tích Dịch', 'Sa Hạt']) assert.ok(SOUL_BEASTS[name].element && SOUL_BEASTS[name].trait);
  for (const name of Object.keys(SOUL_BEASTS)) assert.ok(huntYears(name, () => 1) < 10_000);
  const beast = { name: 'Tuyết Lang' }, shares = [{ damage: 25, pity: 0 }, { damage: 75, pity: 0 }];
  assert.equal(rollHuntDrop(beast, shares, () => 0.99).finder, -1);
  for (const [roll, index] of [[0.24, 0], [0.26, 1]]) {
    const dice = [0, 0.5, roll];
    assert.equal(rollHuntDrop(beast, shares, () => dice.shift()!).finder, index);
  }
  shares[0].pity = SOUL_DROP.huntPity;
  const forced = rollHuntDrop(beast, shares, () => 0.99);
  assert.ok(forced.pityForced && forced.finder === 0 && forced.ring?.species === beast.name);
  for (const [i, realm] of REALMS.entries()) {
    const { ring, pity } = rollDungeonRing(realm, SOUL_DROP.dungeonPity, () => 0.99);
    if (i >= 5 && i < 8) {
      assert.ok(ring && ring.slot === i + 1 && validForSlot(i + 1, ring.years));
      assert.equal(pity, 0);
      assert.equal(ring.source, 'dungeon');
      assert.equal(rollDungeonRing(realm, 0, () => 0).ring?.source, 'offer');
    } else assert.equal(ring, undefined);
  }
});

test('a full bag keeps its overflow and each passed ring is granted once', () => {
  let bag = readBag({});
  for (let i = 0; i < 12; i++) bag = receiveRing(bag, standardRing(1, String(i))).bag;
  const next = receiveRing(bag, standardRing(1, 'extra'));
  assert.ok(next.held);
  const freed = discardRing(next.bag, '0');
  assert.equal(freed.rings.length, 12);
  assert.equal(freed.rings.at(-1)?.id, 'extra');
  assert.equal(freed.hold.length, 0);
  for (const [i, realm] of REALMS.entries()) {
    const once = grantPassed(realm, readBag({}));
    assert.equal(once.rings.length, i);
    assert.deepEqual(grantPassed(realm, once), once);
    const c = { realm, state: { soulAbsorbed: [] } };
    absorbGranted(c);
    absorbGranted(c);
    assert.deepEqual(c.state.soulAbsorbed, once.rings);
    assert.deepEqual(readBag(c.state).rings, []);
    const book = soulBook(realm, c.state);
    assert.equal(book.rings.length, Math.min(i, 5));
    assert.equal(book.equipped.filter(Boolean).length, Math.min(i, 2));
  }
});

test('128 distinct active skills, quality improves PvE only, secondary hits never chain', () => {
  const names = new Set<string>();
  for (const weapon of Object.keys(SOUL_CORES)) for (const trait of SOUL_TRAITS) for (let slot = 1; slot <= 4; slot++) {
    const ring = { ...standardRing(slot), trait };
    const skill = soulSkill(weapon, ring)!, rare = { ...ring, quality: 'Tinh' as const };
    names.add(skill.name);
    assert.ok(skill.text && skill.seconds > 0 && skill.cooldown > 0);
    assert.ok(soulSkill(weapon, rare)!.seconds > skill.seconds);
    assert.ok(soulSkill(weapon, rare)!.cooldown < skill.cooldown);
    assert.deepEqual(soulSkill(weapon, rare, true), soulSkill(weapon, ring, true));
  }
  assert.equal(names.size, 128);
  const skill = soulSkill('Quyền', { ...standardRing(3), trait: 'Truy Kích' })!;
  const hits = soulProcs({ amount: 100 }, skill, 'Quyền', true);
  assert.deepEqual(hits.map(h => [h.kind, h.amount]), [['reflect', 10], ['summon', 8], ['drain', 8]]);
  for (const hit of hits) assert.deepEqual(soulProcs(hit, skill, 'Quyền', true), []);
  const book = soulBook('Chí Tôn', { soulAbsorbed: [1, 2, 3, 4, 5, 6, 7, 8].map(n => standardRing(n)), soulSlots: [3, 4] });
  const who = { weapon: 'Kiếm', realm: 'Chí Tôn', soulBook: JSON.stringify(book) };
  assert.deepEqual(soulSlots(who).map(s => s?.slot), [3, 4, 5]);
  assert.ok(castStats(who, 'q').multiplier > castStats({ ...who, soulBook: '' }, 'q').multiplier);
  assert.deepEqual(soulSlots({ ...who, map: FIELD }), []);
  assert.deepEqual(castStats({ ...who, map: FIELD }, 'q'), plainCast('Kiếm', 'q'));
  assert.equal(soulSlots({ ...who, map: duelMap('a') })[2]?.passivePct, 5);
});

test('two soul poisons coexist with weapon poison and vanish on departure', () => {
  const mob = { boss: false, maxHp: 1000, wounds: '' }, wounds = new Wounds<typeof mob>();
  for (const slot of [1, 2, undefined]) wounds.start(mob, 'a', 'poison', [slot ?? 3, 4], 0, false, slot);
  assert.deepEqual(wounds.due(1000, () => true).map(t => t.damage), [1, 2, 3]);
  wounds.dropAttacker('a');
  assert.deepEqual(wounds.due(2000, () => true), []);
  assert.equal(mob.wounds, '');
});
