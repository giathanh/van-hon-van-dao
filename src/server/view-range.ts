// Who is near enough to be sent to a player. Pure on purpose: no Colyseus and no room, see test/view-range.test.ts.

/** Mirrors MAX_VIEW_W, VIEW_H and the smallest zoom of ZOOM_LEVELS in src/client/view.ts, which the server build cannot import.
 *  test/view-range.test.ts fails when the two drift apart. */
const VIEW = { width: 1920, height: 800, minZoom: 0.85 };
/** The most of the world any window can show, in map pixels. Fixed: a client never tells the server how far it sees. */
export const SCREEN = { width: Math.ceil(VIEW.width / VIEW.minZoom), height: Math.ceil(VIEW.height / VIEW.minZoom) };
/** Distances from the player in screens, on each axis. The camera stops at the edge of the map, so somebody in a corner sees a whole
 *  screen to one side: SHOW_AT must stay above 1. The gap up to HIDE_AT keeps whoever stands at the edge from flickering. */
export const SHOW_AT = 1.5, HIDE_AT = 1.8;
const CELL = 1024;

export type Spot = { map: string; x: number; y: number; partyId?: string };

/** Whether `e` is close enough to `me`. Who is `known` already stays until farther away. Maps are not compared. */
export function inRange(me: { x: number; y: number }, e: { x: number; y: number }, known: boolean): boolean {
  const screens = known ? HIDE_AT : SHOW_AT;
  return Math.abs(e.x - me.x) < SCREEN.width * screens && Math.abs(e.y - me.y) < SCREEN.height * screens;
}

type Placed = { map: string; x: number; y: number; partyId: string; cell: number; turn: number };
const column = (v: number) => Math.floor(v / CELL);
const cellKey = (cx: number, cy: number) => cx * 4096 + cy;

/** Everybody by map and square cell, so that a player is compared with the cells around them and not with the whole room. */
export class NearGrid<T extends Spot> {
  private placed = new Map<T, Placed>();
  private maps = new Map<string, Map<number, Set<T>>>();
  private parties = new Map<string, Set<T>>();
  private stirredMaps = new Set<string>();
  private turn = 0;

  /** Takes in where everybody is now. Whoever is in none of the lists any more is forgotten. */
  sync(...lists: { forEach(visit: (e: T) => void): void }[]) {
    const turn = ++this.turn;
    this.parties.clear();
    const visit = (e: T) => {
      const partyId = e.partyId ?? '';
      if (partyId) {
        const party = this.parties.get(partyId);
        if (party) party.add(e); else this.parties.set(partyId, new Set([e]));
      }
      const last = this.placed.get(e);
      if (last && last.map === e.map && last.x === e.x && last.y === e.y && last.partyId === partyId) { last.turn = turn; return; }
      const cell = cellKey(column(e.x), column(e.y));
      this.stirredMaps.add(e.map);
      if (last && (last.map !== e.map || last.cell !== cell)) { this.stirredMaps.add(last.map); this.lift(e, last); }
      if (!last || last.map !== e.map || last.cell !== cell) this.drop(e, cell);
      this.placed.set(e, { map: e.map, x: e.x, y: e.y, partyId, cell, turn });
    };
    for (const list of lists) list.forEach(e => visit(e));
    for (const [e, last] of this.placed) {
      if (last.turn === turn) continue;
      this.stirredMaps.add(last.map); this.lift(e, last); this.placed.delete(e);
    }
  }
  /** Whether anybody on this map came, left, moved or changed party since settle(). */
  stirred(map: string) { return this.stirredMaps.has(map); }
  settle() { this.stirredMaps.clear(); }

  /** Brings `seen` (what `me` is being sent, without `me`) up to date and reports each difference once.
   *  Party members and `landmark` are seen from anywhere on the map. */
  update(me: T, seen: Set<T>, landmark: T | undefined, show: (e: T) => void, hide: (e: T) => void) {
    const always = (e: T) => e === landmark || (!!me.partyId && e.partyId === me.partyId);
    for (const e of seen) {
      if (!this.placed.has(e)) seen.delete(e); // deleted from the state, which already takes it away from every client
      else if (e.map !== me.map || !(always(e) || inRange(me, e, true))) { seen.delete(e); hide(e); }
    }
    const add = (e: T) => { if (e !== me && e.map === me.map && !seen.has(e)) { seen.add(e); show(e); } };
    if (landmark && this.placed.has(landmark)) add(landmark);
    if (me.partyId) this.parties.get(me.partyId)?.forEach(add);
    const cells = this.maps.get(me.map); if (!cells) return;
    const w = SCREEN.width * SHOW_AT, h = SCREEN.height * SHOW_AT;
    for (let cx = column(me.x - w); cx <= column(me.x + w); cx++) for (let cy = column(me.y - h); cy <= column(me.y + h); cy++)
      cells.get(cellKey(cx, cy))?.forEach(e => { if (inRange(me, e, false)) add(e); });
  }

  private drop(e: T, cell: number) {
    let cells = this.maps.get(e.map);
    if (!cells) this.maps.set(e.map, cells = new Map());
    const there = cells.get(cell);
    if (there) there.add(e); else cells.set(cell, new Set([e]));
  }
  private lift(e: T, { map, cell }: Placed) {
    const cells = this.maps.get(map), there = cells?.get(cell); if (!cells || !there) return;
    there.delete(e);
    if (!there.size) cells.delete(cell);
    if (!cells.size) this.maps.delete(map); // secret realms and farms come and go
  }
}
