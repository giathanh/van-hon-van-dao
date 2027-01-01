import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { V4Preview } from '../src/client/v4-preview.ts';

const art = 'npc3-sect-10', base = 'map/' + art, still = 'v4/' + base;
async function actor(t: TestContext, keys: string[], broken?: string) {
  t.mock.method(globalThis, 'fetch', async () => Response.json(keys.map(key => base + key + '.webp')));
  class Picture {
    width = 64; height = 64; src = '';
    async decode() {
      if (broken !== undefined && this.src.endsWith(base + broken + '.webp')) throw Error('bad WebP');
    }
  }
  Object.assign(globalThis, { Image: Picture });
  t.after(() => { Reflect.deleteProperty(globalThis, 'Image'); });
  const scene = { textures: { exists: () => true } };
  const data = new Map<string, unknown>([['art', art]]);
  const img = {
    type: 'Image', width: 64, height: 64, texture: { key: '' }, data, flipped: false,
    setTexture(key: string) { this.texture.key = key; },
    setData(key: string, value: unknown) { data.set(key, value); },
    setFlipX(left: boolean) { this.flipped = left; },
  };
  const preview = new V4Preview();
  await preview.whenListed();
  const sweep = () => preview.sweep(scene as never, [img as never]);
  sweep();
  await setImmediate();
  sweep();
  return { img, play(pose: 'idle' | 'walk', ms?: number, way: 1 | -1 = 1) {
    preview.npc(scene as never, img as never, art, pose, ms, way);
    sweep();
    return img.texture.key;
  } };
}

test('NPCs use distinct idle and walk timings, turn and return to the still for reduced motion', async t => {
  const { img, play } = await actor(t, ['', '-idle-0', '-idle-1', '-walk-0', '-walk-1', '-walk-2']);
  assert.equal(play('idle', 0), still);
  await setImmediate();
  assert.equal(play('idle', 259), still + '-idle-0');
  assert.equal(play('idle', 260), still + '-idle-1');
  assert.equal(play('walk', 0), still);
  await setImmediate();
  assert.equal(play('walk', 260, -1), still + '-walk-2');
  assert.equal(img.flipped, true);
  assert.equal(play('walk', 390), still + '-walk-0');
  assert.equal(img.flipped, false);
  assert.equal(play('walk'), still);
  assert.equal(play('idle', 520), still + '-idle-0');
  assert.equal(play('idle'), still);
});

test('incomplete and undecodable NPC clips keep their still', async t => {
  const { play } = await actor(t, ['', '-idle-0', '-idle-2', '-walk-0', '-walk-1'], '-walk-1');
  play('idle', 0); play('walk', 0);
  await setImmediate();
  assert.equal(play('idle', 260), still);
  assert.equal(play('walk', 130), still);
});

for (const missing of [true, false]) {
  test('NPC placeholder stays readable after a ' + (missing ? 'missing' : 'broken') + ' still', async t => {
    const { img, play } = await actor(t, missing ? [] : [''], '');
    assert.match(play('walk', 130, -1), /^pending\//);
    assert.equal(img.flipped, false);
    assert.ok(!img.data.get('loading'));
  });
}
