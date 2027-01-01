import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// The client source leaves out file extensions.
registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith('./') && !specifier.endsWith('.ts') && context.parentURL?.includes('/src/client/') ? `${specifier}.ts` : specifier, context) });
const { SelfBody, bodyPlan } = await import('../src/client/pose-guard.ts');
const { STOP_MS } = await import('../src/client/hit-stop.ts');
const { beatOf, BLOW_MS, movementWay, strikeWay } = await import('../src/client/poses.ts');
const { RELEASE_MS } = await import('../src/client/fx.ts');

const idleInput = (over = {}) => ({ dead: false, moving: false, mounted: false, dirWay: 1 as const, ...over });

test('default figure keeps the pressed action and direction through confirmation, then returns to idle', () => {
  for (const way of [-1, 1] as const) for (const skill of ['normal', 'q', 'w', 'r', 'e', 'artifact']) {
    const body = new SelfBody(), input = idleInput({ dirWay: way });
    const pose = skill === 'e' || skill === 'artifact' ? 'cast' : 'attack';
    const duration = skill === 'normal' ? 420 : pose === 'cast' ? 380 : 360;
    body.pressSkill(skill, 'Trượng', way, 1000);
    assert.partialDeepStrictEqual(body.picture(1000, input), { kind: 'pose', pose, way });
    body.confirmSkill(skill, 'Trượng', way, way, 1050);
    assert.partialDeepStrictEqual(body.picture(1000 + duration - 1, input), { kind: 'pose', pose, way });
    assert.partialDeepStrictEqual(body.picture(1000 + duration, input), { kind: 'pose', pose: 'idle' });
  }
});

test('dying wins over rage, rage over a drawn cast frame', () => {
  assert.equal(bodyPlan({ dead: true, raging: true, casting: true }), 'death');
  assert.equal(bodyPlan({ dead: false, raging: true, casting: true }), 'shadow');
  assert.equal(bodyPlan({ dead: false, raging: false, casting: true }), 'cast');
  assert.equal(bodyPlan({ dead: false, raging: false, casting: false }), 'living');
});

test('rage, change outfit, rage ends -> shows the new outfit', () => {
  const body = new SelfBody();
  body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');
  assert.equal(body.startRage(1000), true);
  assert.equal(body.picture(1200, idleInput()).plan, 'shadow');

  // Changing outfit mid-rage keeps the shadow until rage ends, then paints in the new outfit.
  body.wear({ kind: 'daoanh', daoIdx: 1, donghuaKey: '' }, 'uyennhi');
  assert.equal(body.picture(2000, idleInput()).plan, 'shadow');
  assert.equal(body.picture(9999, idleInput()).plan, 'shadow');

  const afterRage = body.picture(10000, idleInput());
  assert.equal(afterRage.plan, 'living');
  assert.equal(body.outfitKey(), 'daoanh:1');

  // Subsequent cast/meditate uses the new outfit's art, never the old one.
  body.startMeditate(10100);
  const med = body.picture(10100, idleInput());
  assert.equal(med.kind, 'frame');
  if (med.kind === 'frame') assert.match(med.key, /^cast-uyennhi-meditate-/);
});

test('dying mid-cast shows death pose, reviving returns to living pose without resuming old cast', () => {
  const body = new SelfBody();
  body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');
  body.pressSkill('q', 'Kiếm', 1, 1000);
  const midCast = body.picture(1050, idleInput());
  assert.equal(midCast.plan, 'cast');
  assert.equal(midCast.kind, 'frame');

  body.die(0);
  assert.equal(body.dead, true);
  const dead = body.picture(50, idleInput({ dead: true }));
  assert.equal(dead.plan, 'death');
  assert.equal(dead.kind, 'pose');
  if (dead.kind === 'pose') {
    assert.equal(dead.pose, 'death');
    assert.equal(dead.elapsed, 50);
  }

  body.revive();
  assert.equal(body.dead, false);
  const revived = body.picture(1200, idleInput({ dead: false }));
  assert.equal(revived.plan, 'living');
  assert.equal(revived.kind, 'pose');
  if (revived.kind === 'pose') assert.equal(revived.pose, 'idle');
});

test('changing outfit mid-cast drops the old cast frame and allows an immediate new cast', () => {
  const body = new SelfBody();
  body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');
  body.pressSkill('q', 'Kiếm', 1, 1000);
  assert.equal(body.picture(1050, idleInput()).kind, 'frame');

  body.wear({ kind: 'daoanh', daoIdx: 1, donghuaKey: '' }, 'uyennhi');
  const afterSwitch = body.picture(1060, idleInput());
  assert.equal(afterSwitch.plan, 'living');
  assert.equal(afterSwitch.kind, 'pose');

  // Attacking right after switching outfits is not blocked by the cancelled cast.
  body.pressSkill('q', 'Kiếm', 1, 1100);
  const newCast = body.picture(1100, idleInput());
  assert.equal(newCast.kind, 'frame');
  if (newCast.kind === 'frame') assert.equal(newCast.key, 'cast-uyennhi-attack-0');

  body.wear({ kind: 'default', daoIdx: 0, donghuaKey: '' });
  const afterDefault = body.picture(1120, idleInput());
  assert.equal(afterDefault.plan, 'living');
  assert.equal(afterDefault.kind, 'pose');
});

test('interrupting a Đạo Ảnh chore with an attack is not blocked', () => {
  const body = new SelfBody();
  body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');
  body.doChore('fish', 2600, 1, 1000);
  body.pressSkill('q', 'Kiếm', 1, 1050);
  const pic = body.picture(1050, idleInput());
  assert.equal(pic.kind, 'frame');
  if (pic.kind === 'frame') assert.equal(pic.key, 'cast-lamnghich-attack-0');
});

