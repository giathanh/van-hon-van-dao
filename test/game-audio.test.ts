import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { EFFECTS, GameAudio } from '../src/client/game-audio.ts';

function browser(t: TestContext, saved: string | null = null) {
  const events: string[] = [];
  const downloads: URL[] = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const tracks: Track[] = [];
  let blocked = false;
  class Track {
    src: string;
    loop = false;
    paused = true;
    currentTime = 0;
    error = false;
    plays = 0;
    loads = 0;
    output?: { value: number };
    constructor(src: string) { this.src = src; tracks.push(this); }
    async play() {
      this.plays++;
      if (blocked) throw new Error('gesture required');
      this.paused = false;
    }
    pause() { this.paused = true; }
    removeAttribute(key: string) { if (key === 'src') this.src = ''; }
    load() { this.loads++; this.error = false; this.paused = true; this.currentTime = 0; }
  }
  class Context {
    state = 'suspended';
    currentTime = 0;
    destination = {};
    onstatechange?: () => void;
    voices = 0;
    samples: { offset: number; duration: number; rate: number }[] = [];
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
    createMediaElementSource(mediaElement: Track) {
      return {
        mediaElement,
        connect: (target: { gain: { value: number } }) => { mediaElement.output = target.gain; },
        disconnect: () => { mediaElement.output = undefined; },
      };
    }
    async decodeAudioData() { return this; }
    createBufferSource() {
      const source = {
        buffer: undefined as unknown, playbackRate: { value: 1 }, connect() {},
        start: (_: number, offset: number, duration: number) => {
          assert.equal(source.buffer, this);
          this.samples.push({ offset, duration, rate: source.playbackRate.value });
          this.voices++;
        },
      };
      return source;
    }
  }
  const contexts: Context[] = [];
  const globals = {
    AudioContext: Context,
    Audio: Track,
    fetch: async (url: URL) => { downloads.push(url); return new Response(new ArrayBuffer(1)); },
    localStorage: { getItem: () => saved, setItem: (_: string, value: string) => { saved = value; } },
    window: { dispatchEvent: (e: Event) => events.push(e.type) },
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  return { contexts, events, tracks, downloads, blockPlayback: (value: boolean) => { blocked = value; } };
}

test('every take is audible, fades to silence and fits the mono PCM bank exactly', () => {
  const wav = readFileSync(new URL('../src/client/effects.wav', import.meta.url));
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt16LE(34), 16);
  const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2);
  let at = 0;
  for (const [name, { start, length, takes }] of Object.entries(EFFECTS)) {
    assert.equal(start * 24, at, name);
    for (let i = 0; i < takes; i++) {
      const take = pcm.subarray(at, at + length * 24);
      at += length * 24;
      const peak = take.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
      assert.ok(peak > 3000 && peak < 12000, name);
      assert.equal(take[0], 0);
      assert.equal(take.at(-1), 0);
    }
  }
  assert.equal(at, pcm.length);
});

test('separate settings survive reload and M restores the previous music volume', t => {
  const { events } = browser(t, '{"music":-1,"effects":"0","lastMusic":0}');
  const audio = new GameAudio();
  assert.equal(audio.volume('music'), 0);
  assert.equal(audio.volume('effects'), 65);
  audio.setVolume('music', 48);
  audio.setVolume('effects', 0);
  assert.equal(audio.toggle('music'), false);
  const next = new GameAudio();
  assert.equal(next.volume('music'), 0);
  assert.equal(next.toggle('music'), true);
  assert.equal(next.volume('music'), 48);
  assert.equal(next.volume('effects'), 0);
  assert.deepEqual(events, Array(4).fill('cuutieu-volume'));
});

