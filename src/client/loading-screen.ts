// The #loading layer of index.html. It runs on its own timer: the scene sleeps in a hidden tab and drops its timers on logout.
import { LoadingGate } from './loading-gate';

export function mountLoading() {
  const root = document.getElementById('loading')!, title = document.getElementById('loading-title')!;
  const bar = document.getElementById('loading-bar')!, fill = bar.querySelector('i')!, text = document.getElementById('loading-percent')!;
  const gate = new LoadingGate();
  let read: () => number[] = () => [], timer = 0;
  const draw = (percent: number) => {
    fill.style.width = text.textContent = percent + '%';
    bar.setAttribute('aria-valuenow', String(percent));
  };
  const close = () => { gate.stop(); clearInterval(timer); root.hidden = true; };
  const tick = () => {
    const { shown, percent } = gate.step(performance.now(), read());
    draw(percent);
    if (!gate.active) close(); else if (shown) root.hidden = false;
  };
  /** Follows other files under another title; the time limit keeps running. Does nothing once closed. */
  const aim = (name: string, parts: () => number[]) => {
    if (!gate.active) return;
    title.textContent = name; read = parts; tick();
  };
  return {
    aim, close,
    open(name: string, parts: () => number[], { delay = 0, patient = false } = {}) {
      clearInterval(timer);
      draw(0);
      gate.begin(performance.now(), root.hidden ? delay : 0, patient); // already covering: stay, or it blinks
      timer = window.setInterval(tick, 100);
      aim(name, parts);
    },
  };
}
