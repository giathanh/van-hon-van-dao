import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// The client source leaves out file extensions.
registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith('./') && !specifier.endsWith('.ts') && context.parentURL?.includes('/src/client/') ? `${specifier}.ts` : specifier, context) });
const { SelfBody, bodyPlan, castFrameAllowed, needsRepaint } = await import('../src/client/pose-guard.ts');
const { STOP_MS } = await import('../src/client/hit-stop.ts');
const { beatOf, BLOW_MS } = await import('../src/client/poses.ts');
const { RELEASE_MS } = await import('../src/client/fx.ts');

const idleInput = (over = {}) => ({ dead: false, moving: false, mounted: false, dirWay: 1 as const, ...over });

test('dying wins over rage, rage over a drawn cast frame', () => {
  assert.equal(bodyPlan({ dead: true, raging: true, casting: true }), 'death');
  assert.equal(bodyPlan({ dead: false, raging: true, casting: true }), 'shadow');
  assert.equal(bodyPlan({ dead: false, raging: false, casting: true }), 'cast');
  assert.equal(bodyPlan({ dead: false, raging: false, casting: false }), 'living');
});

test('reviving during Hắc Long Nộ repaints the shadow on the first update', () => {
  const dying = bodyPlan({ dead: true, raging: true, casting: false });
  assert.equal(needsRepaint('shadow', dying), false);
  const revived = bodyPlan({ dead: false, raging: true, casting: false });
  assert.equal(needsRepaint(dying, revived), true);
  assert.equal(needsRepaint(revived, revived), false);
});

const frame = (over = {}) => ({ now: 100, castUntil: 500, rageUntil: 0, meditating: false, castId: 3, liveId: 3, castedAs: 'daoanh:0', wearing: 'daoanh:0', ...over });
test('a cast frame shows only while its own cast runs in its own outfit', () => {
  assert.equal(castFrameAllowed(frame()), true);
  assert.equal(castFrameAllowed(frame({ wearing: 'daoanh:1' })), false, 'cycled Đạo Ảnh');
  assert.equal(castFrameAllowed(frame({ wearing: 'default' })), false, 'changed outfit');
  assert.equal(castFrameAllowed(frame({ liveId: 4 })), false, 'cancelled or superseded');
  assert.equal(castFrameAllowed(frame({ now: 500 })), false, 'cast ended');
  assert.equal(castFrameAllowed(frame({ castUntil: 0 })), false, 'died mid-cast');
  assert.equal(castFrameAllowed(frame({ rageUntil: 200 })), false, 'rage running');
  assert.equal(castFrameAllowed(frame({ meditating: true })), false);
});

test('rage, change outfit, rage ends -> shows the new outfit', () => {
  const body = new SelfBody();
  body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');
  assert.equal(body.startRage(1000), true);
  assert.equal(body.picture(1200, idleInput()).plan, 'shadow');

  // Changing outfit mid-rage keeps the shadow until rage ends, then repaints in the new outfit.
  body.wear({ kind: 'daoanh', daoIdx: 1, donghuaKey: '' }, 'uyennhi');
  assert.equal(body.picture(2000, idleInput()).plan, 'shadow');
  assert.equal(body.picture(9999, idleInput()).plan, 'shadow');

  const afterRage = body.picture(10000, idleInput());
  assert.equal(afterRage.plan, 'living');
  assert.equal(afterRage.repaint, true);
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

  body.die(1100);
  const dead = body.picture(1150, idleInput({ dead: true }));
  assert.equal(dead.plan, 'death');
  assert.equal(dead.kind, 'pose');
  if (dead.kind === 'pose') {
    assert.equal(dead.pose, 'death');
    assert.equal(dead.elapsed, 50);
  }

  body.revive();
  const revived = body.picture(1200, idleInput({ dead: false }));
  assert.equal(revived.plan, 'living');
  assert.equal(revived.repaint, true);
  assert.equal(revived.kind, 'pose');
  if (revived.kind === 'pose') assert.equal(revived.pose, 'idle');
});

test('changing outfit mid-cast drops the old cast frame immediately', () => {
  const body = new SelfBody();
  body.wear({ kind: 'daoanh', daoIdx: 0, donghuaKey: '' }, 'lamnghich');
  body.pressSkill('q', 'Kiếm', 1, 1000);
  const first = body.picture(1050, idleInput());
  assert.equal(first.kind, 'frame');

  body.wear({ kind: 'daoanh', daoIdx: 1, donghuaKey: '' }, 'uyennhi');
  const afterSwitch = body.picture(1060, idleInput());
  assert.equal(afterSwitch.plan, 'living');
  assert.equal(afterSwitch.kind, 'pose');

  body.wear({ kind: 'default', daoIdx: 0, donghuaKey: '' });
  const afterDefault = body.picture(1070, idleInput());
  assert.equal(afterDefault.plan, 'living');
  assert.equal(afterDefault.kind, 'pose');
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
  }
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
