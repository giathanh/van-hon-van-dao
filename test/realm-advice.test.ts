// Chapter 2 sends a new character among monsters far above them: the warnings have to say nothing there must be fought.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrivalWarning, gateAdvice, mapAdvice, placeAdvice } from '../src/client/realm-advice.ts';

test('Thiên Phong Sơn explains itself to somebody sent there by chapter 2', () => {
  for (const chapter of [1, 2]) assert.match(arrivalWarning('sect', 'Kết Đan', 'Ngưng Khí', chapter), /không cần đánh/);
  assert.match(gateAdvice('sect', 'Kết Đan'), /^Quái: Kết Đan .*không cần đánh/);
  assert.equal(mapAdvice('sect', 'Kết Đan'), 'quái Kết Đan');
});

test('every other warning stays as it was', () => {
  const plain = 'Vùng này quá sức: nên có Kết Đan, bạn đang ở Ngưng Khí';
  assert.equal(arrivalWarning('sect', 'Kết Đan', 'Ngưng Khí', 3), plain);
  assert.equal(arrivalWarning('sect', 'Kết Đan', 'Ngưng Khí'), plain);
  assert.equal(arrivalWarning('sea', 'Kết Đan', 'Ngưng Khí', 2), plain);
  assert.equal(gateAdvice('sea', 'Kết Đan'), 'Nên có: Kết Đan');
  assert.equal(mapAdvice('sea', 'Kết Đan'), 'Kết Đan');
});

test('a map named in a sentence calls the realm of Thiên Phong Sơn that of its monsters', () => {
  assert.equal(placeAdvice('sect', 'Kết Đan'), 'quái Kết Đan');
  assert.equal(placeAdvice('sea', 'Kết Đan'), 'nên có Kết Đan');
  assert.equal(placeAdvice('village', ''), '');
});

test('all ten recommended realms can hunt on their designated maps', async () => {
  const { CHAPTERS } = await import('../dist-server/story.js');
  const { MONSTERS, NPCS } = await import('../dist-server/world.js');
  const { REALMS, realmOfMap, isBelow } = await import('../dist-server/stats.js');
  assert.deepEqual(CHAPTERS.map(c => c.realm), ['Ngưng Khí', 'Ngưng Khí', 'Anh Biến', 'Âm Hư', 'Khuy Niết',
    'Tịnh Niết', 'Không Niết', 'Không Huyền', 'Đại Thiên Tôn', 'Đạp Thiên']);
  for (const ch of CHAPTERS) {
    const need = realmOfMap(ch.map, MONSTERS);
    assert.ok(need && REALMS.includes(ch.realm) && !isBelow(ch.realm, need), ch.name);
  }
  const second = CHAPTERS[1], visit = NPCS.find(n => n.id === second.giver)!.map;
  assert.equal(second.map, 'village');
  assert.match(arrivalWarning(visit, realmOfMap(visit, MONSTERS), second.realm, 2), /không cần đánh/);
});
