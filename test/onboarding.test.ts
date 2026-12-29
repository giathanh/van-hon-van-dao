// Pure unit tests for onboarding rules, progression, skip, keyboard vs touch copy, and DOM wiring (issue #238).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  ONBOARDING_DONE,
  ONBOARDING_STEPS,
  isOnboardingDone,
  isOnboardingStep,
  nextOnboardingStep,
  normalizeOnboardingStep,
  onboardingProgress,
  onboardingStepAt,
} from '../src/server/onboarding-rules.ts';
import {
  CLIENT_ONBOARDING_STEPS,
  MOVE_THRESHOLD,
  OnboardingTracker,
  onboardingCopy,
  onboardingSelectors,
  type OnboardingPayload,
} from '../src/client/onboarding.ts';
import { KEY_ACTIONS } from '../src/client/keys.ts';

test('onboarding steps cover the six required actions in order', () => {
  assert.deepEqual(ONBOARDING_STEPS, ['move', 'talk', 'attack', 'pill', 'bag', 'realm']);
  assert.deepEqual(CLIENT_ONBOARDING_STEPS, ONBOARDING_STEPS);
  assert.equal(ONBOARDING_DONE, 6);
  for (const step of ONBOARDING_STEPS) assert.equal(isOnboardingStep(step), true, step);
  for (const bad of ['', 'skip', 'constructor', '__proto__', 0, null, undefined]) {
    assert.equal(isOnboardingStep(bad), false, String(bad));
  }
});

test('missing, legacy, or out-of-range stored steps default safely to done', () => {
  for (const legacy of [undefined, null, '', 'bad', -1, 1.5, NaN, {}]) {
    assert.equal(normalizeOnboardingStep(legacy), ONBOARDING_DONE, String(legacy));
    assert.equal(isOnboardingDone(normalizeOnboardingStep(legacy)), true);
  }
  for (let i = 0; i <= ONBOARDING_DONE; i++) {
    assert.equal(normalizeOnboardingStep(i), i);
    assert.equal(normalizeOnboardingStep(String(i)), i);
  }
  assert.equal(normalizeOnboardingStep(99), ONBOARDING_DONE);
  assert.equal(onboardingStepAt(0), 'move');
  assert.equal(onboardingStepAt(ONBOARDING_DONE), null);
});

test('nextOnboardingStep advances monotonically, skips from any step, and rejects malformed input', () => {
  let step = 0;
  for (const expected of ONBOARDING_STEPS) {
    assert.equal(onboardingProgress(step).current, expected);
    // Out-of-order future steps do not skip ahead
    const later = ONBOARDING_STEPS[Math.min(ONBOARDING_DONE - 1, step + 1)];
    if (later !== expected) assert.equal(nextOnboardingStep(step, { step: later }), step);
    const next = nextOnboardingStep(step, { step: expected });
    assert.equal(next, step + 1);
    step = next!;
    // Re-sending an already completed step is idempotent
    assert.equal(nextOnboardingStep(step, { step: expected }), step);
  }
  assert.equal(step, ONBOARDING_DONE);
  assert.equal(onboardingProgress(step).done, true);
  assert.equal(nextOnboardingStep(step, { step: 'move' }), ONBOARDING_DONE);

  // Skip finishes from any step and stays finished
  for (let i = 0; i <= ONBOARDING_DONE; i++) {
    assert.equal(nextOnboardingStep(i, { skip: true }), ONBOARDING_DONE);
  }

  // Malformed payloads are rejected with null
  for (const bad of [{}, { step: 'unknown' }, { step: '__proto__' }, { skip: false }, { skip: 'true' }]) {
    assert.equal(nextOnboardingStep(0, bad), null, JSON.stringify(bad));
  }
});

