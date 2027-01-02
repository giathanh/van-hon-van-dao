// Which movement keys are held down. No Phaser or DOM at load time: test/held-keys.test.ts loads this file directly.

type KeyLike = { code: string; metaKey?: boolean };
type EventSource = Pick<EventTarget, 'addEventListener'>;

const ARROWS = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];
const MOVE_CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', ...ARROWS];
const META_CODES = ['MetaLeft', 'MetaRight'];

/**
 * Phaser's Key.isDown waits for a keyup that the browser does not always send: macOS drops it while Cmd is held,
 * and a native context menu swallows it. The hero then keeps walking until the same key is pressed again.
 * Keys are told apart by `code` (the physical key), because a Vietnamese input method can change `key` and `keyCode`
 * between the press and the release.
 */
export class HeldKeys {
  private held = new Set<string>();

  press(e: KeyLike) {
    if (META_CODES.includes(e.code)) this.clear();
    // With Cmd down the release would never arrive, and the combination is a browser shortcut anyway.
    else if (!e.metaKey && MOVE_CODES.includes(e.code)) this.held.add(e.code);
  }
  release(e: KeyLike) {
    if (META_CODES.includes(e.code)) this.clear();
    else this.held.delete(e.code);
  }
  clear() { this.held.clear(); }

  /** Direction on each axis: -1, 0 or 1. Up and left are negative. */
  axis() {
    const on = (code: string, arrow: string) => (this.held.has(code) || this.held.has(arrow) ? 1 : 0);
    return { x: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), y: on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp') };
  }

  /** Listens on `win`, and lets go of everything whenever the page may miss a keyup. */
  listen(win: EventSource, doc: EventSource) {
    win.addEventListener('keydown', event => {
      const e = event as KeyboardEvent;
      const target = e.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest?.('input,textarea,select,dialog')) return;
      if (ARROWS.includes(e.code)) {
        if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || target?.closest?.('#system,#chat,[role="tablist"],[popover]')) return;
        e.preventDefault();
      }
      this.press(e);
    });
    // Entering a text field or a tab list must also stop an already-held direction.
    doc.addEventListener('focusin', e => {
      if ((e.target as HTMLElement | null)?.closest?.('input,textarea,select,dialog,[contenteditable],#system,#chat,[role="tablist"],[popover]')) this.clear();
    });
    // Capture: a release counts even when something on the page stops the event.
    win.addEventListener('keyup', e => this.release(e as KeyboardEvent), true);
    const clear = () => this.clear();
    win.addEventListener('blur', clear);
    win.addEventListener('contextmenu', clear, true);
    doc.addEventListener('visibilitychange', clear);
    return this;
  }
}
