import assert from 'node:assert/strict';
import test from 'node:test';
import { FADE_IN_MS, MIN_HOLD_MS, MapFade, WAIT_MAX_MS } from '../src/client/map-fade.ts';

test('cached map transition darkens immediately and finishes within 0.5s', () => {
  const fade = new MapFade();
  const id = fade.begin(1000, false);
  assert.equal(fade.alpha, 1);
  assert.equal(fade.phase, 'waiting');
  fade.seal(id, 1000);
  assert.equal(fade.phase, 'fading');

  // Still dark during brief MIN_HOLD_MS settle.
  assert.equal(fade.update(1000 + MIN_HOLD_MS - 1, false), 1);

  // Mid fade-in is strictly between 0 and 1.
  const mid = fade.update(1000 + MIN_HOLD_MS + FADE_IN_MS / 2, false);
  assert.ok(mid > 0 && mid < 1, `expected mid alpha in (0, 1), got ${mid}`);

  // Finishes within 500ms total.
  const total = MIN_HOLD_MS + FADE_IN_MS;
  assert.ok(total <= 500, `cached transition must be <= 500ms, got ${total}`);
  assert.equal(fade.update(1000 + total, false), 0);
  assert.equal(fade.phase, 'idle');
  assert.equal(fade.active, false);
});

test('waits for watched assets and fades in once the last one resolves', () => {
  const fade = new MapFade();
  const id = fade.begin(0, false);
  fade.watch(id, 'nen/sect');
  fade.watch(id, 'tree1');
  fade.seal(id, 5);

  assert.equal(fade.phase, 'waiting');
  assert.equal(fade.update(200, false), 1);

  fade.done(id, 'nen/sect', 250);
  assert.equal(fade.phase, 'waiting');
  assert.equal(fade.update(300, false), 1);

  fade.done(id, 'tree1', 320);
  assert.equal(fade.phase, 'fading');
  assert.ok(fade.update(320 + FADE_IN_MS / 2, false) < 1);
  assert.equal(fade.update(320 + FADE_IN_MS, false), 0);
});

test('slow assets time out so the screen is fully bright within 1.5s', () => {
  const fade = new MapFade();
  const id = fade.begin(0, false);
  fade.watch(id, 'never-loads');
  fade.seal(id, 0);

  assert.equal(fade.update(WAIT_MAX_MS - 1, false), 1);
  assert.equal(fade.phase, 'waiting');

  fade.update(WAIT_MAX_MS, false);
  assert.equal(fade.phase, 'fading');

  const maxTotal = WAIT_MAX_MS + FADE_IN_MS;
  assert.ok(maxTotal <= 1500, `slow transition must finish <= 1500ms, got ${maxTotal}`);
  assert.equal(fade.update(maxTotal, false), 0);
  assert.equal(fade.phase, 'idle');
});

test('rapid consecutive map changes ignore stale asset callbacks', () => {
  const fade = new MapFade();
  const first = fade.begin(0, false);
  fade.watch(first, 'a');
  fade.seal(first, 0);

  const second = fade.begin(50, false);
  fade.watch(second, 'b');
  fade.seal(second, 50);

  // Late callback from first map must not unlock second map.
  fade.done(first, 'a', 100);
  fade.done(first, 'b', 100);
  assert.equal(fade.phase, 'waiting');
  assert.equal(fade.update(100, false), 1);

  // Real callback for second map unlocks it.
  fade.done(second, 'b', 120);
  assert.equal(fade.phase, 'fading');
  assert.equal(fade.update(120 + FADE_IN_MS, false), 0);
});

test('network drop reveal() and logout reset() never leave the screen dark', () => {
  const fade = new MapFade();
  const id = fade.begin(0, false);
  fade.watch(id, 'slow');
  fade.seal(id, 0);

  fade.reveal(100);
  assert.equal(fade.phase, 'fading');
  assert.equal(fade.update(100 + FADE_IN_MS, false), 0);

  const id2 = fade.begin(500, false);
  fade.watch(id2, 'slow2');
  fade.seal(id2, 500);
  fade.reset();
  assert.equal(fade.alpha, 0);
  assert.equal(fade.phase, 'idle');
  assert.equal(fade.active, false);
});

test('reduced motion skips fading completely, including when toggled mid-fade', () => {
  const fade = new MapFade();
  const id = fade.begin(0, true);
  fade.watch(id, 'nen/sect');
  fade.seal(id, 0);
  assert.equal(fade.alpha, 0);
  assert.equal(fade.phase, 'idle');

  const id2 = fade.begin(100, false);
  fade.watch(id2, 'nen/sect');
  fade.seal(id2, 100);
  assert.equal(fade.alpha, 1);

  // Turning reduced motion ON mid-transition snaps immediately to bright.
  assert.equal(fade.update(150, true), 0);
  assert.equal(fade.phase, 'idle');
  assert.equal(fade.active, false);
});
