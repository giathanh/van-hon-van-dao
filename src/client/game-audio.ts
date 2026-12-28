type Channel = 'music' | 'effects';
type Cue = 'cast' | 'hit' | 'level' | 'warning';
const KEY = 'cuutieu-audio';

function preferences() {
  const settings = { music: 0, effects: 65, lastMusic: 100 };
  if (typeof window === 'undefined') return settings;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    for (const key of ['music', 'effects', 'lastMusic'] as const) {
      const value = saved?.[key];
      if (Number.isInteger(value) && value >= (key === 'lastMusic' ? 1 : 0) && value <= 100) settings[key] = value;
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

// The game's existing pentatonic accompaniment.
function accompaniment(output: GainNode) {
  const scale = [261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3];
  const notes = [0, 2, 4, 3, 5, 4, 2, 1, 0, 4, 5, 7, 5, 4, 2, 0];
  let step = 0;
  const pluck = () => {
    if (output.context.state !== 'running') return;
    tone(output, 'triangle', scale[notes[step % notes.length]], 0.14, 1.4);
    if (step % 4 === 0) tone(output, 'sine', 130.8, 0.08, 2.2);
    step++;
  };
  pluck();
  return window.setInterval(pluck, 620);
}

export class GameAudio {
  private settings = preferences();
  private active = false;
  private mix?: { ctx: AudioContext; music: GainNode; effects: GainNode };
  private timer?: number;
  private next: Partial<Record<Cue, number>> = {};

  volume(channel: Channel) { return this.settings[channel]; }

  setVolume(channel: Channel, value: number) {
    if (!Number.isFinite(value)) return;
    const volume = Math.max(0, Math.min(100, Math.round(value)));
    if (volume === this.settings[channel]) return;
    this.settings[channel] = volume;
    if (channel === 'music' && volume) this.settings.lastMusic = volume;
    try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* Keep the session setting. */ }
    if (this.mix) {
      // A quick unmute must not bring back the tails of muted sounds.
      if (!volume) {
        this.mix[channel].disconnect();
        this.mix[channel] = bus(this.mix.ctx, 0);
      } else this.mix[channel].gain.value = (volume / 100) ** 2;
      this.syncMusic();
    }
    window.dispatchEvent(new Event('cuutieu-volume'));
  }

  toggleMusic() {
    this.setVolume('music', this.settings.music ? 0 : this.settings.lastMusic);
    return this.settings.music > 0;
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
    if (this.active && this.mix?.ctx.state === 'running' && this.settings.music) {
      this.timer ??= accompaniment(this.mix.music);
    } else if (this.timer !== undefined) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  // Original Web Audio sweeps and pulses, synthesized without samples.
  play(cue: Cue) {
    if (!this.active || !this.settings.effects || this.mix?.ctx.state !== 'running') return;
    const { ctx, effects } = this.mix;
    if (ctx.currentTime < (this.next[cue] ?? 0)) return;
    this.next[cue] = ctx.currentTime + 0.1;
    switch (cue) {
      case 'cast':
        tone(effects, 'triangle', 420, 0.16, 0.23, 1950);
        break;
      case 'hit':
        tone(effects, 'triangle', 320, 0.24, 0.16, 65);
        tone(effects, 'square', 1170, 0.045, 0.055, 170);
        break;
      case 'level':
        tone(effects, 'sine', 720, 0.14, 0.52, 1870);
        tone(effects, 'sine', 1445, 0.08, 0.38, 2480, 0.09);
        break;
      case 'warning':
        for (const delay of [0, 0.19]) tone(effects, 'triangle', 850, 0.23, 0.18, 410, delay);
        break;
    }
  }
}

export const gameAudio = new GameAudio();
