// The menu of another player: whom a press hits, when a press is a tap, what the menu offers and where it stands.
// No Phaser or DOM at load time: test/player-menu.test.ts loads this file directly.

type Point = { x: number; y: number };
/** A figure on the map: its centre, and how far a mount or wings lift it off the ground. */
export type Figure = { id: string; x: number; y: number; lift?: number };

const HALF_WIDTH = 24, HEAD = 52, FEET = 46; // from the centre of a figure: its name tag is part of it
const FINGER_PX = 18; // a finger gets at least this much to each side, on the page

/** Everyone under the press, the one drawn in front first. `scale` is page pixels per map pixel. */
export function figuresAt(at: Point, figures: Iterable<Figure>, scale: number, finger = false): string[] {
  const half = finger ? Math.max(HALF_WIDTH, FINGER_PX / scale) : HALF_WIDTH;
  return [...figures]
    .filter(f => Math.abs(at.x - f.x) <= half && at.y >= f.y - HEAD - (f.lift ?? 0) && at.y <= f.y + FEET)
    .sort((a, b) => b.y - a.y || (a.id < b.id ? -1 : 1)).map(f => f.id);
}

type Touch = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>;
/** A press that began on somebody. It opens the menu when it ends in place; a finger that drags or stays goes on steering. */
export class PlayerPress {
  static readonly SLIP_PX = 12; static readonly HOLD_MS = 500;
  private held?: { id: number; from: Point; ids: string[]; until: number };

  down(e: Touch, ids: string[], now: number) {
    this.held = ids.length ? { id: e.pointerId, from: { x: e.clientX, y: e.clientY }, ids, until: now + PlayerPress.HOLD_MS } : undefined;
  }
  move(e: Touch) {
    const h = this.held;
    if (h?.id === e.pointerId && Math.hypot(e.clientX - h.from.x, e.clientY - h.from.y) > PlayerPress.SLIP_PX) this.held = undefined;
  }
  /** Those who were under the press when it began, because they may have walked on since. */
  up(e: Pick<Touch, 'pointerId'>): string[] | undefined {
    const h = this.held; if (h?.id !== e.pointerId) return undefined;
    this.held = undefined;
    return h.ids;
  }
  drop() { this.held = undefined; }
  /** True while the press may still become a tap, so the held finger must not steer yet. */
  waits(now: number) { return !!this.held && now < this.held.until; }
}

export type MenuAction = 'info' | 'friend' | 'party' | 'duel' | 'trade' | 'chat' | 'mail' | 'report';
export type MenuItem = { action: MenuAction; label: string; off?: boolean };
type Person = { guest: boolean; partyId: string };

/** `note` says why the rest is missing: a guest has no character that others could write to, invite or trade with. */
export function menuFor(me: Person, other: Person, friend: boolean): { items: MenuItem[]; note?: string } {
  const info: MenuItem = { action: 'info', label: 'Xem thông tin' };
  if (me.guest) return { items: [info], note: 'Hãy đăng nhập và tạo nhân vật để kết bạn, lập đội và giao dịch.' };
  if (other.guest) return { items: [info], note: 'Người này đang chơi thử, chưa có nhân vật.' };
  return { items: [
    info,
    friend ? { action: 'friend', label: 'Đã là bạn', off: true } : { action: 'friend', label: 'Kết bạn' },
    other.partyId ? { action: 'party', label: other.partyId === me.partyId ? 'Cùng đội' : 'Đã có đội', off: true }
      : { action: 'party', label: me.partyId ? 'Mời vào đội' : 'Lập đội và mời' },
    { action: 'duel', label: 'Thách đấu' },
    { action: 'trade', label: 'Giao dịch' },
    friend ? { action: 'chat', label: 'Nhắn tin' } : { action: 'mail', label: 'Gửi thư' }, // private chat is for friends only
    { action: 'report', label: 'Chặn, báo cáo' },
  ] };
}

/** Beside the press, inside the window and above `floor`, the upper edge of the skill bar. */
export function placeMenu(at: Point, size: { width: number; height: number }, view: { width: number; floor: number }) {
  const EDGE = 8, GAP = 18, right = at.x + GAP;
  const left = right + size.width <= view.width - EDGE ? right : at.x - GAP - size.width;
  return {
    left: Math.max(EDGE, Math.min(left, view.width - EDGE - size.width)),
    top: Math.max(EDGE, Math.min(at.y - size.height / 2, view.floor - EDGE - size.height)),
  };
}
