type Channel = 'music' | 'effects';
// Contiguous takes in effects.wav. Times are milliseconds in the original buffer.
export const EFFECTS = {
  blade:   { start: 0,    length: 260,  takes: 3 },
  bow:     { start: 780,  length: 280,  takes: 2 },
  fist:    { start: 1340, length: 205,  takes: 2 },
  cast:    { start: 1750, length: 355,  takes: 3 },
  impact:  { start: 2815, length: 235,  takes: 4 },
  heavy:   { start: 3755, length: 645,  takes: 1 },
  hit:     { start: 4400, length: 300,  takes: 2 },
  heal:    { start: 5000, length: 800,  takes: 1 },
  level:   { start: 5800, length: 1100, takes: 1 },
  warning: { start: 6900, length: 1100, takes: 1 },
} as const;
type Cue = keyof typeof EFFECTS;
type Mix = {
  ctx: AudioContext; music: GainNode; effects: GainNode;
  track?: MediaElementAudioSourceNode; musicRetryAt?: number;
  buffer?: AudioBuffer; loading?: Promise<void>; retryAt?: number;
};
const KEY = 'cuutieu-audio';
const LAST = { music: 'lastMusic', effects: 'lastEffects' } as const;

function preferences() {
  const settings = { music: 0, effects: 65, lastMusic: 100, lastEffects: 65 };
  if (typeof window === 'undefined') return settings;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    for (const key of ['music', 'effects', 'lastMusic', 'lastEffects'] as const) {
      const value = saved?.[key];
      if (Number.isInteger(value) && value >= (key.startsWith('last') ? 1 : 0) && value <= 100) settings[key] = value;
    }
  } catch { /* Storage can be blocked or corrupted. */ }
  return settings;
}

function bus(ctx: AudioContext, volume: number) {
  const gain = ctx.createGain();
  gain.gain.value = (volume / 100) ** 2;
  gain.connect(ctx.destination);
  return gain;
}

function tone(output: GainNode, wave: OscillatorType, hz: number, peak: number, seconds: number, endHz = hz, delay = 0) {
  const ctx = output.context, start = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), envelope = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(hz, start);
  if (hz !== endHz) osc.frequency.exponentialRampToValueAtTime(endHz, start + seconds);
  envelope.gain.setValueAtTime(peak, start);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(envelope).connect(output);
  osc.start(start);
  osc.stop(start + seconds + 0.1);
}

function loadEffects(mix: Mix) {
  if (mix.buffer || mix.ctx.currentTime < (mix.retryAt ?? 0)) return;
  mix.loading ??= fetch(new URL('./effects.wav', import.meta.url))
    .then(async response => {
      if (!response.ok) throw new Error(response.statusText);
      mix.buffer = await mix.ctx.decodeAudioData(await response.arrayBuffer());
    })
    .catch(() => { mix.retryAt = mix.ctx.currentTime + 10; })
    .finally(() => { mix.loading = undefined; });
}

export class GameAudio {
  private settings = preferences();
  private active = false;
  private mix?: Mix;
  private next: Partial<Record<Cue, number>> = {};
  private lastTake: Partial<Record<Cue, number>> = {};

  volume(channel: Channel) { return this.settings[channel]; }

