// Pure unit tests for onboarding rules, serialized persistence, retries, reordering, reload, skip, and UI wiring (issue #238).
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
  EARLY_PILL_KEY_PREFIX,
  MOVE_THRESHOLD,
  OnboardingTracker,
  onboardingCopy,
  onboardingSelectors,
  type OnboardingPayload,
  type OnboardingStore,
} from '../src/client/onboarding.ts';
import { KEY_ACTIONS } from '../src/client/keys.ts';

function memoryStore(initial: Record<string, string> = {}) {
  const data = { ...initial };
  const store: OnboardingStore = {
    getItem: (k: string) => (Object.hasOwn(data, k) ? data[k] : null),
    setItem: (k: string, v: string) => { data[k] = v; },
    removeItem: (k: string) => { delete data[k]; },
  };
  return { data, store: () => store };
}

function fakeTimers() {
  let nextId = 1;
  const scheduled = new Map<number, { fn: () => void; ms: number }>();
  return {
    scheduled,
    schedule: (fn: () => void, ms: number) => { const id = nextId++; scheduled.set(id, { fn, ms }); return id; },
    cancel: (handle: unknown) => { scheduled.delete(Number(handle)); },
    runNext: () => {
      const first = scheduled.entries().next().value as [number, { fn: () => void; ms: number }] | undefined;
      assert.ok(first, 'expected a scheduled retry timer');
      scheduled.delete(first[0]);
      first[1].fn();
      return first[1].ms;
    },
  };
}

const flushMicrotasks = () => new Promise<void>(resolve => setTimeout(resolve, 0));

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

test('nextOnboardingStep advances monotonically, handles out-of-order delivery, skips, and rejects malformed input', () => {
  let step = 0;
  for (const expected of ONBOARDING_STEPS) {
    assert.equal(onboardingProgress(step).current, expected);
    const next = nextOnboardingStep(step, { step: expected });
    assert.equal(next, step + 1);
    step = next!;
    // Re-sending an already completed step is idempotent
    assert.equal(nextOnboardingStep(step, { step: expected }), step);
  }
  assert.equal(step, ONBOARDING_DONE);
  assert.equal(onboardingProgress(step).done, true);
  assert.equal(nextOnboardingStep(step, { step: 'move' }), ONBOARDING_DONE);

  // Out-of-order delivery: pill (idx 3) arrives before attack (idx 2) while DB is at 2
  const afterPillFirst = nextOnboardingStep(2, { step: 'pill' });
  assert.equal(afterPillFirst, 4);
  const afterLateAttack = nextOnboardingStep(afterPillFirst!, { step: 'attack' });
  assert.equal(afterLateAttack, 4);

  // Skip finishes from any step and stays finished
  for (let i = 0; i <= ONBOARDING_DONE; i++) {
    assert.equal(nextOnboardingStep(i, { skip: true }), ONBOARDING_DONE);
  }

  // Malformed payloads are rejected with null
  for (const bad of [{}, { step: 'unknown' }, { step: '__proto__' }, { skip: false }, { skip: 'true' }]) {
    assert.equal(nextOnboardingStep(0, bad), null, JSON.stringify(bad));
  }
});