test('OnboardingTracker progresses through all steps, persists transitions, and survives reload', () => {
  const sent: OnboardingPayload[] = [];
  const tracker = new OnboardingTracker((payload) => sent.push(payload));

  // Before loading a character, onboarding stays hidden
  assert.equal(tracker.done, true);
  assert.equal(tracker.view({ touch: false }), null);

  // New character starts at move
  tracker.load(0);
  assert.equal(tracker.current, 'move');

  // Small jitter does not complete move; >= MOVE_THRESHOLD does
  assert.deepEqual(tracker.recordMove(100, 100, 'village'), { advanced: false, finished: false });
  assert.deepEqual(tracker.recordMove(100 + MOVE_THRESHOLD - 5, 100, 'village'), { advanced: false, finished: false });
  assert.deepEqual(tracker.recordMove(100 + MOVE_THRESHOLD, 100, 'village'), { advanced: true, finished: false });
  assert.equal(tracker.current, 'talk');

  // Stale server patch must not roll back optimistic progress
  tracker.sync(0);
  assert.equal(tracker.current, 'talk');

  // Simulate page reload from persisted step 1
  const reloaded = new OnboardingTracker((payload) => sent.push(payload));
  reloaded.load(1);
  assert.equal(reloaded.current, 'talk');

  assert.deepEqual(reloaded.complete('talk'), { advanced: true, finished: false });
  assert.deepEqual(reloaded.complete('attack'), { advanced: true, finished: false });
  assert.deepEqual(reloaded.complete('pill'), { advanced: true, finished: false });
  assert.deepEqual(reloaded.complete('bag'), { advanced: true, finished: false });
  assert.deepEqual(reloaded.complete('realm'), { advanced: true, finished: true });
  assert.equal(reloaded.done, true);
  assert.equal(reloaded.view({ touch: false }), null);
  assert.deepEqual(sent, [
    { step: 'move' },
    { step: 'talk' },
    { step: 'attack' },
    { step: 'pill' },
    { step: 'bag' },
    { step: 'realm' },
  ]);
});

test('OnboardingTracker skip works at any step and existing characters never see the tutorial', () => {
  const sent: OnboardingPayload[] = [];
  const tracker = new OnboardingTracker((payload) => sent.push(payload));

  // Existing character (stored 6) never sees onboarding
  tracker.load(ONBOARDING_DONE);
  assert.equal(tracker.done, true);
  assert.equal(tracker.skip(), false);
  assert.equal(sent.length, 0);

  // New character skips mid-way
  tracker.load(2);
  assert.equal(tracker.current, 'attack');
  assert.equal(tracker.skip(), true);
  assert.equal(tracker.done, true);
  assert.equal(tracker.skip(), false);
  assert.deepEqual(tracker.complete('attack'), { advanced: false, finished: false });
  assert.deepEqual(sent, [{ skip: true }]);

  // Logout reset hides onboarding cleanly
  tracker.load(0);
  tracker.reset();
  assert.equal(tracker.done, true);
});

test('drinking a pill before reaching the pill step prevents a soft-lock when 0 pills remain', () => {
  const sent: OnboardingPayload[] = [];
  const tracker = new OnboardingTracker((payload) => sent.push(payload));
  tracker.load(2); // attack
  assert.deepEqual(tracker.complete('pill'), { advanced: false, finished: false });
  assert.deepEqual(tracker.complete('attack'), { advanced: true, finished: false });
  assert.equal(tracker.current, 'pill');
  // Still has pills: let the player practice
  assert.deepEqual(tracker.checkEarlyPill(true), { advanced: false, finished: false });
  // Out of pills after drinking early: auto-advances to bag
  assert.deepEqual(tracker.checkEarlyPill(false), { advanced: true, finished: false });
  assert.equal(tracker.current, 'bag');
  assert.deepEqual(sent, [{ step: 'attack' }, { step: 'pill' }]);
});

