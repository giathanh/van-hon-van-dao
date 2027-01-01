// Painted grounds: every map has one, and nobody spawns, talks or fights on water, lava or thin air.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { walkArea } from '../dist-server/map-size.js';
import { canStand } from '../dist-server/terrain.js';
import { MAPS, MONSTER_CAMPS, MONSTERS, NPCS, PORTALS, type MonsterCamp } from '../dist-server/world.js';

const dir = new URL('../src/client/nen/', import.meta.url);
const grid = JSON.parse(fs.readFileSync(new URL('nen.json', dir), 'utf8'));
const outside = Object.keys(MAPS).filter((m) => !['village', 'nongtrai', 'cave'].includes(m)); // these are laid out elsewhere

test('each map outside the village has a painted ground of the full map size', () => {
  assert.deepEqual(Object.keys(grid).sort(), [...outside].sort());
  for (const map of outside) {
    const file = fs.readFileSync(new URL(`${map}.webp`, dir));
    assert.equal(file.toString('latin1', 12, 16), 'VP8 ', map); // lossy WebP: size sits at byte 26
    assert.deepEqual([file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff], [1600, 1100], map);
    assert.ok(file.length < 420_000, `${map} weighs ${file.length} bytes`);
    assert.equal(grid[map].length, 22); assert.ok(grid[map].every((row: string) => row.length === 32), map);
  }
});

test('spawns, gates, people and monsters stand on dry ground', () => {
  for (const map of outside) {
    const points: { x: number; y: number; name?: string; label?: string }[] = [{ name: 'spawn', x: 800, y: 620 }, ...[...PORTALS, ...NPCS, ...MONSTERS].filter((o) => o.map === map)];
    for (const p of points) assert.equal(grid[map][Math.floor((p.y + 42) / 50)]?.[Math.floor(p.x / 50)], '0', `${map}: ${p.name ?? p.label}`);
  }
});

// Terrain uses 10 px cells and the painted ground uses 50 px cells, both indexed by feet.
// Check every cell the disk intersects, including cells entirely inside it and diagonal slivers.
function checkCamp({ map, x, y, radius }: Pick<MonsterCamp, 'map' | 'x' | 'y' | 'radius'>) {
  assert.ok(Object.hasOwn(MAPS, map) && radius > 0, map);
  const { left, right, top, bottom } = walkArea(map);
  assert.ok(x - radius >= left && x + radius <= right && y - radius >= top && y + radius <= bottom, `${map} camp (${x}, ${y}) exceeds walk area`);
  const feet = y + 42;
  for (let row = Math.floor((feet - radius) / 10); row <= Math.floor((feet + radius) / 10); row++) {
    for (let col = Math.floor((x - radius) / 10); col <= Math.floor((x + radius) / 10); col++) {
      const px = Math.max(col * 10, Math.min(x, col * 10 + 10));
      const py = Math.max(row * 10, Math.min(feet, row * 10 + 10));
      const distance = Math.hypot(px - x, py - feet);
      // Right and bottom edges belong to the next cell.
      if (distance > radius || (distance === radius && (px === col * 10 + 10 || py === row * 10 + 10))) continue;
      const where = `${map} camp (${x}, ${y}) radius ${radius}, cell (${col}, ${row})`;
      if (grid[map]) assert.equal(grid[map][Math.floor(row / 5)]?.[Math.floor(col / 5)], '0', `${where} outside painted ground`);
      assert.ok(canStand(map, { x: Math.min(right, col * 10 + 5), y: Math.min(bottom, row * 10 + 5 - 42) }), `${where} blocked`);
    }
  }
}

test('every declared camp fits entirely on reachable, painted land', () => {
  for (const camp of MONSTER_CAMPS) checkCamp(camp);
});

test('a diagonal sliver over a cliff invalidates a camp even where collision permits walking', () => {
  for (const [map, x, y] of [
    ['thienvan', 225, 133], ['lathien', 175, 133], ['dongphugioi', 175, 383],
    ['tiencuong', 275, 133], ['dapthien', 675, 133],
  ] as const) {
    checkCamp({ map, x, y, radius: 35 });
    assert.throws(() => checkCamp({ map, x, y, radius: 37 }), /outside painted ground/);
  }
});
