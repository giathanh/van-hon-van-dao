// Chapter 2 sends a new character among monsters far above them: the warnings have to say nothing there must be fought.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrivalWarning, gateAdvice, mapAdvice } from '../src/client/realm-advice.ts';
import { decideInteract } from '../src/client/interact.ts';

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

test('the prompt at the gate names the monsters of Thiên Phong Sơn, not a realm to have', () => {
  const at = (to: string) => decideInteract({ nearNpc: null, portal: { portal: { label: 'X', to }, dist: 1, gated: true }, portalRealm: 'Kết Đan' }).prompt;
  assert.equal(at('sect'), 'Qua cổng tới X, quái Kết Đan');
  assert.equal(at('sea'), 'Qua cổng tới X, nên có Kết Đan');
});
