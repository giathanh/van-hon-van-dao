// Where characters may walk: water, houses, trees and other standing things stop them, bridges carry them over water. Pure rules shared by both sides,
// so the client predicts exactly what the room decides. Positions are those of Player.x/y, the middle of a figure.
import { baseMap } from './farm-rules.js';
import { mapSize, VILLAGE_SPAWN, walkArea } from './map-size.js';
import { SCENERY, SOLID } from './scenery.js';
import { WATER_CELLS } from './water-map.js';

export type Point = { x: number; y: number };
const CELL = 10;
/** A figure is drawn 42 px above its feet, and it is the feet that get wet. */
const FEET = 42;
const STRIDE = 5; // shorter than a cell, so no step jumps over an obstacle
/** Straight on, else along the edge. None of them leads backwards, so nobody trembles in a corner. */
const TURNS = [0, Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3];

const MIN_RADIUS = 7.5; // reaches the middle of a cell wherever the ellipse lies
const SIDESTEPS = [4, 8, 12, -4, -8, -12]; // enough to get round the corner of a cell

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
function gridFor(name: string) {
  const { width, height } = mapSize(name), area = walkArea(name);
  const cols = width / CELL, rows = height / CELL;
  const start = name === 'village' ? VILLAGE_SPAWN : { x: 800, y: 620 };
  const inArea = ({ x, y }: Point): Point => ({ x: clamp(x, area.left, area.right), y: clamp(y, area.top, area.bottom) });
  const colOf = (x: number) => clamp(Math.floor(x / CELL), 0, cols - 1);
  const rowOf = (y: number) => clamp(Math.floor((y + FEET) / CELL), 0, rows - 1);
  const cellOf = (p: Point) => rowOf(p.y) * cols + colOf(p.x);
  const centreOf = (cell: number): Point => inArea({ x: (cell % cols + 0.5) * CELL, y: (Math.floor(cell / cols) + 0.5) * CELL - FEET });
  // One diagonal costs 7/5 of a straight step.
  const steps = [1, -1, cols, -cols].map(offset => ({ offset, side: 0, cost: 5 }));
  for (const side of [1, -1]) for (const vertical of [cols, -cols]) steps.push({ offset: vertical + side, side, cost: 7 });
  return { area, cols, rows, start, inArea, colOf, rowOf, cellOf, centreOf, steps };
}
type Grid = ReturnType<typeof gridFor>;
type Ground = Grid & { open: Uint8Array };
const standard = gridFor(''), village = gridFor('village');
const grounds = new Map<string, Ground>();
/** 1 for each cell under water or under the base of something that stands there. */
function closedCells(name: string, { cols, rows }: Grid): Uint8Array {
  const closed = new Uint8Array(cols * rows);
  if (Object.hasOwn(WATER_CELLS, name)) WATER_CELLS[name].forEach((row, r) => {
    for (let c = 0; c < cols; c++) if (parseInt(row[c >> 2], 16) & (8 >> (c & 3))) closed[r * cols + c] = 1;
  });
  for (const [art, x, foot, scale, mirrored] of SCENERY[name]) for (const [offset, half, depth, lift] of SOLID[art] ?? []) {
    const cx = x + (mirrored ? -offset : offset) * scale, front = foot - lift * scale, cy = front - depth / 2 * scale;
    const rx = Math.max(half * scale, MIN_RADIUS), ry = Math.max(depth / 2 * scale, MIN_RADIUS); // a thin post still fills a cell
    // Round at the back, straight at the front down to the foot line: whoever stands beside it is drawn in front of it, not behind the wall.
    for (let r = Math.max(0, Math.floor((cy - ry) / CELL)); r < Math.min(rows, front / CELL); r++)
      for (let c = Math.max(0, Math.floor((cx - rx) / CELL)); c <= Math.min(cols - 1, (cx + rx) / CELL); c++)
        if (((c + 0.5) * CELL - cx) ** 2 / rx ** 2 + Math.min(0, (r + 0.5) * CELL - cy) ** 2 / ry ** 2 <= 1) closed[r * cols + c] = 1;
  }
  return closed;
}
/** 1 for each cell that can be reached on foot. Banks that no bridge leads to and gaps nobody fits into count as closed. Undefined for unknown maps. */
function groundOf(map: string): Ground | undefined {
  const name = map.startsWith('bicanh:') ? 'bicanh' : baseMap(map); // every secret realm looks the same
  const known = grounds.get(name); if (known) return known;
  if (!Object.hasOwn(SCENERY, name)) return undefined;
  const grid = name === 'village' ? village : standard;
  const { cols, area, colOf, rowOf } = grid;
  const closed = closedCells(name, grid), open = new Uint8Array(closed.length), queue = [grid.cellOf(grid.start)];
  const left = colOf(area.left), right = colOf(area.right), top = rowOf(area.top), bottom = rowOf(area.bottom);
  open[queue[0]] = 1;
  for (const cell of queue) for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const c = cell % cols + dc, r = Math.floor(cell / cols) + dr, next = r * cols + c;
    if (c < left || c > right || r < top || r > bottom || open[next] || closed[next]) continue;
    open[next] = 1; queue.push(next);
  }
  const ground = { ...grid, open };
  grounds.set(name, ground);
  return ground;
}

