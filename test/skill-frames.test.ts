// The drawn frames of the skills: every one is packed, keeps time with the blow, and stands on the ground.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { COOLDOWN_MS, SKILLS } from '../dist-server/rules.js';
import { FOOT, depthAt, spellAtlas, spellFrames } from '../src/client/fx.ts';
import { planFor } from '../src/client/skill-tiers.ts';

// The client source leaves out file extensions.
registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith('./') && context.parentURL?.includes('/src/client/') ? `${specifier}.ts` : specifier, context) });
const { CONTACT, frameMs, gatherMs, spellSpot } = await import('../src/client/skill-frames.ts');
const { playSpell } = await import('../src/client/spell-art.ts');

const folder = new URL('../src/client/atlas/', import.meta.url);
type Frame = [page: number, x: number, y: number, w: number, h: number, offsetX: number, offsetY: number, canvasW: number, canvasH: number];
const index: Record<string, { pages: string[]; frames: Record<string, Frame> }> = JSON.parse(fs.readFileSync(new URL('atlas.json', folder), 'utf8'));
const size = (skill: string) => (skill === 'normal' ? 128 : skill === 'r' ? 256 : 192);

test('each weapon has one page, no larger than 2048 x 1024, with the eight frames of its five skills', () => {
  for (const [weapon, skills] of Object.entries(SKILLS)) {
    const { pages, frames } = index[spellAtlas(weapon)];
    assert.equal(pages.length, 1, weapon);
    const file = fs.readFileSync(new URL(pages[0], folder)); // VP8X header, as every lossy page with alpha has
    assert.equal(file.toString('latin1', 12, 16), 'VP8X');
    assert.ok((file.readUIntLE(24, 3) + 1) * (file.readUIntLE(27, 3) + 1) <= 2048 * 1024, weapon);
    for (const [skill, name] of Object.entries(skills)) for (const key of spellFrames(name)) assert.deepEqual(frames[key].slice(7), [size(skill), size(skill)], key);
  }
});

test('a plain blow is over in 0.4 s, before the next one', () => {
  const longest = gatherMs('normal', 250) + 4 * frameMs('normal');
  assert.ok(longest <= 400 && longest < COOLDOWN_MS.normal);
});

test('Huyết Nguyệt Đương Không touches the ground under the target at every size', () => {
  const name = 'Huyết Nguyệt Đương Không', v = { x: 300, y: 500, tx: 420, ty: 480 }, ground = 517;
  for (const realm of ['Khai Hồn', 'Ngưng Hồn', 'Luyện Phách']) {
    const { y, originY, scale } = spellSpot(name, 'r', v, planFor('r', realm).scale, ground);
    assert.ok(Math.abs(y + (214 / 256 - originY) * 256 * scale - ground) < 0.01, realm);
  }
});

test('Sơn Băng falls towards the target, on the ground of its caster and clear of the body', () => {
  const frames = spellFrames('Sơn Băng').map((key) => index[spellAtlas('Quyền')].frames[key]);
  for (const tx of [500, 700, 599, 601]) for (const scale of [0.8, 1.16]) {
    const spot = spellSpot('Sơn Băng', 'w', { x: 600, y: 400, tx, ty: 400 }, scale, 430), way = tx < 600 ? -1 : 1;
    assert.equal(spot.flip, way < 0);
    assert.ok(Math.abs(spot.y + (153 / 192 - spot.originY) * 192 * scale - (400 + FOOT)) < 0.01);
    for (const [, , , , , offsetX] of frames) assert.ok(way * (spot.x - 600) + (offsetX - 96) * scale >= 28, 'rock in front of the body');
    assert.ok(spot.depth < depthAt(400));
  }
});

test('art that reaches its caster goes behind both figures', () => {
  assert.equal(spellSpot('Bán Nguyệt', 'normal', { x: 0, y: 100, tx: 180, ty: 100 }, 0.8, 142).depth, 15);
  for (const skill of ['normal', 'q', 'w', 'r']) assert.ok(spellSpot('Bán Nguyệt', skill, { x: 0, y: 100, tx: 40, ty: 120 }, 0.8, 142, true).depth < depthAt(100), skill);
});

/** A scene whose tweens move when told to. */
function stage() {
  const log: { key: string; alpha: number; scale: number }[] = [], tweens: any[] = [], lights: any[] = [];
  const img: any = { active: true, alpha: 1, scale: 1, displayWidth: 100, getCenter: () => ({ x: 0, y: 0 }), destroy() { this.active = false; } };
  for (const name of ['setOrigin', 'setFlipX', 'setVisible', 'setDepth']) img[name] = (value: any) => { if (name === 'setDepth') img.depth = value; return img; };
  img.setScale = (value: number) => { img.scale = value; return img; };
  img.setTexture = (key: string) => { log.push({ key, alpha: img.alpha, scale: img.scale }); return img; };
  const scene: any = {
    add: { image: () => img, star: () => { const o: any = { setDepth: () => o, setAlpha: () => o, destroy() { o.gone = true; } }; lights.push(o); return o; } },
    tweens: { add: () => ({}), addCounter: (config: any) => { const t = { progress: 0, stopped: false, stop() { this.stopped = true; }, config }; tweens.push(t); return t; } },
    time: { delayedCall: (_ms: number, then: () => void) => tweens.push({ config: { onComplete: then } }) },
  };
  const play = (t: any) => { for (let i = 0; i <= 40 && !t.stopped; i++) { t.progress = i / 40; t.config.onUpdate(); } if (!t.stopped) t.config.onComplete?.(); };
  return { scene, img, log, tweens, lights, play };
}
const spot = { x: 0, y: 0, originY: 0.8, scale: 1.2, flip: false, depth: 5 };

test('the eight frames follow each other at full strength and one size, contact on the strike', () => {
  const s = stage(), keys = spellFrames('Phong Hồi');
  const spell = playSpell(s.scene, keys, (k) => k, 'q', spot, 200, { calm: false, sparks: 6, colour: 0 }, () => false);
  s.play(s.tweens[0]);
  assert.equal(s.log.at(-1)!.key, keys[CONTACT - 1], 'waits for the blow');
  spell.strike(); assert.equal(s.log.at(-1)!.key, keys[CONTACT]);
  s.play(s.tweens[1]);
  assert.deepEqual([...new Set(s.log.map((l) => l.key))], keys);
  assert.deepEqual(s.log.map((l) => l.key), s.log.map((l) => l.key).toSorted());
  assert.ok(s.log.every((l) => l.alpha === 1 && l.scale === 1.2));
  assert.ok(!s.img.active); assert.equal(s.lights.length, 6);
});

test('less motion keeps the frame of contact only; leaving the map ends the art', () => {
  const calm = stage(), keys = spellFrames('Phong Hồi');
  playSpell(calm.scene, keys, (k) => k, 'q', spot, 200, { calm: true, sparks: 0, colour: 0 }, () => false).strike();
  assert.deepEqual(calm.log.map((l) => l.key), [keys[CONTACT]]);
  const s = stage(); let loaded = true;
  const spell = playSpell(s.scene, keys, (k) => (loaded ? k : undefined), 'q', spot, 200, { calm: false, sparks: 6, colour: 0 }, () => false);
  loaded = false; spell.strike();
  assert.ok(!s.img.active); assert.equal(s.lights.length, 0);
});
