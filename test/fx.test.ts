import test from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_FX, HIT_FX, flightAngle, flightArt, flightMs, fromGround, handAt, hitFx, RELEASE_MS, standFrame } from '../src/client/fx.ts';
import { CLIPS } from '../src/client/poses.ts';
import { SKILLS } from '../dist-server/rules.js';

test('every weapon has fixed hit art for each attacking skill', () => {
  assert.deepEqual(Object.keys(HIT_FX).sort(), Object.keys(SKILLS).sort());
  for (const weapon of Object.keys(SKILLS)) {
    const keys = ['normal', 'q', 'w', 'r'].map((skill) => hitFx(weapon, skill));
    assert.equal(new Set(keys).size, 4, `${weapon} reuses hit art`);
  }
  assert.equal(hitFx('constructor', 'toString'), HIT_FX['Kiếm'].normal);
});

test('skills land with the art their name promises, and boss ultimates keep the meteor', async () => {
  const art = { 'Kiếm normal': 'fx3-ice-14', 'Đao r': 'fxdark-7', 'Trượng w': 'fx4-nature-2', 'Quyền q': 'fx-earthspike', 'Quyền w': 'fx3-fire-7',
    'Quạt w': 'fx4-nature-6', 'Quạt r': 'fxwater-14', 'Thương normal': 'fxfire-13', 'Bút r': 'fx3-dark-15' };
  for (const [move, key] of Object.entries(art)) assert.equal(hitFx(...move.split(' ') as Parameters<typeof hitFx>), key, move);
  assert.equal(BOSS_FX, 'fx-meteor');
  const fs = await import('node:fs');
  const main = fs.readFileSync(new URL('../src/client/main.ts', import.meta.url), 'utf8');
  assert.match(main, /v\.radius \? BOSS_FX : hitFx\(/); // the server sends the ultimate as skill r of the Đao, with a radius
  assert.match(main, /for \(const key of \[[^\n]*BOSS_FX[^\n]*ensureTexture/);
});

test('a flying sword leads with its tip', () => {
  const tip = (dx: number, dy: number) => { // direction of the drawn tip (-150 degrees) after rotating the sprite
    const a = (flightAngle('fx-sword', dx, dy) - 150) * Math.PI / 180;
    return [Math.round(Math.cos(a) * 100), Math.round(Math.sin(a) * 100)];
  };
  assert.deepEqual(tip(200, 0), [100, 0]);
  assert.deepEqual(tip(0, 300), [0, 100]);
});

test('each weapon family throws its own art, and only the sword throws a sword', () => {
  assert.deepEqual(Object.fromEntries(Object.keys(SKILLS).map((weapon) => [weapon, flightArt(weapon)])), {
    'Kiếm': 'fx-sword', 'Đao': 'fx-fireball', 'Trượng': 'fx-ice', 'Quyền': 'fx-fireball',
    'Cung': 'fx-arrow', 'Quạt': 'fx-ice', 'Thương': 'fx-spear', 'Bút': 'fx-ink',
  });
  assert.equal(flightArt('constructor'), 'fx-sword');
});

test('arrow, spear and ink are drawn tip to the right, so the flight angle is the direction itself', () => {
  for (const key of ['fx-arrow', 'fx-spear', 'fx-ink'])
    assert.deepEqual([[200, 0], [-200, 0], [0, -200], [0, 200]].map(([dx, dy]) => flightAngle(key, dx, dy)), [0, 180, -90, 90]);
});

test('projectiles land within 160 ms', () => {
  assert.equal(flightMs(0, 0), 80);
  assert.equal(flightMs(260, 0), 160);
});

test('monsters, props and players share one Y depth scale on every map', async () => {
  const { depthAt, monsterDepth, FOOT } = await import('../src/client/fx.ts');
  assert.ok(monsterDepth(700) > monsterDepth(300), 'south is in front');
  assert.equal(monsterDepth(500), depthAt(500));
  // a monster standing south of a prop's foot is drawn in front of it, north of it behind
  assert.ok(monsterDepth(620) > depthAt(600 - FOOT) && monsterDepth(400) < depthAt(600 - FOOT));
  assert.ok(monsterDepth(1100) < 8, 'never above the light layer');
  assert.ok(monsterDepth(2500) < 6.2, 'the southern bank stays under the clouds and flight effects');
});

test('farm bubbles sit above the light (8) and weather (8.2) layers but under names (8.4)', async () => {
  const { BUBBLE_DEPTH } = await import('../src/client/fx.ts');
  assert.ok(BUBBLE_DEPTH > 8.2 && BUBBLE_DEPTH < 8.4);
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(new URL('../src/client/farm.ts', import.meta.url), 'utf8'), /setDepth\(BUBBLE_DEPTH\)/);
});

test('tooltips stay under the open System panel and popovers close when the connection is lost', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../src/client/hud.css', import.meta.url), 'utf8');
  const z = (sel: string) => Number(css.match(new RegExp(`${sel}\\{[^}]*?z-index:(\\d+)`))![1]);
  assert.ok(z('\\.giai') < z('#system'));
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const handler = html.match(/'cuutieu-lost',e=>\{(.+?)\}\);/s)![1];
  assert.ok(handler.indexOf('hidePopover') >= 0 && handler.indexOf('hidePopover') < handler.indexOf("'lost').hidden=false"));
});

