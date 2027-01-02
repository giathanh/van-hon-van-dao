// The Node of the game image has no Vietnamese locale data, so the server formats numbers and times itself, exactly as Intl would.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { viNumber, viSeconds, viTime } from '../dist-server/vi-format.js';
import { muteText } from '../dist-server/chat.js';

test('numbers read as Intl writes them in Vietnamese', () => {
  assert.equal(viSeconds(4562), '4,6');
  assert.equal(viSeconds(3000), '3');
  for (const n of [0, 5, 999, 1000, 1234567, 1.5, 0.35, 1234.5678, -12345]) assert.equal(viNumber(n), n.toLocaleString('vi'));
  assert.equal(viNumber(1234567.5), '1.234.567,5');
});

test('times are in Vietnam and read as Intl writes them', () => {
  const at = Date.UTC(2026, 11, 31, 17, 5); // already the next day, month and year in Vietnam
  assert.equal(viTime(at), '00:05 01-01');
  for (const t of [at, Date.UTC(2026, 6, 9, 20), Date.UTC(2026, 0, 1, 3, 4)])
    assert.equal(viTime(t), new Date(t).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }));
  assert.equal(muteText(at), 'Bạn đang bị cấm chat đến 00:05 01-01');
});

test('the server never asks Intl for Vietnamese', () => {
  for (const f of fs.readdirSync('src/server').filter((f) => f.endsWith('.ts') && f !== 'vi-format.ts'))
    assert.doesNotMatch(fs.readFileSync(`src/server/${f}`, 'utf8'), /toLocale(Date|Time)?String\(|Intl\./, f);
});
