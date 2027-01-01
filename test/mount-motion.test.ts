import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOUNTS } from '../dist-server/extras.js';
import { MOUNT_ART, MOUNT_MOTION, mountMotion } from '../src/client/looks.ts';
import { figuresAt } from '../src/client/player-menu.ts';

test('each mount keeps its rider at the same distance, even when motion is reduced', () => {
  assert.deepEqual(Object.keys(MOUNT_ART).sort(), Object.keys(MOUNTS).sort());
  for (const [name, art] of Object.entries(MOUNT_ART)) {
    const profile = MOUNT_MOTION[art];
    assert.ok(profile.period > 0 && profile.seat > 0);
    const air = name !== 'Cửu Vĩ Hồ Cưỡi';
    for (const moving of [false, true]) {
      const still = mountMotion(art, 0, moving, true);
      for (let i = 0; i < 32; i++) {
        const phase = Math.PI * i / 16;
        const { lift, height } = mountMotion(art, phase, moving, false);
        assert.ok(Math.abs(lift - height - profile.seat) < 1e-8);
        assert.ok(air ? height > 0 : height >= 0 && height <= 4);
        assert.deepEqual(mountMotion(art, phase, moving, true), still);
      }
    }
  }
});

test('the saddle, rider and clickable name stay together facing either way', () => {
  for (const art of Object.values(MOUNT_ART)) {
    const { hover, seat, left } = MOUNT_MOTION[art];
    for (const calm of [true, false]) for (const phase of [Math.PI / 2, Math.PI * 1.5]) {
      const right = mountMotion(art, phase, true, calm, false);
      const mirrored = mountMotion(art, phase, true, calm, true);
      assert.equal(right.flipX, left);
      assert.equal(mirrored.flipX, !left);
      assert.equal(right.angle, -mirrored.angle);
      if (calm) {
        assert.equal(right.height, hover);
        assert.equal(right.angle, 0);
      } else assert.ok(Math.abs(right.angle) > 0);
      for (const { riderY, height, lift } of [right, mirrored]) {
        assert.equal(riderY, -seat - height);
        const rider = { id: art, x: 100, y: 200, lift };
        const label = { x: rider.x, y: rider.y + riderY - 42 };
        assert.deepEqual(figuresAt(label, [rider], 1), [art]);
        assert.deepEqual(figuresAt(label, [rider], 0.5, true), [art]);
        assert.deepEqual(figuresAt({ ...label, y: label.y - 11 }, [rider], 1), []);
      }
    }
  }
});
