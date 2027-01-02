// The road to Chí Tôn (issue #428): how long it takes, and that monsters far below pay less.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HUNT_OVER_PCT, TOP_LAYER, huntDailyCap, huntPay, layerNeed, levelPct, meleeDamage, tribulationNeed } from '../dist-server/rules.js';
import { REALMS } from '../dist-server/stats.js';
import { DEFAULTS } from '../src/client/auto-farm.ts';
import { hunt, huntingRates, simulatePace } from '../design/mo-phong-tu-vi.ts';

const rates = huntingRates(), pace = simulatePace(rates);

test('the first rabbit hunt lasts through the first refill without pills, even without an offensive R', () => {
  // Same spot as test/hunt.ts. Hold layer 1 for the full minute, without its level-up refill.
  for (const skills of [DEFAULTS.skills, DEFAULTS.skills.filter(k => k !== 'r')]) {
    const run = hunt(0, 1, 'village', 1, { ...DEFAULTS, skills }, { x: 420, y: 1000 });
    assert.equal(run.defeatsPerHour, 0, skills.join(','));
    assert.ok(run.perHour / 60 >= layerNeed(1), 'enough cultivation to reach layer 2');
  }
});

test('the gentler bite is confined to the first rabbit camp', () => {
  const rabbit = { map: 'village', name: 'Linh Thỏ', level: 1, boss: false };
  assert.equal(meleeDamage(rabbit), 1);
  assert.equal(meleeDamage({ ...rabbit, map: 'bicanh:1' }), 6);
  assert.equal(meleeDamage({ ...rabbit, name: 'Linh Hồ', level: 2 }), 8);
  assert.equal(meleeDamage({ ...rabbit, boss: true }), 6);
});

test('an hour a day: Ngưng Hồn in the first sitting, Chí Tôn after 28 to 42 hours, failed tribulations included', () => {
  const casual = pace[0], first = casual.hours[1] * 60;
  assert.ok(Math.abs(casual.hours.at(-1)! / 34.9 - 1) <= 0.10, 'within 10% of the #428 baseline');
  assert.ok(first >= 30 && first <= 45, `Ngưng Hồn after ${first} minutes`);
  assert.ok(casual.hours.at(-1)! >= 28 && casual.slowest <= 42, `Chí Tôn after ${casual.hours.at(-1)} h, the unlucky after ${casual.slowest} h`);
});

test('ten hours of auto-farm a day still take a week', () => {
  assert.ok(pace[2].days >= 6, `${pace[2].days} days`);
});

test('the daily cap is worth about two hours of hunting at every realm', () => {
  rates.forEach((at, realm) => {
    const hours = huntDailyCap(REALMS[realm]) / at.at(-1)!.perHour;
    assert.ok(hours > 1.6 && hours < 2.4, `${REALMS[realm]}: ${hours} h`);
  });
});

test('every realm asks for more than the last one, and nine layers fit into the first tribulation', () => {
  for (let i = 1; i < REALMS.length; i++) assert.ok(tribulationNeed(i) > tribulationNeed(i - 1));
  for (let layer = 1; layer < TOP_LAYER; layer++) assert.ok(layerNeed(layer) > layerNeed(layer - 1));
  assert.ok(layerNeed(TOP_LAYER - 1) <= tribulationNeed(0));
});

test('a monster pays in full up to three levels below, then less and less, never nothing', () => {
  assert.deepEqual([25, 8, 6, 5, 4, 3, 2, 1].map((level) => levelPct(REALMS[4], level, 4)), [100, 100, 100, 80, 60, 40, 20, 10]);
  assert.equal(levelPct(REALMS[0], 1), 100);
  assert.equal(levelPct(REALMS.at(-1)!, 1), 10);
});

test('past the cap a quarter is paid, also for the monster that crosses it', () => {
  const cap = huntDailyCap(REALMS[0]);
  assert.deepEqual(huntPay(REALMS[0], 0, 35), { paid: 35, used: 35 });
  assert.deepEqual(huntPay(REALMS[0], cap - 20, 100), { paid: 20 + 80 * HUNT_OVER_PCT / 100, used: cap });
  assert.deepEqual(huntPay(REALMS[0], cap, 100), { paid: HUNT_OVER_PCT, used: cap });
  assert.deepEqual(huntPay(REALMS[1], cap, 100), { paid: 100, used: cap + 100 }, 'a new realm adds only the difference');
});

test('claiming all quests without spending hunting time still respects progression targets', () => {
  const questing = pace.find(habit => habit.quests)!;
  const first = questing.hours[1] * 60;
  assert.ok(first >= 30 && first <= 45);
  assert.ok(questing.hours.at(-1)! < pace[0].hours.at(-1)!);
  assert.ok(questing.hours.at(-1)! >= 28 && questing.slowest <= 42);
});
