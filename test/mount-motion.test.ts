import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOUNTS } from '../dist-server/extras.js';
import { MOUNT_ART, MOUNT_MOTION, mountMotion } from '../src/client/looks.ts';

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
