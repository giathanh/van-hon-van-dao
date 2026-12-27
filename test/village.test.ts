// The village is laid out by hand: moving a house must not bury a place where players stand, talk or fight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MAPS, NPCS, MONSTERS, PORTALS } from '../dist-server/world.js';
import { HOUSES, PLACES, type House } from '../dist-server/village-life.js';
import { VILLAGE_SPAWN } from '../dist-server/map-size.js';

const root = new URL('../', import.meta.url);
type Piece = [art: string, x: number, foot: number, scale: number, mirrored?: boolean];
const { scenery }: { scenery: Piece[] } = JSON.parse(fs.readFileSync(new URL('src/client/village.json', root), 'utf8'));
const art = (key: string) => new URL(`src/client/son-thon/village/${key}.png`, root);

test('every piece of scenery has its art', () => {
  assert.ok(fs.existsSync(new URL('src/client/son-thon/village/ground.jpg', root)));
  assert.ok(fs.existsSync(new URL('src/client/son-thon/village/ground-east.jpg', root)));
  for (const [key] of scenery) assert.ok(fs.existsSync(art(key)), key);
});

test('scenery never stands in front of a spawn point, portal, NPC or monster', () => {
  const here = (list: any) => list.filter((o: any) => o.map === 'village').map((o: any) => ({ name: o.name ?? o.label ?? o.id, x: o.x, y: o.y }));
  const arrivals = PORTALS.filter(p => p.to === 'village').map(p => ({ name: p.id, x: p.tx, y: p.ty }));
  const points = [{ name: 'spawn', ...VILLAGE_SPAWN }, ...arrivals, ...here(NPCS), ...here(MONSTERS), ...here(PORTALS)];
  assert.ok(points.length >= 10, `only ${points.length} points`);
  const size = Object.fromEntries(scenery.map(([key]) => { const png = fs.readFileSync(art(key)); return [key, { w: png.readUInt32BE(16), h: png.readUInt32BE(20) }]; }));
  for (const p of points) for (const [key, x, footY, scale] of scenery) {
    const { w, h } = size[key], feet = p.y + 42;
    const hidden = footY > feet && footY - h * scale < p.y && Math.abs(p.x - x) < w * scale / 2;
    const onBase = Math.abs(p.x - x) < w * scale * 0.35 && feet > footY - 25 && feet <= footY;
    assert.ok(!hidden && !onBase, `${key} at ${x},${footY} covers ${p.name}`);
  }
});

test('occupied houses face the main road, and each door is on the side the house faces', () => {
  const houses = scenery.filter(([key]) => Object.hasOwn(HOUSES, key));
  assert.deepEqual(houses.map(([key]) => key).sort(), Object.keys(HOUSES).sort());
  for (const [key, x, footY, , flip = false] of houses) {
    assert.equal(flip, x < VILLAGE_SPAWN.x, `${key} turns its back on the road`); // the art faces down-left
    const [doorX, doorY] = PLACES[HOUSES[key as House].door];
    assert.ok(flip ? doorX > x : doorX < x, `${key}: door on the wrong side`);
    assert.ok(doorY > footY, `${key}: door inside the house`);
  }
});

test('the two hunting grounds keep their populations outside the gates', () => {
  const mobs = MONSTERS.filter(m => m.map === 'village');
  assert.equal(new Set(MONSTERS.map(m => m.id)).size, MONSTERS.length);
  assert.equal(mobs.length, 14);
  assert.equal(mobs.filter(m => m.name === 'Linh Thỏ' && m.level === 1 && m.x < 960).length, 8);
  assert.equal(mobs.filter(m => m.name === 'Linh Hồ' && m.level === 2 && m.x > 3440).length, 6);
  for (const a of mobs) for (const b of mobs) if (a !== b) {
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 120, `${a.id} too close to ${b.id}`);
  }
});

test('the village uses no names from the source novel', () => {
  const text = MAPS.village.name + NPCS.filter((n) => n.map === 'village').map((n) => n.name + n.dialogue).join();
  assert.doesNotMatch(text, /Vương|Trương Hổ|Chu Như|Lâm Nghịch|Uyển Nhi/);
});
