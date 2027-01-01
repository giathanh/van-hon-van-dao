// What the screen shows of a duel on Vấn Kiếm Đài: both health bars with the time between them, the countdown and the result. Rules: src/server/duel-rules.ts.
import './duel.css';
import type { DuelStatus, Ending, Outcome } from '../server/duel-rules';
import { viNumber } from '../server/vi-format';

const RESULT_MS = 7000, GO_MS = 900;
const TITLE: Record<Outcome, string> = { win: 'Bạn thắng', loss: 'Bạn thua', draw: 'Hòa' };
/** The result in words: who and why. */
export function resultText(outcome: Outcome, ending: Ending, foe: string): string {
  if (outcome === 'draw') return ending === 'down' ? `Bạn và ${foe} cùng hết máu` : ending === 'away' ? `Bạn và ${foe} cùng rời trận` : `Hết giờ, bạn và ${foe} còn máu bằng nhau`;
  const won = outcome === 'win';
  if (ending === 'down') return won ? `${foe} đã hết máu` : `Bạn hết máu trước ${foe}`;
  if (ending === 'away') return won ? `${foe} thoát game quá lâu` : 'Bạn thoát game quá lâu';
  return won ? `Hết giờ, bạn còn nhiều máu hơn ${foe}` : `Hết giờ, ${foe} còn nhiều máu hơn`;
}

type Body = { name: string; hp: number; maxHp: number };
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const put = (node: HTMLElement, text: string) => { if (node.textContent !== text) node.textContent = text; };

/** `signal` ends with the connection and takes everything off the screen. */
export function mountDuelHud(signal: AbortSignal) {
  const hud = document.getElementById('hud')!;
  const box = el('section', 'boss dau'), row = el('div', 'dau-hang'), clock = el('b', 'dau-gio'), note = el('p');
  box.id = 'dau'; box.hidden = true; box.setAttribute('aria-label', 'Trận đấu Vấn Kiếm Đài');
  const side = (className: string) => {
    const root = el('div', 'dau-ben dau-' + className), name = el('b', 'dau-ten'), bar = el('div', 'dau-mau'), fill = el('i'), hp = el('span');
    bar.append(fill, hp); root.append(name, bar);
    return { root, draw(b: Body) {
      put(name, b.name); put(hp, viNumber(Math.max(0, Math.ceil(b.hp))));
      fill.style.transform = `scaleX(${Math.max(0, Math.min(1, b.hp / b.maxHp))})`;
    } };
  };
  const mine = side('ta'), theirs = side('dich');
  row.append(mine.root, clock, theirs.root); box.append(row, note);
  const count = el('div', 'dau-dem'); count.hidden = true; count.setAttribute('aria-live', 'assertive');
  const card = el('div', 'dau-ket men'), title = el('b'), text = el('p'); card.hidden = true; card.setAttribute('role', 'status');
  card.append(title, text);
  hud.append(box, count, card);

  let status: Exclude<DuelStatus, { phase: 'over' }> | undefined, until = 0, goneAt = 0, startedAt = 0, hideResult = 0;
  let lastFoe: Body | undefined;
  const tick = () => {
    if (!status) return;
    const now = performance.now(), left = Math.max(0, until - now), ready = status.phase === 'ready';
    const seconds = Math.ceil(left / 1000);
    put(clock, ready ? '…' : String(seconds));
    clock.classList.toggle('gap', !ready && seconds <= 10);
    const away = status.awayMs === undefined ? '' : `Đối thủ mất kết nối, chờ thêm ${Math.ceil(Math.max(0, goneAt - now) / 1000)} giây`;
    note.hidden = !away && !ready; put(note, away || 'Chuẩn bị, chưa ra đòn được');
    const go = !ready && now - startedAt < GO_MS;
    count.hidden = !ready && !go; put(count, ready ? String(Math.max(1, seconds)) : 'Đấu!');
  };
  const timer = window.setInterval(tick, 100);
  signal.addEventListener('abort', () => { clearInterval(timer); clearTimeout(hideResult); for (const node of [box, count, card]) node.remove(); });
  return {
    receive(next: DuelStatus) {
      clearTimeout(hideResult);
      card.hidden = true;
      if (next.phase === 'over') {
        status = lastFoe = undefined; box.hidden = count.hidden = true;
        put(title, TITLE[next.outcome]); put(text, resultText(next.outcome, next.ending, next.foe));
        card.dataset.ket = next.outcome; card.hidden = false;
        hideResult = window.setTimeout(() => { card.hidden = true; }, RESULT_MS);
        return;
      }
      const now = performance.now();
      if (status?.phase === 'ready' && next.phase === 'fight') startedAt = now;
      status = next; until = now + next.ms; goneAt = now + (next.awayMs ?? 0);
      box.hidden = false;
      tick();
    },
    /** The session of the opponent, '' while there is none to draw. */
    get foeId() { return status?.foeId ?? ''; },
    /** Who left the room keeps the bar they left with. */
    draw(me: Body, foe: Body | undefined) {
      if (!status) return;
      lastFoe = foe ? { name: foe.name, hp: foe.hp, maxHp: foe.maxHp } : lastFoe ?? { name: status.foe, hp: 1, maxHp: 1 };
      mine.draw(me); theirs.draw(lastFoe);
    },
  };
}
