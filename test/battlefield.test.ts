import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldTime, splitSides } from '../dist-server/battlefield.js';

test('Huyết Sa registration closes at 21:00 Vietnam time and the match lasts 15 minutes', () => {
  const start = Date.parse('2027-01-01T21:00:00+07:00');
  for (const dt of [-600001, -600000, -1, 0, 900000]) {
    assert.deepEqual(fieldTime(start + dt), { start, signing: dt >= -600000 && dt < 0, end: start + 900000 });
  }
});

test('Huyết Sa keeps parties together, balances sides and caps admission', () => {
  const pairs = Array.from({ length: 10 }, (_, i) => ({ id: String(i), party: String(i >> 1) }));
  assert.equal(splitSides(pairs), undefined, 'five pairs cannot form two teams of five');
  for (let n = 10; n <= 23; n++) {
    const solo = Array.from({ length: n }, (_, i) => ({ id: String(i), party: '' }));
    const teams = splitSides(solo);
    assert.ok(teams);
    assert.ok(Math.abs(teams[0].length - teams[1].length) <= 1);
    assert.deepEqual(new Set(teams.flat()), new Set(solo.slice(0, 20).map(p => p.id)));
  }
  const entries = Array.from({ length: 23 }, (_, i) => ({ id: String(i), party: i < 4 ? 'a' : i < 7 ? 'b' : '' }));
  assert.equal(splitSides(entries.slice(0, 9)), undefined);
  for (let n = 10; n <= entries.length; n++) {
    const teams = splitSides(entries.slice(0, n));
    assert.ok(teams);
    assert.equal(new Set(teams.flat()).size, Math.min(20, n));
    assert.ok(Math.abs(teams[0].length - teams[1].length) <= 1);
    for (const team of teams) {
      assert.ok(team.length >= 5 && team.length <= 10);
      for (const party of ['a', 'b']) {
        const group = entries.filter(p => p.party === party);
        assert.ok(group.every(p => team.includes(p.id) === team.includes(group[0].id)));
      }
    }
  }
});
