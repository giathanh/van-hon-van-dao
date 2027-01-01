// The HUD's cultivation ring follows the same numbers the server uses to raise a layer and to allow a tribulation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { healSkill, TOP_LAYER, artifactHealPct, bodyLack, cultivationShown, tribulationLack, healAmount, mpRegen, realmProgress, tribulationText } from '../dist-server/rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';

test('realmProgress fills one bead per layer, then aims at the tribulation', () => {
  assert.deepEqual(realmProgress('Ngưng Khí', 1, 0), { beads: 0, goal: '0/500 tu vi' });
  assert.deepEqual(realmProgress('Ngưng Khí', 4, 4000), { beads: 3.5, goal: '4.000/5.000 tu vi' });
  assert.equal(realmProgress('Ngưng Khí', 4, 100).beads, 3, 'a failed tribulation can leave less than the layer needs');
  assert.deepEqual(realmProgress('Ngưng Khí', 15, 60_000), { beads: TOP_LAYER, goal: 'Đủ tu vi độ kiếp' });
  assert.equal(realmProgress('Ngưng Khí', 15, 300).goal, '300/60.000 tu vi');
  assert.deepEqual(realmProgress('Trúc Cơ', 1, 47_500), { beads: 7.5, goal: '47.500/95.000 tu vi' });
  assert.equal(realmProgress(REALMS.at(-2)!, 1, 0).goal, 'Vượt đủ 9 cầu');
  assert.equal(realmProgress(REALMS.at(-1)!, 1, 0).goal, 'Đỉnh cảnh giới');
});

test('healing and spirit power keep their worth from the first realm to the last (issue #206)', () => {
  const fresh = derivedStats(REALMS[0], 1, { equipment: { armor: { hp: 20 } } });
  assert.equal(healAmount(fresh.maxHp, healSkill('Kiếm').healPct), 25);
  assert.equal(healAmount(fresh.maxHp, artifactHealPct('Nghịch Mệnh Châu')), 31);
  assert.equal(healAmount(fresh.maxHp, artifactHealPct('Phá Hồn Tiên')), 45);
  assert.equal(mpRegen(fresh.maxMp), 2);
  for (const realm of REALMS) {
    const { maxHp, maxMp } = derivedStats(realm, 1, {});
    assert.ok(Math.abs(healAmount(maxHp, healSkill('Kiếm').healPct) / maxHp - 0.18) < 0.005, realm);
    const seconds = Math.ceil(maxMp / mpRegen(maxMp)) * 1.1;
    assert.ok(seconds >= 40 && seconds <= 48, `${realm}: ${seconds}s from empty to full`);
  }
});

test('tribulationText tells what the server asks for', () => {
  assert.equal(tribulationText('Ngưng Khí'), 'tầng 15, 60.000 tu vi');
  assert.equal(tribulationText('Trúc Cơ'), '95.000 tu vi');
  for (const realm of [REALMS.at(-2)!, REALMS.at(-1)!]) assert.equal(tribulationText(realm), '');
});

test('a new character sees only what is of use early, and what was already chosen stays (issue #431)', () => {
  const hidden = { yiJing: false, origins: false, bridge: false };
  assert.deepEqual(cultivationShown('Ngưng Khí', {}), hidden);
  assert.deepEqual(cultivationShown('Ngưng Khí', { yiJing: '', origins: [], bridge: 0 }), hidden);
  assert.deepEqual(cultivationShown('Trúc Cơ', {}), { ...hidden, yiJing: true });
  assert.deepEqual(cultivationShown('Kết Đan', {}), { ...hidden, yiJing: true, origins: true });
  assert.equal(cultivationShown('Không Kiếp', {}).bridge, false);
  assert.equal(cultivationShown('Thiên Tôn', {}).bridge, true);
  assert.equal(cultivationShown('Ngưng Khí', { origins: [], originsUsed: true }).origins, true, 'dropping the last one keeps the section');
  assert.deepEqual(cultivationShown('Ngưng Khí', { yiJing: 'Sinh Tử', origins: ['Kim'], bridge: 1 }), { yiJing: true, origins: true, bridge: true });
});

test('the tribulation and body training buttons say what is missing', () => {
  assert.equal(tribulationLack('Ngưng Khí', 1, 0), `Ngưng Khí cần đủ ${TOP_LAYER} tầng (hiện 1)`);
  assert.equal(tribulationLack('Trúc Cơ', 1, 400), 'Cần 95.000 tu vi (hiện 400)');
  assert.equal(tribulationLack('Trúc Cơ', 1, 95_000), '');
  assert.match(tribulationLack(REALMS.at(-2)!, 1, 0), /9 cầu/);
  assert.equal(bodyLack(0, 100, 2), '');
  assert.equal(bodyLack(1, 50, 0), 'Còn thiếu 150 Linh Thạch và 2 Thú Cốt');
  assert.equal(bodyLack(0, 100, 1), 'Còn thiếu 1 Thú Cốt');
  assert.match(bodyLack(9, 9999, 9), /tối đa/);
});
