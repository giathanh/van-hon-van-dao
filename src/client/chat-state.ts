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
