// The HUD's cultivation ring follows the same numbers the server uses to raise a layer and to allow a tribulation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { healSkill, TOP_LAYER, artifactHealPct, bodyLack, cultivationShown, tribulationLack, healAmount, mpRegen, realmProgress, tribulationText } from '../dist-server/rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';

test('realmProgress fills one bead per layer, then aims at the tribulation', () => {
  assert.deepEqual(realmProgress('Khai Hồn', 1, 0), { beads: 0, goal: '0/500 tu vi' });
  assert.deepEqual(realmProgress('Khai Hồn', 2, 2250), { beads: 1.5, goal: '2.250/4.000 tu vi' });
  assert.equal(realmProgress('Khai Hồn', 4, 100).beads, 3, 'a failed tribulation can leave less than the layer needs');
  assert.deepEqual(realmProgress('Khai Hồn', 9, 60_000), { beads: TOP_LAYER, goal: 'Đủ tu vi độ kiếp' });
  assert.equal(realmProgress('Khai Hồn', 9, 300).goal, '300/60.000 tu vi');
  assert.deepEqual(realmProgress('Ngưng Hồn', 9, 111_000), { beads: 9, goal: 'Đủ tu vi độ kiếp' });
  assert.equal(realmProgress(REALMS.at(-1)!, 1, 0).goal, 'Vượt đủ 9 cầu');
  assert.equal(realmProgress(REALMS.at(-1)!, 9, 0).goal, 'Đỉnh cảnh giới');
});

test('healing and spirit power keep their worth from the first realm to the last (issue #206)', () => {
  const fresh = derivedStats(REALMS[0], 1, { equipment: { armor: { hp: 20 } } });
  assert.equal(healAmount(fresh.maxHp, healSkill('Kiếm').healPct), 27);
  assert.equal(healAmount(fresh.maxHp, artifactHealPct('Nghịch Mệnh Châu')), 33);
  assert.equal(healAmount(fresh.maxHp, artifactHealPct('Phá Hồn Tiên')), 49);
  assert.equal(mpRegen(fresh.maxMp), 2);
  for (const realm of REALMS) {
    const { maxHp, maxMp } = derivedStats(realm, 1, {});
    assert.ok(Math.abs(healAmount(maxHp, healSkill('Kiếm').healPct) / maxHp - 0.18) < 0.005, realm);
    const seconds = Math.ceil(maxMp / mpRegen(maxMp)) * 1.1;
    assert.ok(seconds >= 40 && seconds <= 48, `${realm}: ${seconds}s from empty to full`);
  }
});

test('tribulationText tells what the server asks for', () => {
  assert.equal(tribulationText('Khai Hồn'), 'tầng 9, 60.000 tu vi');
  assert.equal(tribulationText('Ngưng Hồn'), 'tầng 9, 111.000 tu vi');
  assert.equal(tribulationText(REALMS.at(-1)!), '');
});

test('a new character sees only what is of use early, and what was already chosen stays (issue #431)', () => {
  const hidden = { yiJing: false, origins: false, bridge: false };
  assert.deepEqual(cultivationShown('Khai Hồn', {}), hidden);
  assert.deepEqual(cultivationShown('Khai Hồn', { yiJing: '', origins: [], bridge: 0 }), hidden);
  assert.deepEqual(cultivationShown('Ngưng Hồn', {}), { ...hidden, yiJing: true, origins: true });
  assert.equal(cultivationShown('Thiên Tượng', {}).bridge, false);
  assert.equal(cultivationShown('Động Hư', {}).bridge, true);
  assert.equal(cultivationShown('Khai Hồn', { origins: [], originsUsed: true }).origins, true, 'dropping the last one keeps the section');
  assert.deepEqual(cultivationShown('Khai Hồn', { yiJing: 'Sinh Tử', origins: ['Kim'], bridge: 1 }), { yiJing: true, origins: true, bridge: true });
});

test('the tribulation and body training buttons say what is missing', () => {
  assert.equal(tribulationLack('Khai Hồn', 1, 0), `Khai Hồn cần đủ ${TOP_LAYER} tầng (hiện 1)`);
  assert.equal(tribulationLack('Ngưng Hồn', 9, 400), 'Cần 111.000 tu vi (hiện 400)');
  assert.equal(tribulationLack('Ngưng Hồn', 9, 111_000), '');
  assert.match(tribulationLack(REALMS.at(-1)!, 1, 0), /đỉnh/);
  assert.equal(bodyLack(0, 100, 2), '');
  assert.equal(bodyLack(1, 50, 0), 'Còn thiếu 150 Linh Thạch và 2 Thú Cốt');
  assert.equal(bodyLack(0, 100, 1), 'Còn thiếu 1 Thú Cốt');
  assert.match(bodyLack(9, 9999, 9), /tối đa/);
});
