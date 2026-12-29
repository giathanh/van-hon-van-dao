// Pure state machine for the map-change fade curtain.
// No Phaser import so tests can drive it with a fake clock.

export const FADE_IN_MS = 300;
export const MIN_HOLD_MS = 60;
export const WAIT_MAX_MS = 1100; // WAIT_MAX_MS + FADE_IN_MS = 1400ms <= 1500ms

export type FadePhase = 'idle' | 'waiting' | 'fading';

export class MapFade {
  phase: FadePhase = 'idle';
  alpha = 0;
  private runId = 0;
  private startedAt = 0;
  private fadeFromAt = 0;
  private pending = new Set<string>();
  private sealed = false;

  /**
   * Starts a new transition. Immediately darkens to alpha 1 unless reduced motion is on.
   * Returns the runId to pass to `watch()` / `done()` / `seal()`.
   */
  begin(now: number, calm: boolean): number {
    this.runId++;
    this.pending.clear();
    this.sealed = false;
    this.startedAt = now;
    this.fadeFromAt = now;
    if (calm) {
      this.phase = 'idle';
      this.alpha = 0;
      return this.runId;
    }
    this.phase = 'waiting';
    this.alpha = 1;
    return this.runId;
  }

  /** Marks an asset key (or async step like '__farm__') that must finish before fading in. */
  watch(runId: number, key: string) {
    if (runId !== this.runId || this.phase !== 'waiting') return;
    this.pending.add(key);
  }

  /** Marks a watched key as ready (loaded or failed). */
  done(runId: number, key: string, now: number) {
    if (runId !== this.runId || this.phase !== 'waiting') return;
    this.pending.delete(key);
    if (this.sealed && this.pending.size === 0) this.startFade(now);
  }

  /** Call once renderWorld() has finished queuing every asset it needs. */
  seal(runId: number, now: number) {
    if (runId !== this.runId || this.phase !== 'waiting') return;
    this.sealed = true;
    if (this.pending.size === 0) this.startFade(now);
  }

  /** Forces the curtain to start revealing immediately (e.g. network drop). */
  reveal(now: number) {
    if (this.phase === 'idle') return;
    this.pending.clear();
    this.sealed = true;
    if (this.phase === 'waiting') this.startFade(now);
  }

  /** Immediately clears the curtain (e.g. logout / room leave / reduced motion enabled). */
  reset() {
    this.runId++;
    this.pending.clear();
    this.sealed = false;
    this.phase = 'idle';
    this.alpha = 0;
  }

  /** Advances the state machine and returns the current curtain alpha (0..1). */
  update(now: number, calm: boolean): number {
    if (calm && this.phase !== 'idle') {
      this.reset();
      return 0;
    }
    if (this.phase === 'waiting') {
      if (now - this.startedAt >= WAIT_MAX_MS || (this.sealed && this.pending.size === 0)) {
        this.startFade(now);
      }
    }
    if (this.phase === 'fading') {
      const elapsed = now - this.fadeFromAt;
      if (elapsed >= FADE_IN_MS) {
        this.phase = 'idle';
        this.alpha = 0;
      } else {
        const t = Math.max(0, elapsed / FADE_IN_MS);
        this.alpha = (1 - t) * (1 - t);
      }
    }
    return this.alpha;
  }

  get active() { return this.phase !== 'idle'; }
  get currentRun() { return this.runId; }

  private startFade(now: number) {
    this.phase = 'fading';
    this.fadeFromAt = Math.min(Math.max(now, this.startedAt + MIN_HOLD_MS), this.startedAt + WAIT_MAX_MS);
  }
}
