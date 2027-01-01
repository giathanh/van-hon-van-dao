import assert from 'node:assert/strict';
import test from 'node:test';
import { Fight, rearFactor, type Role, type Tier } from '../dist-server/monster-kinds.js';
import { MonsterCamps } from '../dist-server/monster-camps.js';
import type { MonsterCamp } from '../dist-server/world.js';

const home = { map: 'open-field', x: 800, y: 600 };
function group(roles: Role[], tier: Tier = 'normal') {
  const species = (role: Role) => ({ name: role, level: 1, maxHp: 100, role, tier });
  const camp: MonsterCamp = { ...home, id: 'a', radius: 200, count: roles.length, species: [species(roles[0]), ...roles.slice(1).map(species)] };
  type Mob = { id: string; map: string; channel?: number; hp: number; maxHp: number; x: number; y: number; alive: boolean; hidden?: boolean; role: Role | ''; facing: number; fight: Fight };
  const mobs: Mob[] = [], shots: string[] = [];
  let n = 0;
  const camps = new MonsterCamps<Mob>([], () => [0, 0, 0.99, 0.5, 0.25, 0.99, 0, 0.25, 0.99][n++ % 9]);
  camps.open([camp], 1, 1);
  const populate = (time = 0) => camps.populate(time, [], [], [], spawn => {
    const m = { ...spawn, facing: 0, alive: true, fight: new Fight(), resetFight() { this.fight = new Fight(); } };
    mobs.push(m);
    return m;
  });
  populate();
  const step = (time: number, offset: number, channel = 1) => camps.move(time,
    [{ id: 'hunter', player: { ...home, x: home.x + offset, channel } }], 64, 500, () => {}, m => shots.push(m.id));
  return { mobs, shots, camps, step, populate, camp };
}

test('a struck swarm pursues together but a copy in another channel does not wake', () => {
  const { mobs, step, camps, camp, populate } = group(['swarm', 'swarm']);
  camps.open([camp], 2, 7);
  populate();
  assert.equal(mobs.length, 4);
  const initial = mobs.map(m => m.x);
  step(10, 250);
  assert.deepEqual(mobs.map(m => m.x), initial);
  camps.struck(mobs[0].id, 'hunter', 15);
  step(20, 250);
  assert.ok(mobs[0].x > initial[0] && mobs[1].x > initial[1]);
  assert.deepEqual(mobs.slice(2).map(m => m.x), initial.slice(2));
  assert.equal(camps.remove('a').length, 4);
  assert.ok(mobs.every(m => !camps.has(m.id)));
});

test('melee charges faster than armour, which turns slowly and exposes its back', () => {
  const melee = group(['melee']), armour = group(['armoured']);
  for (const w of [melee, armour]) w.step(1, -200);
  assert.ok(melee.mobs[0].x < armour.mobs[0].x);
  assert.equal(rearFactor(armour.mobs[0], { x: 600, y: 600 }), 1.5);
  for (let t = 2; t < 30; t++) melee.step(t, -200);
  const reached = melee.mobs[0].x;
  assert.ok(reached > 600 && reached <= 664);
  melee.step(30, -200);
  assert.equal(melee.mobs[0].x, reached);
});

test('ranged monsters back away, hold their distance to shoot and cannot shoot beyond 280', () => {
  const { mobs: [m], shots, step } = group(['ranged']);
  step(1, 290);
  assert.equal(shots.length, 0);
  const x = m.x;
  step(2, 200);
  assert.equal(m.x, x);
  assert.deepEqual(shots, [m.id]);
  for (let t = 3; t < 40; t++) step(t, m.x - home.x + 10);
  assert.ok(m.x < home.x && m.x >= home.x - 340);
});

test('only one supporter heals an injured neighbour, never to full health or across channels', () => {
  const { mobs, step, camps, camp, populate } = group(['support', 'support', 'melee']);
  camps.open([camp], 2, 1);
  populate();
  mobs[2].hp = mobs[5].hp = 1;
  step(10, 200);
  assert.equal(mobs[2].hp, 1 + Math.round(mobs[0].maxHp * 0.2));
  assert.equal(mobs[5].hp, 1);
  mobs[2].maxHp = 10;
  mobs[2].hp = 7;
  step(4020, 200);
  assert.equal(mobs[2].hp, 9);
  camps.close(home.map, 2);
  assert.ok(!camps.has(mobs[5].id) && camps.has(mobs[2].id));
});

test('lurkers wait 700 ms after detection, then hide again at home and after respawn', () => {
  const { camps, mobs: [m], step, populate } = group(['lurker']);
  step(1, 120, 2);
  step(2, 151);
  assert.equal(m.hidden, true);
  step(10, 120);
  assert.equal(m.hidden, false);
  assert.equal(m.fight.blowAt, 710);
  step(709, 120);
  assert.equal(m.x, home.x);
  step(710, 120);
  assert.ok(m.x > home.x);
  for (let t = 720; t < 730; t++) step(t, 800);
  assert.equal(m.hidden, true);
  m.alive = false;
  m.hidden = false;
  camps.killed(m.id, 1000);
  populate(21000);
  assert.equal(m.hidden, true);
});

test('tier timers override the normal twenty seconds and respawn clears fight timers', () => {
  for (const [tier, ms] of [['elite', 60000], ['chieftain', 300000], ['boss', 1800000]] as const) {
    const { camps, mobs: [m], populate } = group(['melee'], tier);
    m.alive = false;
    m.fight.blowAt = ms + 100;
    camps.killed(m.id, 1);
    populate(ms);
    assert.ok(!m.alive);
    populate(ms + 1);
    assert.deepEqual([m.alive, m.fight.blowAt], [true, 0]);
  }
});