test('OnboardingTracker progresses through all steps, persists transitions sequentially, and survives reload', async () => {
  let serverStep = 0;
  const sent: OnboardingPayload[] = [];
  const send = async (payload: OnboardingPayload) => {
    sent.push(payload);
    serverStep = nextOnboardingStep(serverStep, payload) ?? serverStep;
    return { step: serverStep };
  };
  const tracker = new OnboardingTracker(send);

  // Before loading a character, onboarding stays hidden
  assert.equal(tracker.done, true);
  assert.equal(tracker.view({ touch: false }), null);

  // New character starts at move
  tracker.load(0, 'char-1');
  assert.equal(tracker.current, 'move');

  // Small jitter does not complete move; >= MOVE_THRESHOLD does
  assert.deepEqual(tracker.recordMove(100, 100, 'village'), { advanced: false, finished: false });
  assert.deepEqual(tracker.recordMove(100 + MOVE_THRESHOLD - 5, 100, 'village'), { advanced: false, finished: false });
  assert.deepEqual(tracker.recordMove(100 + MOVE_THRESHOLD, 100, 'village'), { advanced: true, finished: false });
  assert.equal(tracker.current, 'talk');
  await flushMicrotasks();

  // Stale server patch must not roll back optimistic progress
  tracker.sync(0);
  assert.equal(tracker.current, 'talk');

  // Simulate page reload from persisted step 1
  const reloaded = new OnboardingTracker(send);
  reloaded.load(serverStep, 'char-1');
  assert.equal(reloaded.current, 'talk');

  assert.deepEqual(reloaded.complete('talk'), { advanced: true, finished: false });
  assert.deepEqual(reloaded.complete('attack'), { advanced: true, finished: false });
  assert.deepEqual(reloaded.complete('pill'), { advanced: true, finished: false });
  assert.deepEqual(reloaded.complete('bag'), { advanced: true, finished: false });
  assert.deepEqual(reloaded.complete('realm'), { advanced: true, finished: true });
  await flushMicrotasks();
  assert.equal(reloaded.done, true);
  assert.equal(reloaded.pendingCount, 0);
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

test('OnboardingTracker retries failed step and skip saves with backoff and reconciles with server truth', async () => {
  const timers = fakeTimers();
  const attempts: OnboardingPayload[] = [];
  let failCount = 2;
  let reconciled = 0;
  const tracker = new OnboardingTracker(
    async (payload) => {
      attempts.push(payload);
      if (failCount-- > 0) throw new Error('network error');
      return { step: 'skip' in payload ? ONBOARDING_DONE : 1 };
    },
    { schedule: timers.schedule, cancel: timers.cancel, backoffMs: [100, 250], onReconcile: () => { reconciled++; } },
  );

  tracker.load(0, 'char-retry');
  tracker.complete('move');
  await flushMicrotasks();
  assert.equal(attempts.length, 1);
  assert.equal(tracker.pendingCount, 1);

  // First retry fails too -> schedules second backoff
  assert.equal(timers.runNext(), 100);
  await flushMicrotasks();
  assert.equal(attempts.length, 2);
  assert.equal(tracker.pendingCount, 1);

  // Second retry succeeds -> queue drains
  assert.equal(timers.runNext(), 250);
  await flushMicrotasks();
  assert.equal(attempts.length, 3);
  assert.equal(tracker.pendingCount, 0);

  // Skip failure also retries and persists once network recovers
  failCount = 1;
  assert.equal(tracker.skip(), true);
  await flushMicrotasks();
  assert.equal(tracker.pendingCount, 1);
  assert.equal(timers.runNext(), 100);
  await flushMicrotasks();
  assert.equal(tracker.pendingCount, 0);
  assert.deepEqual(attempts.slice(-2), [{ skip: true }, { skip: true }]);

  // Exhausted automatic retries still recover via retryPending() (e.g. on reconnect)
  failCount = 3;
  tracker.load(0, 'char-offline');
  tracker.complete('move');
  await flushMicrotasks();
  timers.runNext(); // attempt 2 fails
  await flushMicrotasks();
  timers.runNext(); // attempt 3 fails; backoff exhausted
  await flushMicrotasks();
  assert.equal(timers.scheduled.size, 0);
  assert.equal(tracker.pendingCount, 1);
  tracker.retryPending(); // attempt 4 succeeds
  await flushMicrotasks();
  assert.equal(tracker.pendingCount, 0);

  // Reconciliation: if server reports a lower step when queue drains, local state reconciles back
  const lagging = new OnboardingTracker(
    async () => ({ step: 0 }),
    { onReconcile: () => { reconciled++; } },
  );
  lagging.load(0, 'char-lag');
  lagging.complete('move');
  assert.equal(lagging.stepIndex, 1);
  await flushMicrotasks();
  assert.equal(lagging.stepIndex, 0);
  assert.ok(reconciled >= 1);
});

test('early pill back-to-back transitions serialize strictly one request in flight at a time', async () => {
  const sent: OnboardingPayload[] = [];
  const resolvers: Array<(res: { step: number }) => void> = [];
  let inFlightNow = 0;
  let maxConcurrent = 0;

  const tracker = new OnboardingTracker((payload) => {
    sent.push(payload);
    inFlightNow++;
    maxConcurrent = Math.max(maxConcurrent, inFlightNow);
    return new Promise<{ step: number }>((resolve) => {
      resolvers.push((res) => {
        inFlightNow--;
        resolve(res);
      });
    });
  });

  tracker.load(2, 'char-serial'); // at attack
  // Player drinks starter pill before finishing attack
  assert.deepEqual(tracker.complete('pill'), { advanced: false, finished: false });
  // Attack completes and checkEarlyPill triggers pill back-to-back
  assert.deepEqual(tracker.complete('attack'), { advanced: true, finished: false });
  assert.deepEqual(tracker.checkEarlyPill(false), { advanced: true, finished: false });
  assert.equal(tracker.current, 'bag');

  // Only the first request (attack) is in flight; pill waits in queue
  assert.deepEqual(sent, [{ step: 'attack' }]);
  assert.equal(maxConcurrent, 1);
  assert.equal(tracker.pendingCount, 2);

  // Resolving attack immediately dispatches pill next
  resolvers.shift()!({ step: 3 });
  await flushMicrotasks();
  assert.deepEqual(sent, [{ step: 'attack' }, { step: 'pill' }]);
  assert.equal(maxConcurrent, 1);

  resolvers.shift()!({ step: 4 });
  await flushMicrotasks();
  assert.equal(tracker.pendingCount, 0);
});

test('early pill memory persists across page reload per character and clears once past pill or skipped', async () => {
  const mem = memoryStore();
  const sent: OnboardingPayload[] = [];
  const make = () => new OnboardingTracker(
    async (payload) => { sent.push(payload); return { step: nextOnboardingStep(0, payload) ?? ONBOARDING_DONE }; },
    { store: mem.store },
  );

  // Character A drinks starter pill during step 1 (talk)
  const a = make();
  a.load(1, 'char-a');
  assert.deepEqual(a.complete('pill'), { advanced: false, finished: false });
  assert.equal(mem.data[`${EARLY_PILL_KEY_PREFIX}char-a`], '1');

  // Character B must not inherit Character A's early-pill flag
  const b = make();
  b.load(3, 'char-b');
  assert.deepEqual(b.checkEarlyPill(false), { advanced: false, finished: false });
  assert.equal(b.current, 'pill');

  // Character A reloads page at step 2 (attack) -> early-pill flag survives reload
  const aReloaded = make();
  aReloaded.load(2, 'char-a');
  assert.deepEqual(aReloaded.complete('attack'), { advanced: true, finished: false });
  assert.equal(aReloaded.current, 'pill');
  // Still has pills: let the player practice
  assert.deepEqual(aReloaded.checkEarlyPill(true), { advanced: false, finished: false });
  // Out of pills after drinking early: auto-advances to bag and clears storage key
  assert.deepEqual(aReloaded.checkEarlyPill(false), { advanced: true, finished: false });
  assert.equal(aReloaded.current, 'bag');
  assert.equal(mem.data[`${EARLY_PILL_KEY_PREFIX}char-a`], undefined);

  // Skipping also clears any stored early-pill flag
  const c = make();
  c.load(1, 'char-c');
  c.complete('pill');
  assert.equal(mem.data[`${EARLY_PILL_KEY_PREFIX}char-c`], '1');
  c.skip();
  assert.equal(mem.data[`${EARLY_PILL_KEY_PREFIX}char-c`], undefined);

  // Blocked storage never throws
  const blocked = new OnboardingTracker(async () => {}, { store: () => { throw new Error('SecurityError'); } });
  assert.doesNotThrow(() => {
    blocked.load(1, 'char-d');
    blocked.complete('pill');
    blocked.skip();
  });
  await flushMicrotasks();
});

test('open inventory auto-completes the bag step without requiring close and reopen', async () => {
  const sent: OnboardingPayload[] = [];
  const tracker = new OnboardingTracker(async (payload) => { sent.push(payload); });
  tracker.load(3, 'char-bag'); // at pill

  // Player opens Túi đồ and drinks a pill from inside it
  assert.deepEqual(tracker.complete('pill'), { advanced: true, finished: false });
  assert.equal(tracker.current, 'bag');

  // Closed panel or another tab does not auto-complete bag
  assert.deepEqual(tracker.checkOpenPanel(false, 'Túi đồ'), { advanced: false, finished: false });
  assert.deepEqual(tracker.checkOpenPanel(true, 'Nhân vật'), { advanced: false, finished: false });

  // Túi đồ already open immediately advances to realm
  assert.deepEqual(tracker.checkOpenPanel(true, 'Túi đồ'), { advanced: true, finished: false });
  assert.equal(tracker.current, 'realm');
  await flushMicrotasks();
  assert.deepEqual(sent, [{ step: 'pill' }, { step: 'bag' }]);
});

test('OnboardingTracker skip works at any step and existing characters never see the tutorial', async () => {
  const sent: OnboardingPayload[] = [];
  const tracker = new OnboardingTracker(async (payload) => { sent.push(payload); });

  // Existing character (stored 6) never sees onboarding
  tracker.load(ONBOARDING_DONE, 'char-old');
  assert.equal(tracker.done, true);
  assert.equal(tracker.skip(), false);
  assert.equal(sent.length, 0);

  // New character skips mid-way
  tracker.load(2, 'char-skip');
  assert.equal(tracker.current, 'attack');
  assert.equal(tracker.skip(), true);
  assert.equal(tracker.done, true);
  assert.equal(tracker.skip(), false);
  assert.deepEqual(tracker.complete('attack'), { advanced: false, finished: false });
  await flushMicrotasks();
  assert.deepEqual(sent, [{ skip: true }]);

  // Logout reset hides onboarding cleanly
  tracker.load(0, 'char-reset');
  tracker.reset();
  assert.equal(tracker.done, true);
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
