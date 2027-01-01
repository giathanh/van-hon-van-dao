// Whether the chat frame is open, kept on the player's machine. Pure on purpose (no DOM at load time):
// test/chat-state.test.ts loads this file directly. Open is the default, so damaged or missing data means open.

export const CHAT_KEY = 'cuutieu-chat-open';

/** Only an explicit "0" hides the chat. */
export const readChatOpen = (raw: string | null | undefined): boolean => raw !== '0';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** A blocked or full storage (private mode, quota) must not break the HUD. */
export function loadChatOpen(store: Store | undefined): boolean {
  try { return readChatOpen(store?.getItem(CHAT_KEY)); } catch { return true; }
}
export function saveChatOpen(store: Store | undefined, open: boolean) {
  try { store?.setItem(CHAT_KEY, open ? '1' : '0'); } catch { /* the choice just lasts until the page closes */ }
}

/** An open chat nobody uses shrinks to its last lines after this long. */
export const CHAT_REST_MS = 8000;
/** How long the last lines of a resting chat stay on the map after a new one. */
export const CHAT_LINES_MS = 8000;

/** Never while someone writes, picks an emoji or holds the mouse over it. */
export const mayRest = (use: { focused: boolean; picking: boolean; hovered: boolean }) => !use.focused && !use.picking && !use.hovered;

/** The tab an arrow key, Home or End leads to, or undefined for any other key. */
export function nextTab(key: string, at: number, count: number): number | undefined {
  if (key === 'ArrowRight') return (at + 1) % count;
  if (key === 'ArrowLeft') return (at + count - 1) % count;
  return key === 'Home' ? 0 : key === 'End' ? count - 1 : undefined;
}

/** Where the emoji picker opens: right above the row that holds its button, or below it when that side has more room. Never over the row. */
export function placePicker(row: { right: number; top: number; bottom: number }, width: number, view: { width: number; height: number }) {
  const gap = 6, edge = 8, wanted = Math.min(230, view.height / 2);
  const above = row.top - gap - edge, below = view.height - row.bottom - gap - edge;
  const up = above >= wanted || above >= below;
  const height = Math.min(wanted, up ? above : below);
  return { left: Math.max(edge, Math.min(row.right, view.width - edge) - width), top: up ? row.top - gap - height : row.bottom + gap, height };
}

/** State belongs to one character and is never persisted. */
export class Conversations<T> {
  current = 'world';
  drafts = new Map<string, string>();
  unread = new Set<string>();
  lines = new Map<string, T[]>();

  select(key: string, draft: string) {
    this.drafts.set(this.current, draft);
    this.current = key;
    return this.drafts.get(key) ?? '';
  }

  append(key: string, row: T, visible: boolean) {
    const history = this.lines.get(key) ?? [];
    history.push(row);
    if (history.length > 60) history.shift();
    this.lines.set(key, history);
    if (!visible || (key !== this.current && key !== 'system')) this.unread.add(key);
  }

  read() {
    this.unread.delete(this.current);
    this.unread.delete('system');
  }

  /** Forgets rows that may not be shown any more. A conversation left empty, or closed for good, loses its unread mark. */
  prune(keepConversation: (key: string) => boolean, keepRow: (row: T) => boolean) {
    for (const [key, rows] of this.lines) {
      const closed = !keepConversation(key), kept = closed ? [] : rows.filter(keepRow);
      if (kept.length === rows.length) continue;
      this.lines.set(key, kept);
      if (!kept.length) this.unread.delete(key);
      if (closed) { this.lines.delete(key); this.drafts.delete(key); }
    }
  }

  clearGuild() {
    this.lines.delete('guild');
    this.unread.delete('guild');
    this.drafts.delete('guild');
  }

  reset() {
    this.lines.clear();
    this.unread.clear();
    this.drafts.clear();
    this.current = 'world';
  }
}
