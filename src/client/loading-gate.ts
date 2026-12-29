// When the loading screen shows, how far its bar is, and when it closes. Pure, so test/loading-gate.test.ts can run it.

/** A map change never stays covered longer: the game goes on with the stand-in art of sprites.ts. */
export const LOAD_TIMEOUT_MS = 10_000;
/** Entering the game, the limit above is for silence only, so a slow but moving download stays covered up to this. */
export const ENTRY_MAX_MS = 30_000;
/** A new map whose files sit in the browser cache is ready sooner than this, so the screen does not blink for it. */
export const SHOW_DELAY_MS = 150;

/** How much of each file on its way has arrived. A file is forgotten once it settles: its atlas may be released and fetched again. */
export class FileShares {
  private shares = new Map<string, number>();
  note(key: string, share: number) { this.shares.set(key, share); }
  settle(key: string) { this.shares.delete(key); }
  /** 1 for a file that has arrived, and for one that never will. */
  of(key: string, here: boolean) { return here ? 1 : Math.min(this.shares.get(key) ?? 0, 0.99); }
}

export class LoadingGate {
  private startedAt = 0; private delay = 0; private best = 0;
  private patient = false; private movedAt = 0; private sum = 0;
  active = false;
  /** `patient`: close after LOAD_TIMEOUT_MS without progress instead of after that long in total. */
  begin(now: number, delay = 0, patient = false) {
    this.startedAt = this.movedAt = now; this.delay = delay; this.patient = patient;
    this.best = this.sum = 0; this.active = true;
  }
  stop() { this.active = false; }
  /** `parts`: how much of each awaited file is here, 1 once it has arrived or failed for good. */
  step(now: number, parts: number[]): { shown: boolean; percent: number; done: boolean } {
    const sum = parts.reduce((total, p) => total + Math.min(Math.max(p, 0), 1), 0);
    const share = parts.length ? sum / parts.length : 1;
    if (sum > this.sum) this.movedAt = now;
    this.sum = sum;
    this.best = Math.max(this.best, Math.floor(share * 100)); // the list grows once the map is known: the bar never steps back
    const done = parts.every((p) => p >= 1);
    const late = this.patient
      ? now - this.movedAt >= LOAD_TIMEOUT_MS || now - this.startedAt >= ENTRY_MAX_MS
      : now - this.startedAt >= LOAD_TIMEOUT_MS;
    if (done || late) this.active = false;
    return { shown: this.active && now - this.startedAt >= this.delay, percent: done ? 100 : this.best, done };
  }
}
