import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { GameAudio } from '../src/client/game-audio.ts';

function browser(t: TestContext, saved: string | null = null) {
  const events: string[] = [], timers = new Set<() => void>();
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  class Context {
    state = 'suspended';
    currentTime = 0;
    destination = {};
    onstatechange?: () => void;
    voices = 0;
    buses: { value: number }[] = [];
    constructor() { contexts.push(this); }
    async resume() { this.state = 'running'; this.onstatechange?.(); }
    async close() { this.state = 'closed'; }
    createGain() {
      const gain = param();
      return { gain, context: this, disconnect() {}, connect: (target: object) => {
        if (target === this.destination) this.buses.push(gain);
        return target;
      } };
    }
    createOscillator() {
      return { frequency: param(), connect: (node: object) => node, start: () => this.voices++, stop() {} };
    }
  }
  const contexts: Context[] = [];
  const globals = {
    AudioContext: Context,
    localStorage: { getItem: () => saved, setItem: (_: string, value: string) => { saved = value; } },
    window: {
      dispatchEvent: (e: Event) => events.push(e.type),
      setInterval: (fn: () => void) => { timers.add(fn); return fn; },
      clearInterval: (fn: () => void) => timers.delete(fn),
    },
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  return { contexts, events, timers };
}

test('separate settings survive reload and M restores the previous music volume', t => {
  const { events } = browser(t, '{"music":-1,"effects":"0","lastMusic":0}');
  const audio = new GameAudio();
  assert.equal(audio.volume('music'), 0);
  assert.equal(audio.volume('effects'), 65);
  audio.setVolume('music', 48);
  audio.setVolume('effects', 0);
  assert.equal(audio.toggleMusic(), false);
  const next = new GameAudio();
  assert.equal(next.volume('music'), 0);
  assert.equal(next.toggleMusic(), true);
  assert.equal(next.volume('music'), 48);
  assert.equal(next.volume('effects'), 0);
  assert.deepEqual(events, Array(4).fill('cuutieu-volume'));
});

test('blocked storage and unavailable Web Audio do not prevent play or volume changes', t => {
  browser(t);
  for (const key of ['localStorage', 'AudioContext']) {
    Object.defineProperty(globalThis, key, { get() { throw new Error('blocked'); } });
  }
  const audio = new GameAudio();
  audio.unlock(); audio.enter(); audio.play('hit');
  audio.setVolume('effects', 10);
  assert.equal(audio.volume('effects'), 10);
  audio.leave();
});

test('one music timer and two independent gain buses across gestures, interruptions and logout', t => {
  const { contexts, timers } = browser(t, '{"music":50}');
  const audio = new GameAudio();
  audio.unlock();
  const ctx = contexts[0];
  assert.equal(ctx.state, 'running');
  assert.equal(ctx.voices, 0);
  audio.enter(); audio.unlock();
  assert.equal(contexts.length, 1);
  assert.equal(timers.size, 1);
  assert.deepEqual(ctx.buses.map(b => b.value), [0.25, 0.65 ** 2]);
  assert.equal(ctx.voices, 2);
  audio.setVolume('music', 0);
  assert.equal(timers.size, 0);
  for (const cue of ['cast', 'hit', 'level', 'warning'] as const) {
    const before: number = ctx.voices;
    audio.play(cue);
    assert.ok(ctx.voices > before);
    const count: number = ctx.voices;
    audio.play(cue);
    assert.equal(ctx.voices, count, 'same-frame duplicate');
  }
  ctx.currentTime++;
  audio.setVolume('effects', 0);
  audio.toggleMusic();
  const count = ctx.voices;
  audio.play('hit');
  assert.equal(ctx.voices, count);
  assert.equal(timers.size, 1);
  ctx.state = 'interrupted'; ctx.onstatechange?.();
  assert.equal(timers.size, 0);
  audio.unlock();
  assert.equal(ctx.state, 'running');
  assert.equal(timers.size, 1);
  audio.leave();
  assert.equal(ctx.state, 'closed');
  assert.equal(timers.size, 0);
  audio.enter();
  assert.equal(timers.size, 0);
  audio.unlock();
  assert.equal(contexts.length, 2);
  assert.equal(timers.size, 1);
  audio.leave();
});