  setVolume(channel: Channel, value: number, previous = this.settings[channel]) {
    if (!Number.isFinite(value)) return;
    const volume = Math.max(0, Math.min(100, Math.round(value)));
    if (volume === this.settings[channel]) return;
    // A drag to zero should restore the level before the drag, not its last intermediate step.
    if (!volume && previous > 0 && previous <= 100) this.settings[LAST[channel]] = previous;
    this.settings[channel] = volume;
    try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* Keep the session setting. */ }
    if (this.mix) {
      // Drop effect tails on mute. The music stream keeps its bus and playback position.
      if (!volume && channel === 'effects') {
        this.mix.effects.disconnect();
        this.mix.effects = bus(this.mix.ctx, 0);
      } else this.mix[channel].gain.value = (volume / 100) ** 2;
      if (channel === 'effects' && volume) loadEffects(this.mix);
      if (channel === 'music') this.syncMusic();
    }
    window.dispatchEvent(new Event('cuutieu-volume'));
  }

  toggle(channel: Channel): boolean {
    this.setVolume(channel, this.settings[channel] ? 0 : this.settings[LAST[channel]]);
    return this.settings[channel] > 0;
  }

  // Call synchronously on a tap or key press. Mobile browsers can interrupt audio again after switching apps.
  unlock = () => {
    try {
      if (!this.mix || this.mix.ctx.state === 'closed') {
        this.syncMusic();
        this.next = {};
        const ctx = new AudioContext();
        this.mix = { ctx, music: bus(ctx, this.settings.music), effects: bus(ctx, this.settings.effects) };
        ctx.onstatechange = () => this.syncMusic();
      }
      const { ctx } = this.mix;
      if (ctx.state !== 'running') void ctx.resume().catch(() => {});
      if (this.settings.effects) loadEffects(this.mix);
      this.syncMusic();
    } catch { /* Audio is optional. Retry on the next gesture. */ }
  };

  enter() { this.active = true; this.syncMusic(); }

  leave() {
    this.active = false;
    this.syncMusic();
    this.next = {};
    if (this.mix) {
      this.mix.ctx.onstatechange = null;
      void this.mix.ctx.close().catch(() => {});
      this.mix = undefined;
    }
  }

  private syncMusic() {
    const mix = this.mix;
    if (!mix) return;
    if (!this.active || mix.ctx.state === 'closed') {
      if (mix.track) {
        const song = mix.track.mediaElement;
        song.pause();
        mix.track.disconnect();
        mix.track = undefined;
        song.removeAttribute('src');
        song.load();
      }
      return;
    }
    if (!this.settings.music || mix.ctx.state !== 'running') {
      mix.track?.mediaElement.pause();
      return;
    }
    try {
      if (!mix.track) {
        const song = new Audio(new URL('./van-lo.mp3', import.meta.url).href);
        song.loop = true;
        mix.track = mix.ctx.createMediaElementSource(song);
        mix.track.connect(mix.music);
      }
      const song = mix.track.mediaElement;
      // Held keys also call unlock. Limit failed downloads without delaying autoplay recovery.
      if (song.error) {
        if (mix.ctx.currentTime < (mix.musicRetryAt ?? 0)) return;
        mix.musicRetryAt = mix.ctx.currentTime + 10;
        song.load();
      }
      // A blocked play leaves the element paused. The next gesture calls unlock synchronously.
      if (song.paused) void song.play().catch(() => {});
    } catch { /* Media playback is optional and must not interrupt effects. */ }
  }

  // Only the slider preview can wait for decoding. Combat sounds must never play late.
  async previewEffects() {
    const bus = this.mix?.effects;
    if (!bus || !this.active || !this.settings.effects) return;
    await this.mix?.loading;
    if (this.mix?.effects === bus) this.play('cast');
  }

  play(cue: Cue) {
    if (!this.active || !this.settings.effects || this.mix?.ctx.state !== 'running') return;
    const { ctx, effects, buffer } = this.mix;
    if (ctx.currentTime < (this.next[cue] ?? 0)) return;
    if (!buffer && cue !== 'warning') return;
    this.next[cue] = ctx.currentTime + 0.1;
    if (!buffer) {
      // Keep the boss warning audible even when the download fails.
      for (const delay of [0, 0.19]) tone(effects, 'triangle', 850, 0.23, 0.18, 410, delay);
      return;
    }
    const { start, length, takes } = EFFECTS[cue];
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    let index = 0;
    if (takes > 1) {
      const previous = this.lastTake[cue];
      index = previous === undefined ? Math.floor(Math.random() * takes)
        : (previous + 1 + Math.floor(Math.random() * (takes - 1))) % takes;
      this.lastTake[cue] = index;
      source.playbackRate.value = 0.96 + Math.random() * 0.08;
    }
    source.connect(effects);
    source.start(0, (start + index * length) / 1000, length / 1000);
  }
}

export const gameAudio = new GameAudio();
