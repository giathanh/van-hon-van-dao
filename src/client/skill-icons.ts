// The skill icons: one sheet built by design/giao-dien.py, a row per weapon and a last row for the artifact and the pill.
import sheet from './giao-dien/chieu.webp';
import sigil from './chieu/sigil.webp';

export const WEAPON_ROWS = ['Kiếm', 'Đao', 'Thương', 'Trượng', 'Quyền', 'Cung', 'Quạt', 'Bút'];
const COLUMNS = ['normal', 'q', 'w', 'e', 'r'], ROWS = WEAPON_ROWS.length + 1;

/** Shows the icon of `action` as the background of `node`. */
export function paintIcon(node: HTMLElement, action: string, weapon: string) {
  if (action === 'domain') {
    node.style.background = `url(${sigil}) center / cover no-repeat, radial-gradient(#6c53b6, #261b54)`;
    return;
  }
  const own = COLUMNS.indexOf(action), column = own >= 0 ? own : action === 'pill' ? 1 : 0, row = own >= 0 ? Math.max(0, WEAPON_ROWS.indexOf(weapon)) : ROWS - 1;
  node.style.background = `url(${sheet}) ${column / (COLUMNS.length - 1) * 100}% ${row / (ROWS - 1) * 100}% / ${COLUMNS.length * 100}% ${ROWS * 100}%`;
}