test('effects remember the legacy volume and slider changes independently of music', t => {
  const { events } = browser(t, '{"music":36,"effects":42,"lastMusic":36}');
  const audio = new GameAudio();
  assert.equal(audio.toggle('effects'), false);
  assert.equal(audio.volume('music'), 36);
  const next = new GameAudio();
  assert.equal(next.volume('effects'), 0);
  assert.equal(next.toggle('effects'), true);
  assert.equal(next.volume('effects'), 42);
  next.setVolume('effects', 17);
  next.setVolume('effects', 0);
  next.setVolume('music', 0);
  const restored = new GameAudio();
  assert.equal(restored.toggle('effects'), true);
  assert.equal(restored.volume('effects'), 17);
  assert.equal(restored.volume('music'), 0);
  assert.equal(restored.toggle('music'), true);
  assert.equal(restored.volume('music'), 36);
  assert.equal(restored.volume('effects'), 17);
  assert.deepEqual(events, Array(7).fill('cuutieu-volume'));
});

test('dragging to zero remembers the level before the drag across reloads', t => {
  browser(t, '{"effects":42}');
  const audio = new GameAudio();
  const start = audio.volume('effects');
  for (const level of [20, 2, 1, 0]) audio.setVolume('effects', level, start);
  const restored = new GameAudio();
  assert.equal(restored.volume('effects'), 0);
  restored.toggle('effects');
  assert.equal(restored.volume('effects'), 42);
});

