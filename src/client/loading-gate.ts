// When the loading screen shows, how far its bar is, and when it closes. Pure, so test/loading-gate.test.ts can run it.

/** The screen never stays longer: the game goes on with the stand-in art of sprites.ts. */
export const LOAD_TIMEOUT_MS = 10_000;
/** A new map whose files sit in the browser cache is ready sooner than this, so the screen does not blink for it. */
export const SHOW_DELAY_MS = 150;

export class LoadingGate {
  private startedAt = 0; private delay = 0; private best = 0;
  active = false;
  begin(now: number, delay = 0) { this.startedAt = now; this.delay = delay; this.best = 0; this.active = true; }
  stop() { this.active = false; }
  /** `parts`: how much of each awaited file is here, 1 once it has arrived or failed for good. */
  step(now: number, parts: number[]): { shown: boolean; percent: number; done: boolean } {
    const share = parts.length ? parts.reduce((sum, p) => sum + Math.min(Math.max(p, 0), 1), 0) / parts.length : 1;
    this.best = Math.max(this.best, Math.floor(share * 100)); // the list grows once the map is known: the bar never steps back
    const done = parts.every((p) => p >= 1);
    if (done || now - this.startedAt >= LOAD_TIMEOUT_MS) this.active = false;
    return { shown: this.active && now - this.startedAt >= this.delay, percent: done ? 100 : this.best, done };
  }
}