test('players and spirit forms stand with their feet together, everyone else in the still image', () => {
  assert.equal(standFrame('anim-chudat2-left-0'), 'anim-chudat2-left-1');
  assert.equal(standFrame('charf-up-0'), 'charf-up-1');
  assert.equal(standFrame('ao|y:y-hong,binhkhi:Kiếm|char-down-0'), 'ao|y:y-hong,binhkhi:Kiếm|char-down-1');
  for (const look of ['char-female2-0', 'donghua3-hero-0', 'lop/char-down-0']) assert.equal(standFrame(look), look);
});

test('a blow leaves the hand after the body has drawn back, beside the face and never past the target', () => {
  assert.equal(RELEASE_MS, CLIPS.attack.ms);
  assert.deepEqual(handAt(100, 100, 300, 100), { x: 134, y: 96 });
  assert.equal(Math.round(handAt(100, 100, -100, 100).x), 66);
  assert.equal(handAt(100, 100, 120, 100).x, 110, 'halfway to a target that is closer than the arm is long');
  assert.deepEqual(handAt(100, 100, 100, 100), { x: 100, y: 96 });
});

test('art that grows out of the ground is hit art of some skill, and flying art is not in the list', () => {
  const used = Object.values(HIT_FX).flatMap(set => Object.values(set));
  assert.deepEqual(used.filter(fromGround).sort(), ['fx-earthspike', 'fx3-fire-7', 'fxfire-1', 'fxfire-15', 'fxfire-7', 'fxwater-1', 'fxwater-14']);
  assert.ok(!fromGround('fx-phoenix') && !fromGround(BOSS_FX));
});

test('Đạo Ảnh cast frames are drawn facing right, so a target on the left mirrors them', async () => {
  const { registerHooks } = await import('node:module');
  registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith('./') && !specifier.endsWith('.ts') && context.parentURL?.includes('/src/client/') ? `${specifier}.ts` : specifier, context) });
  const { SelfBody } = await import('../src/client/pose-guard.ts');
  const body = new SelfBody();
  body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');
  body.pressSkill('q', 'Kiếm', 1, 1000);
  body.confirmSkill('q', 'Kiếm', -1, 1, 1040);
  const left = body.picture(1040, { dead: false, moving: false, mounted: false, dirWay: 1 });
  assert.equal(left.kind, 'frame');
  if (left.kind === 'frame') assert.equal(left.flipX, true);

  body.confirmSkill('q', 'Kiếm', 1, 1, 1500);
  const right = body.picture(1500, { dead: false, moving: false, mounted: false, dirWay: 1 });
  assert.equal(right.kind, 'frame');
  if (right.kind === 'frame') assert.equal(right.flipX, false);

  body.doChore('fish', 2600, -1, 2500);
  const chore = body.picture(2500, { dead: false, moving: false, mounted: false, dirWay: -1 });
  assert.equal(chore.kind, 'frame');
  if (chore.kind === 'frame') assert.equal(chore.flipX, false);
});