test('invalid saved unmute levels fall back to audible defaults', t => {
  browser(t, '{"music":0,"effects":0,"lastMusic":101,"lastEffects":0}');
  const audio = new GameAudio();
  assert.equal(audio.toggle('music'), true);
  assert.equal(audio.volume('music'), 100);
  assert.equal(audio.toggle('effects'), true);
  assert.equal(audio.volume('effects'), 65);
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

test('one music stream and two independent gain buses across gestures, interruptions and logout', async t => {
  const { contexts, tracks, downloads } = browser(t, '{"music":50,"lastMusic":50}');
  const audio = new GameAudio();
  audio.unlock();
  const ctx = contexts[0];
  assert.equal(ctx.state, 'running');
  assert.equal(tracks.length, 0);
  audio.enter(); audio.unlock();
  await settle();
  assert.equal(downloads.length, 1);
  assert.match(downloads[0].pathname, /effects\.wav$/);
  assert.equal(contexts.length, 1);
  assert.equal(tracks.length, 1);
  const track = tracks[0];
  assert.match(track.src, /\/van-lo\.mp3$/);
  assert.equal(track.loop, true);
  assert.equal(track.plays, 1);
  assert.equal(track.output, ctx.buses[0]);
  assert.deepEqual(ctx.buses.map(b => b.value), [0.25, 0.65 ** 2]);
  assert.equal(ctx.voices, 0);
  track.currentTime = 24;
  audio.setVolume('music', 0);
  assert.equal(track.paused, true);
  assert.equal(ctx.buses[0].value, 0);
  for (const cue of Object.keys(EFFECTS) as (keyof typeof EFFECTS)[]) {
    const before: number = ctx.voices;
    audio.play(cue);
    assert.ok(ctx.voices > before);
    const count: number = ctx.voices;
    audio.play(cue);
    assert.equal(ctx.voices, count, 'same-frame duplicate');
    const { start, length, takes } = EFFECTS[cue];
    const first = ctx.samples.at(-1)!;
    assert.equal(first.duration, length / 1000);
    assert.ok(Array.from({ length: takes }, (_, i) => (start + i * length) / 1000).includes(first.offset));
    assert.ok(first.rate >= 0.96 && first.rate <= 1.04);
    ctx.currentTime += 0.45;
    audio.play(cue);
    if (takes > 1) assert.notEqual(ctx.samples.at(-1)?.offset, first.offset);
  }
  ctx.currentTime++;
  audio.setVolume('effects', 0);
  audio.toggle('music');
  const count = ctx.voices;
  audio.play('hit');
  assert.equal(ctx.voices, count);
  assert.equal(track.paused, false);
  assert.equal(track.currentTime, 24);
  assert.equal(track.output, ctx.buses[0]);
  assert.equal(ctx.buses[0].value, 0.25);
  ctx.state = 'interrupted'; ctx.onstatechange?.();
  assert.equal(track.paused, true);
  audio.unlock();
  assert.equal(ctx.state, 'running');
  assert.equal(track.paused, false);
  assert.equal(track.plays, 3);
  assert.equal(track.currentTime, 24);
  audio.leave();
  assert.equal(ctx.state, 'closed');
  assert.equal(track.paused, true);
  assert.equal(track.output, undefined);
  assert.equal(track.src, '');
  assert.equal(track.loads, 1);
  audio.enter();
  assert.equal(tracks.length, 1);
  audio.unlock();
  assert.equal(contexts.length, 2);
  assert.equal(tracks.length, 2);
  assert.equal(tracks[1].output, contexts[1].buses[0]);
  audio.leave();
});

test('music is lazy and a rejected play or failed stream can recover on the next gesture', async t => {
  const { contexts, tracks, blockPlayback } = browser(t);
  const audio = new GameAudio();
  audio.unlock(); audio.enter();
  assert.equal(tracks.length, 0);
  blockPlayback(true);
  audio.toggle('music');
  await settle();
  const track = tracks[0];
  assert.equal(track.paused, true);
  assert.equal(track.plays, 1);
  audio.play('impact');
  assert.equal(contexts[0].samples.length, 1);
  blockPlayback(false);
  audio.unlock();
  assert.equal(track.paused, false);
  assert.equal(track.plays, 2);
  track.error = true;
  audio.unlock(); audio.unlock();
  assert.equal(track.loads, 1);
  assert.equal(track.plays, 3);
  assert.equal(tracks.length, 1);
  track.error = true;
  for (let i = 0; i < 20; i++) audio.unlock();
  assert.equal(track.loads, 1);
  contexts[0].currentTime += 10;
  audio.unlock();
  assert.equal(track.loads, 2);
  assert.equal(track.plays, 4);
  contexts[0].state = 'closed';
  contexts[0].onstatechange?.();
  assert.equal(track.src, '');
  assert.equal(track.paused, true);
  audio.unlock();
  assert.equal(tracks.length, 2);
  assert.equal(tracks[1].plays, 1);
  audio.leave();
});

test('only the slider preview waits for a cold unmute, and muting again cancels it', async t => {
  const { contexts } = browser(t, '{"effects":0}');
  const audio = new GameAudio();
  audio.unlock(); audio.enter();
  audio.setVolume('effects', 60);
  audio.play('impact');
  await audio.previewEffects();
  assert.deepEqual(contexts[0].samples.map(s => s.duration), [EFFECTS.cast.length / 1000]);
  audio.leave();
  audio.unlock(); audio.enter();
  const pending = audio.previewEffects();
  audio.setVolume('effects', 0);
  audio.setVolume('effects', 60);
  await pending;
  assert.equal(contexts[1].voices, 0);
  audio.leave();
});

test('loading never replays past blows, even across logout, and the boss warning survives a failure', async t => {
  const { contexts, downloads } = browser(t, '{"effects":0}');
  const audio = new GameAudio();
  audio.unlock(); audio.enter();
  assert.equal(downloads.length, 0);
  audio.setVolume('effects', 60);
  audio.play('impact');
  audio.leave();
  const fetchOk = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 503 });
  audio.unlock(); audio.enter();
  await settle();
  const ctx = contexts[1];
  audio.play('impact');
  assert.equal(contexts[0].voices + ctx.voices, 0);
  audio.play('warning');
  assert.equal(ctx.voices, 2);
  globalThis.fetch = fetchOk;
  ctx.currentTime = 11;
  audio.unlock();
  await settle();
  assert.equal(ctx.voices, 2);
  audio.play('impact');
  assert.equal(ctx.samples.length, 1);
  audio.leave();
});
