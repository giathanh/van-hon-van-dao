// The V4 weapon stays in the hand, and its light stays on the weapon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gripOf, HIT, kindOf, strokes, swing, type Hold, type Holds, type P } from '../src/client/v4-weapon.ts';

const KINDS = ['kiem', 'dao', 'thuong', 'truong', 'cung', 'quat', 'but'];
const hold: Hold = { grip: [170, 270], path: [[150, 310], [130, 360], [110, 420]] }, pole: Hold = { ...hold, upright: true };
const fists: P[] = Array.from({ length: 8 }, (_, i): P => [200 + i * 10, 300]);
const holds: Holds = { width: 480, holds: { ...Object.fromEntries(KINDS.map(kind => [kind, hold])), thuong: pole, truong: pole }, fists: { left: fists, right: fists, down: fists, up: fists } };

test('the weapon follows what the player wears; a fashion weapon and bare fists have none', () => {
  assert.deepEqual(['ao|y1,binhkhi:Kiếm|char-left-1', 'ao|binhkhi:Bút,tay:x|char-up-0', 'ao|binhkhi:Quyền|char-left-1', 'ao|vukhi:x|char-left-1', 'char-left-1'].map(kindOf), ['kiem', 'but', 'khong', 'khong', 'khong']);
});

test('a walking hand carries the weapon, mirrored to the right; a pole keeps its height', () => {
  assert.deepEqual(gripOf(holds, 'dao', 'walk', 0, 'left', 2).at, [220, 300]);
  assert.deepEqual(gripOf(holds, 'dao', 'walk', 0, 'right', 2).at, [260, 300]);
  assert.deepEqual([0, 3, 7].map(step => gripOf(holds, 'thuong', 'walk', 0, 'left', step).at[1]), [264, 264, 264]);
  assert.deepEqual(gripOf(holds, 'dao', 'idle', 0, 'left'), { at: [170, 270], turn: 0 });
});

test('a blow draws back, swings through after the hit leaves, and comes home', () => {
  for (const kind of KINDS) {
    const back = swing(kind, HIT).turn, hit = swing(kind, 150).turn, home = swing(kind, 360);
    assert.ok(kind === 'cung' ? back * hit > 0 : back * hit < 0, kind); // a bow is raised, not swung
    assert.ok(Math.abs(hit) > Math.abs(back), kind);
    assert.ok(Math.abs(home.turn) + home.push + Math.abs(home.lean) < 1e-9, kind);
  }
  assert.deepEqual(swing('khong', 100).turn, 0);
});

test('every weapon has its own light behind and in front, near the weapon while he stands, and none when he is dead', () => {
  const grip = gripOf(holds, 'dao', 'idle', 0, 'left'), seen = new Set<string>();
  for (const kind of KINDS) {
    for (const pose of ['idle', 'attack'] as const) for (let ms = 0; ms <= 360; ms += 30) for (const { left, right, alpha } of strokes(kind, holds.holds[kind], grip, pose, ms, ms / 100, [105, -8])) {
      assert.equal(left.length, right.length); assert.ok(alpha >= 0 && alpha <= 1);
      for (const p of [...left, ...right]) assert.ok(p.every(Number.isFinite), `${kind} ${pose} ${ms}`);
    }
    const calm = strokes(kind, holds.holds[kind], grip, 'idle', 0, 1.3);
    if (kind !== 'but' && kind !== 'quat') assert.ok(calm.some(s => s.back) && calm.some(s => !s.back), kind);
    for (const [x, y] of calm.flatMap(s => s.left)) assert.ok(Math.min(...hold.path.map(p => Math.hypot(p[0] - x, p[1] - y))) < 130, `${kind} at ${x}, ${y}`);
    seen.add(JSON.stringify(calm.map(s => s.left)));
    assert.deepEqual(strokes(kind, holds.holds[kind], grip, 'death', 0, 1), []);
  }
  assert.equal(seen.size, KINDS.length);
});
