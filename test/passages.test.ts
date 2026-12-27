// Where a player may leave a map: near a gate, or on the ground of a passage that has no gate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PORTALS } from '../dist-server/world.js';
import { GROUNDS, canTake, hasGate } from '../dist-server/passages.js';

const byId = (id: string) => PORTALS.find((p) => p.id === id)!;
const field = byId('p-village-farm'), feetAt = (x: number, y: number) => ({ x, y: y - 42 }); // positions are centres, the ground is where the feet are

test('every ground belongs to a portal, whose mark on the map lies inside it', () => {
  for (const id of Object.keys(GROUNDS)) { assert.ok(byId(id), id); assert.ok(canTake(byId(id), byId(id)), id); }
});

test('the farm is reached from the whole field, and only from the field', () => {
  assert.equal(hasGate(field), false);
  for (const [x, y] of [[1570, 2150], [1960, 2130], [1950, 2330], [1560, 2340], [1750, 2230], [1975, 2230]]) assert.ok(canTake(field, feetAt(x, y)), `on the field at ${x},${y}`);
  for (const [x, y] of [[1750, 2100], [1750, 2370], [1530, 2230], [1990, 2230], [350, 825]]) assert.ok(!canTake(field, feetAt(x, y)), `beside the field at ${x},${y}`);
});

test('coming back from the farm does not land on the field again', () => {
  const back = byId('p-farm-village');
  assert.ok(!canTake(field, { x: back.tx, y: back.ty }));
});

test('gates keep their reach', () => {
  for (const p of PORTALS.filter(hasGate)) {
    assert.ok(canTake(p, { x: p.x + 119, y: p.y }), p.id);
    assert.ok(!canTake(p, { x: p.x + 120, y: p.y }), p.id);
  }
});