export function canStand(map: string, p: Point) {
  const g = groundOf(map);
  if (!g) return true;
  const { left, right, top, bottom } = g.area;
  return p.x >= left && p.x <= right && p.y >= top && p.y <= bottom && g.open[g.cellOf(p)] === 1;
}

/** The point itself when somebody can stand there, otherwise the closest one where that is so. */
export function nearestGround(map: string, p: Point): Point {
  const g = groundOf(map);
  if (!g) return standard.inArea(p);
  const { open, cols, rows, inArea } = g, at = inArea(p);
  if (open[g.cellOf(at)]) return at;

  // Search outwards from a blocked click instead of scanning the entire town.
  const cx = g.colOf(at.x), cy = g.rowOf(at.y);
  let best = Infinity, found = g.start;
  function consider(c: number, r: number) {
    if (c < 0 || c >= cols || r < 0 || r >= rows || !open[r * cols + c]) return;
    const x = c * CELL, y = r * CELL - FEET;
    const near = inArea({ x: clamp(at.x, x + 1, x + CELL - 1), y: clamp(at.y, y + 1, y + CELL - 1) });
    const d = Math.hypot(near.x - at.x, near.y - at.y);
    if (d < best) { best = d; found = near; }
  }
  for (let i = 1; i < Math.max(cols, rows); i++) {
    for (let c = cx - i; c <= cx + i; c++) { consider(c, cy - i); consider(c, cy + i); }
    for (let r = cy - i + 1; r < cy + i; r++) { consider(cx - i, r); consider(cx + i, r); }
    if (best <= i * CELL) break; // all remaining cells are at least this far away
  }
  return found;
}

/** Walks up to `reach` px towards `to`, along the edge of what is in the way, and stops where it cannot get closer. */
export function walk(map: string, from: Point, to: Point, reach: number): Point {
  const grid = groundOf(map), open = grid?.open;
  const { inArea, cellOf } = grid ?? standard, goal = inArea(to);
  let at = nearestGround(map, from), left = reach;
  while (left > 0) {
    const dx = goal.x - at.x, dy = goal.y - at.y, d = Math.hypot(dx, dy);
    if (d < 1e-6) break;
    const step = open ? Math.min(STRIDE, left, d) : Math.min(left, d);
    let next: Point | undefined;
    for (const turn of TURNS) {
      const cos = Math.cos(turn), sin = Math.sin(turn), k = step / d * cos;
      const p = inArea({ x: at.x + (dx * cos - dy * sin) * k, y: at.y + (dx * sin + dy * cos) * k });
      if (!open || open[cellOf(p)]) { next = p; break; }
    }
    for (const side of next || !open ? [] : SIDESTEPS) { // facing the corner of a cell: go sideways if the way is free just beyond it
      const ux = dx / d, uy = dy / d, beside = { x: at.x - uy * side, y: at.y + ux * side };
      if (!open![cellOf(beside)] || !open![cellOf({ x: beside.x + ux * STRIDE, y: beside.y + uy * STRIDE })]) continue;
      const k = Math.sign(side) * Math.min(step, Math.abs(side)), p = inArea({ x: at.x - uy * k, y: at.y + ux * k });
      if (open![cellOf(p)]) { next = p; break; }
    }
    if (!next) break;
    at = next; left -= step;
  }
  return at;
}

