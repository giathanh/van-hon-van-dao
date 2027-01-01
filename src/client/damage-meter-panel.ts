// The damage meter on screen. Loaded only when the page is opened with ?dps=1, so nobody else gets its code or styles.
import './damage-meter.css';
import { viNumber } from '../server/vi-format';
import { addHit, newMeter, report, type MeterHit } from './damage-meter';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
const oneDigit = (n: number) => viNumber(Math.round(n * 10) / 10);

/** Returns what to call with every `vfx` message and every tick of one's own. */
export function mountDamageMeter(): (v: Omit<MeterHit, 'at'>) => void {
  const box = el('section'), head = el('header'), clear = el('button', 'Xóa', 'phu'), body = el('div');
  box.id = 'do-sat-thuong'; box.setAttribute('aria-label', 'Bảng đo sát thương');
  clear.type = 'button'; clear.title = 'Xóa số liệu để đo lại';
  head.append(el('b', 'Đo sát thương'), clear); box.append(head, body);
  document.getElementById('hud')!.prepend(box); // first, so every other part of the HUD lies above it

  let meter = newMeter();
  const line = (label: string, value: string) => { const row = el('p'); row.append(el('span', label), el('b', value)); return row; };
  const draw = () => {
    const r = report(meter), sums = el('div', '', 'tong');
    sums.append(line('Tổng', viNumber(r.total)), line('Thời gian', `${oneDigit(r.seconds)} giây`), line('Mỗi giây', oneDigit(r.perSecond)));
    sums.append(line("Vào khiên", viNumber(meter.shield)));
    body.replaceChildren(sums, ...r.parts.map(({ rows }) => {
      const block = el('div', '', 'chia');
      block.append(...rows.map(({ label, percent, hits }) => line(label, `${oneDigit(percent)}% · ${hits} đòn`)));
      return block;
    }));
  };
  clear.onclick = () => { meter = newMeter(); draw(); clear.blur(); }; // Space strikes again instead of pressing the button
  draw();
  return v => { addHit(meter, { ...v, at: performance.now() }); draw(); };
}