test('blow leaves the hand at the end of windup for both Đạo Ảnh and normal body, even on slow server reply', () => {
  const draw = beatOf('Kiếm')[0]; // 150 ms
  for (const mode of ['default', 'daoanh'] as const) {
    const body = new SelfBody();
    if (mode === 'daoanh') body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');

    // Fast server reply before windup ends: wait = draw - elapsed
    body.pressSkill('normal', 'Kiếm', 1, 1000);
    const fastWait = body.confirmSkill('normal', 'Kiếm', 1, 1, 1060);
    assert.equal(fastWait, draw - 60, `${mode} fast reply`);

    // Slow server reply after windup ended but still inside BLOW_MS: leaves immediately (0 ms)
    const slowWait = body.confirmSkill('normal', 'Kiếm', 1, 1, 1200);
    assert.equal(slowWait, 0, `${mode} slow reply inside swing`);
    assert.equal(body.blowAt, 1200, `${mode} updates blowAt on late reply`);

    // Very slow server reply after BLOW_MS: starts a fresh swing at 1700, waits full draw
    const lateWait = body.confirmSkill('normal', 'Kiếm', 1, 1, 1700);
    assert.equal(lateWait, draw, `${mode} reply after swing ended`);

    // Skill (non-normal) uses RELEASE_MS
    body.pressSkill('q', 'Kiếm', 1, 3000);
    assert.equal(body.confirmSkill('q', 'Kiếm', 1, 1, 3040), RELEASE_MS - 40, `${mode} skill release`);

    // While raging, Đạo Ảnh cannot cast, so releaseIn falls back to full windup rather than stale lastCastAt
    body.startRage(4000);
    assert.equal(body.releaseIn('normal', 'Kiếm', 4500), draw, `${mode} releaseIn during rage`);
  }
});

test('syncMeditation waits for the 2s grace window, clears it when confirmed, and stands up when server clears it', () => {
  const body = new SelfBody();
  assert.equal(body.startMeditate(1000), true);
  assert.equal(body.syncMeditation(false, 2500), false, 'still within 2s grace window');
  assert.equal(body.syncMeditation(false, 3001), true, 'grace window expired without server confirm');

  assert.equal(body.syncMeditation(true, 1500), false, 'server confirmed meditation');
  assert.equal(body.syncMeditation(false, 1600), true, 'server stood us up after hit');
});

test('hit-stop extends Đạo Ảnh cast and holds its frame', () => {
  const body = new SelfBody();
  body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');
  body.pressSkill('normal', 'Kiếm', 1, 1000);
  const untilBefore = body.castUntil;
  assert.equal(untilBefore, 1000 + BLOW_MS + 30);

  body.holdHit(1160);
  assert.equal(body.castUntil, untilBefore + STOP_MS);
  const pic = body.picture(1200, idleInput()); // 1200 - 1000 - 65 = 135 < 150 (still frame 0)
  assert.equal(pic.kind, 'frame');
  if (pic.kind === 'frame') assert.equal(pic.key, 'cast-lamnghich-attack-0');
});

test('logout reset clears rage, meditation, cast and outfit', () => {
  const body = new SelfBody();
  body.wear({ kind: 'daoanh', daoIdx: 1, donghuaKey: '' }, 'uyennhi');
  body.startRage(1000);
  body.reset();
  assert.equal(body.outfitKey(), 'default');
  assert.equal(body.isRaging(1200), false);
  assert.equal(body.meditating, false);
  assert.equal(body.picture(1200, idleInput()).plan, 'living');
});

test('vertical steps and small position corrections keep the last horizontal facing for self-casts', () => {
  assert.equal(movementWay(0), 1);
  for (const way of [-1, 1] as const) {
    const diagonal = movementWay(way * 2, way === 1 ? -1 : 1);
    assert.equal(diagonal, way);
    for (const dx of [-0.5, 0, 0.5]) assert.equal(movementWay(dx, diagonal), way);
    const body = new SelfBody();
    body.pressSkill('e', 'Bút', diagonal, 1000);
    body.confirmSkill('e', 'Bút', strikeWay(100, 100), movementWay(0, diagonal), 1040);
    assert.partialDeepStrictEqual(body.picture(1050, idleInput()), { pose: 'cast', way });
  }
});

test('a confirmed hit faces the server target even when the predicted attack faced away', () => {
  assert.equal(strikeWay(100, 100), undefined);
  for (const way of [-1, 1] as const) {
    const body = new SelfBody(), previous = way === 1 ? -1 : 1;
    body.pressSkill('q', 'Kiếm', previous, 1000);
    const confirmed = strikeWay(100, 100 + way * 5);
    assert.equal(confirmed, way);
    body.confirmSkill('q', 'Kiếm', confirmed, previous, 1050);
    assert.partialDeepStrictEqual(body.picture(1050, idleInput()), { pose: 'attack', way, elapsed: 50 });
  }
});

test('E and artifacts count windup from the key press on both default and Đạo Ảnh bodies', () => {
  for (const drawn of [false, true]) for (const skill of ['e', 'artifact']) {
    for (const elapsed of [40, RELEASE_MS, RELEASE_MS + 30]) {
      const body = new SelfBody();
      if (drawn) body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');
      body.pressSkill(skill, 'Trượng', -1, 1000);
      assert.equal(body.confirmSkill(skill, 'Trượng', undefined, -1, 1000 + elapsed), Math.max(0, RELEASE_MS - elapsed));
      assert.equal(body.confirmSkill(skill, 'Trượng', undefined, -1, 1800), RELEASE_MS);
    }
  }
});