function isStraight({ open, cellOf }: Ground, a: Point, b: Point) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (STRIDE - 1));
  for (let i = 1; i <= steps; i++) if (!open[cellOf({ x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps })]) return false;
  return true;
}

// A reverse Dijkstra search serves successive frames headed towards the same goal.
// Stop once it reaches the player, retaining the frontier in case they move farther away.
function search(grid: Ground, goal: number) {
  const far = new Int32Array(grid.open.length).fill(0x7fffffff), next = new Uint32Array(grid.open.length);
  const buckets: number[][] = [[goal]];
  far[goal] = 0;
  return { grid, goal, far, next, buckets, distance: 0 };
}
let field: ReturnType<typeof search> | undefined;
function route(grid: Ground, from: number, goal: number, limit: number) {
  if (field?.grid !== grid || field.goal !== goal) field = search(grid, goal);
  const { buckets, far, next } = field, { open, steps } = grid;
  while (field.distance < far[from] && field.distance < buckets.length && field.distance <= limit) {
    const d = field.distance++;
    for (const cell of buckets[d] ?? []) {
      if (far[cell] !== d) continue;
      for (const { offset, side, cost } of steps) {
        const neighbour = cell + offset;
        if (!open[neighbour] || d + cost >= far[neighbour]) continue;
        // A diagonal needs both adjacent cells, so no path cuts a corner.
        if (side && (!open[cell + side] || !open[neighbour - side])) continue;
        far[neighbour] = d + cost;
        next[neighbour] = cell;
        (buckets[d + cost] ??= []).push(neighbour);
      }
    }
  }
  return next;
}

/** Where to head now to end up at `to`: the goal itself when the way is free, otherwise the next corner of the shortest way round.
 *  A way round longer than `limit` px is not searched for: the answer is then the goal itself. */
export function headFor(map: string, from: Point, to: Point, limit = Infinity): Point {
  const grid = groundOf(map); if (!grid) return to;
  const { cellOf, centreOf } = grid;
  const goal = nearestGround(map, to), at = nearestGround(map, from);
  if (isStraight(grid, at, goal)) return goal;
  const start = cellOf(at), next = route(grid, start, cellOf(goal), limit / CELL * 5);
  let aim = goal;
  for (let cell = next[start]; cell; cell = next[cell]) {
    const p = centreOf(cell);
    if (cell !== next[start] && !isStraight(grid, at, p)) break;
    aim = p;
  }
  return aim;
}

/** Whether the straight line from a standable point is free: checks every cell it crosses, including both sides of a diagonal corner.
 *  A map without terrain has no obstacles, as in walk(). */
export function clearStep(map: string, from: Point, to: Point): boolean {
  const grid = groundOf(map);
  if (!grid) return true;
  if (!canStand(map, to)) return false;
  const { cols, open, cellOf } = grid;
  let cell = cellOf(from);
  const end = cellOf(to);
  const dx = to.x - from.x, dy = to.y - from.y;
  const sx = Math.sign(dx), sy = Math.sign(dy);
  let x = dx ? ((cell % cols + (dx > 0 ? 1 : 0)) * CELL - from.x) / dx : Infinity;
  let y = dy ? ((Math.floor(cell / cols) + (dy > 0 ? 1 : 0)) * CELL - from.y - FEET) / dy : Infinity;
  while (cell !== end) {
    const horizontal = cell % cols !== end % cols;
    const vertical = Math.floor(cell / cols) !== Math.floor(end / cols);
    if (horizontal && vertical && x === y && (!open[cell + sx] || !open[cell + sy * cols])) return false;
    if (!vertical || (horizontal && x <= y)) { cell += sx; x += CELL / Math.abs(dx); }
    else { cell += sy * cols; y += CELL / Math.abs(dy); }
    if (!open[cell]) return false;
  }
  return true;
}
