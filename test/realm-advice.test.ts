// Chapter 2 sends a new character among monsters far above them: the warnings have to say nothing there must be fought.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrivalWarning, gateAdvice, mapAdvice, placeAdvice } from '../src/client/realm-advice.ts';

test('Thiên Phong Sơn explains itself to somebody sent there by chapter 2', () => {
  for (const chapter of [1, 2]) assert.match(arrivalWarning('sect', 'Ngưng Hồn', 'Khai Hồn', chapter), /không cần đánh/);
  assert.match(gateAdvice('sect', 'Ngưng Hồn'), /^Quái: Ngưng Hồn .*không cần đánh/);
  assert.equal(mapAdvice('sect', 'Ngưng Hồn'), 'quái Ngưng Hồn');
});

test('every other warning stays as it was', () => {
  const plain = 'Vùng này quá sức: nên có Ngưng Hồn, bạn đang ở Khai Hồn';
  assert.equal(arrivalWarning('sect', 'Ngưng Hồn', 'Khai Hồn', 3), plain);
  assert.equal(arrivalWarning('sect', 'Ngưng Hồn', 'Khai Hồn'), plain);
  assert.equal(arrivalWarning('sea', 'Ngưng Hồn', 'Khai Hồn', 2), plain);
  assert.equal(gateAdvice('sea', 'Ngưng Hồn'), 'Nên có: Ngưng Hồn');
  assert.equal(mapAdvice('sea', 'Ngưng Hồn'), 'Ngưng Hồn');
});

test('a map named in a sentence calls the realm of Thiên Phong Sơn that of its monsters', () => {
  assert.equal(placeAdvice('sect', 'Ngưng Hồn'), 'quái Ngưng Hồn');
  assert.equal(placeAdvice('sea', 'Ngưng Hồn'), 'nên có Ngưng Hồn');
  assert.equal(placeAdvice('village', ''), '');
});

test('all ten recommended realms can hunt on their designated maps', async () => {
  const { CHAPTERS } = await import('../dist-server/story.js');
  const { MONSTERS, NPCS } = await import('../dist-server/world.js');
  const { REALMS, realmOfMap, isBelow } = await import('../dist-server/stats.js');
  assert.deepEqual(CHAPTERS.map(c => c.realm), ['Khai Hồn', 'Khai Hồn', 'Thông Mạch', 'Hóa Linh', 'Hóa Linh',
    'Quy Nguyên', 'Quy Nguyên', 'Thiên Tượng', 'Chí Tôn', 'Chí Tôn']);
  for (const ch of CHAPTERS) {
    const need = realmOfMap(ch.map, MONSTERS);
    assert.ok(need && REALMS.includes(ch.realm) && !isBelow(ch.realm, need), ch.name);
  }
  const second = CHAPTERS[1], visit = NPCS.find(n => n.id === second.giver)!.map;
  assert.equal(second.map, 'village');
  assert.match(arrivalWarning(visit, realmOfMap(visit, MONSTERS), second.realm, 2), /không cần đánh/);
});