test('keyboard and touch instructions are accurate for each input mode', () => {
  const variants = [
    {},
    { nearNpc: true, npcName: 'Trưởng Thôn' },
    { hasHealPill: true, fullVitals: true },
    { hasHealPill: false, fullVitals: false },
    { panelOpen: true },
  ];
  for (const step of ONBOARDING_STEPS) {
    for (const extra of variants) {
      const kb = onboardingCopy(step, { touch: false, ...extra });
      const touch = onboardingCopy(step, { touch: true, ...extra });
      assert.ok(kb.title.length > 0 && kb.body.length > 0, `kb ${step}`);
      assert.equal(kb.title, touch.title, step);
      assert.notEqual(kb.body, touch.body, `kb and touch wording should differ for ${step}`);
      // Touch wording must never mention keyboard keys or mouse controls
      assert.doesNotMatch(touch.body, /W A S D|Space|chuột|phím|bấm [A-Z0-9]|\([A-Z]\)/i, `touch ${step}: ${touch.body}`);
    }
  }
  // Keyboard copy aligns with real bound hotkeys in KEY_ACTIONS
  assert.equal(KEY_ACTIONS.F, 'interact');
  assert.equal(KEY_ACTIONS.SPACE, 'normal');
  assert.equal(KEY_ACTIONS.H, 'pill');
  assert.equal(KEY_ACTIONS.B, 'bag');
  assert.equal(KEY_ACTIONS.K, 'cultivate');
  assert.match(onboardingCopy('move', { touch: false }).body, /W A S D/);
  assert.match(onboardingCopy('talk', { touch: false }).body, /bấm F/);
  assert.match(onboardingCopy('attack', { touch: false }).body, /Space/);
  assert.match(onboardingCopy('pill', { touch: false, hasHealPill: true, fullVitals: false }).body, /Bấm H/);
  assert.match(onboardingCopy('bag', { touch: false }).body, /Bấm B/);
  assert.match(onboardingCopy('realm', { touch: false, panelOpen: false }).body, /Bấm K/);
});

test('highlight selectors target the intended HUD controls in both open and folded states', () => {
  assert.deepEqual(onboardingSelectors('move', { touch: false }), []);
  assert.deepEqual(onboardingSelectors('talk', { touch: false, nearNpc: false }), []);
  assert.deepEqual(onboardingSelectors('talk', { touch: false, nearNpc: true }), ['#goi']);
  assert.deepEqual(onboardingSelectors('attack', { touch: false }), ['#chieu [data-do="normal"]', '#chieu [data-do="q"]']);
  assert.deepEqual(onboardingSelectors('attack', { touch: false, skillsFolded: true }), ['#chieu .thu']);
  assert.deepEqual(onboardingSelectors('pill', { touch: false, hasHealPill: true, fullVitals: false }), ['#chieu [data-do="pill"]']);
  assert.deepEqual(onboardingSelectors('pill', { touch: false, hasHealPill: true, fullVitals: true }), ['#chieu [data-do="e"]', '#chieu [data-do="pill"]']);
  assert.deepEqual(onboardingSelectors('pill', { touch: false, hasHealPill: false }), ['#muc [data-do="bag"]']);
  assert.deepEqual(onboardingSelectors('bag', { touch: false }), ['#muc [data-do="bag"]']);
  assert.deepEqual(onboardingSelectors('bag', { touch: true, menuFolded: true }), ['#muc .thu']);
  assert.deepEqual(onboardingSelectors('realm', { touch: false, panelOpen: true }), ['#hoso-the [data-section="Tu luyện"]']);
  assert.deepEqual(onboardingSelectors('realm', { touch: false, panelOpen: false }), ['#muc [data-do="char"]', '#minh']);
});

test('schema, server creation, and client markup wire onboarding safely for new vs existing characters', () => {
  const schema = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  const auth = fs.readFileSync(new URL('../src/server/auth.ts', import.meta.url), 'utf8');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const panel = fs.readFileSync(new URL('../src/client/panel.ts', import.meta.url), 'utf8');

  assert.match(schema, /add column if not exists onboarding_step smallint not null default 6 check \(onboarding_step between 0 and 6\)/);
  assert.match(auth, /insert into characters\(user_id,name,gender,weapon,onboarding_step,state\) values\(\$1,\$2,\$3,\$4,0,\$5\)/);
  assert.match(auth, /'Hồi Xuân Đan': 1/);
  assert.match(html, /id="onboarding"/);
  assert.match(html, /id="hd-bo"[^>]*>Bỏ qua</);
  assert.match(panel, /b\.dataset\.section = name/);
  assert.match(panel, /cuutieu-panel-view/);
});
