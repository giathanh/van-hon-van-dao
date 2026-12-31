// Geometry and lifetime of streamed map backgrounds. No Phaser dependency.
export const TILE_SIZE = 1024;
type Size = { width: number; height: number };
type Point = { x: number; y: number };
export type GroundTile = Point & { key: string; visible: boolean };
/** Tile numbers along one axis: `first` to `last` are on screen, `from` to `to` adds the ring around them. */
type Span = { first: number; last: number; from: number; to: number };
export type GroundWindow = { x: Span; y: Span };

/** Clamp the viewport, not just its centre. At the map edges the camera stops following the player. */
export function groundWindow(size: Size, camera: Size & { zoom: number }, centre: Point): GroundWindow {
  const span = (position: number, length: number, view: number): Span => {
    const start = Math.max(0, Math.min(length - view, position - view / 2));
    const first = Math.floor(start / TILE_SIZE), last = Math.ceil(Math.min(length, start + view) / TILE_SIZE) - 1;
    return { first, last, from: Math.max(0, first - 1), to: Math.min(Math.ceil(length / TILE_SIZE) - 1, last + 1) };
  };
  return { x: span(centre.x, size.width, camera.width / camera.zoom), y: span(centre.y, size.height, camera.height / camera.zoom) };
}

/** The tiles of a window, those on screen first. */
export function tilesIn(map: string, { x, y }: GroundWindow): GroundTile[] {
  const tiles: GroundTile[] = [];
  for (let row = y.from; row <= y.to; row++) for (let col = x.from; col <= x.to; col++) {
    const visible = col >= x.first && col <= x.last && row >= y.first && row <= y.last;
    tiles.push({ key: `${map}/${col}-${row}`, x: col * TILE_SIZE, y: row * TILE_SIZE, visible });
  }
  return tiles.sort((a, b) => Number(b.visible) - Number(a.visible));
}

type Picture = Pick<HTMLImageElement, 'decode' | 'removeAttribute' | 'fetchPriority'>;
type Entry<P> = { image: P; release?: () => void; timer?: ReturnType<typeof setTimeout> };
type Backend<P> = {
  /** Starts the download. */
  open: (tile: GroundTile) => P;
  /** Draws a decoded tile and returns what takes it away again. */
  show: (tile: GroundTile, image: P) => () => void;
};

/** Owns downloads as well as their textures. A late answer must match the exact request, even on a return trip. */
export class GroundTiles<P extends Picture = HTMLImageElement> {
  private backend: Backend<P>;
  private entries = new Map<string, Entry<P>>();
  private visible: GroundTile[] = [];
  private at = '';
  constructor(backend: Backend<P>) { this.backend = backend; }

  /** 1 for each tile on screen that is drawn, 0 for one still on its way. The ring does not count. */
  get parts() { return this.visible.map(t => this.entries.get(t.key)?.release ? 1 : 0); }
  get ready() { return this.visible.every(t => this.entries.get(t.key)?.release); }

  /** Keeps the tiles around `centre`. Runs every frame, so it does nothing until the camera reaches other tiles. */
  follow(map: string, size: Size, camera: Size & { zoom: number }, centre: Point) {
    const view = groundWindow(size, camera, centre), { x, y } = view;
    const at = `${map} ${x.first} ${x.last} ${y.first} ${y.last}`;
    if (at === this.at) return;
    this.at = at;
    this.sync(tilesIn(map, view));
  }
  clear() { this.at = ''; this.sync([]); }

  private sync(tiles: GroundTile[]) {
    this.visible = tiles.filter(t => t.visible);
    const keep = new Set(tiles.map(t => t.key));
    for (const [key, entry] of this.entries) if (!keep.has(key)) {
      this.entries.delete(key);
      clearTimeout(entry.timer);
      if (entry.release) entry.release();
      else entry.image.removeAttribute('src'); // stops the download
    }
    for (const tile of tiles) {
      const current = this.entries.get(tile.key);
      if (!current) this.request(tile, 0);
      else if (tile.visible && !current.release) current.image.fetchPriority = 'high';
    }
  }

  private request(tile: GroundTile, failures: number) {
    const image = this.backend.open(tile), entry: Entry<P> = { image };
    this.entries.set(tile.key, entry);
    const wanted = () => this.entries.get(tile.key) === entry;
    // Decoded off the main thread first: a tile that arrives while running must not stall the frame that draws it.
    image.decode().then(() => {
      if (wanted()) entry.release = this.backend.show(tile, image);
    }, () => {
      if (!wanted()) return;
      entry.timer = setTimeout(() => { if (wanted()) this.request(tile, failures + 1); }, Math.min(8000, 500 * 2 ** failures));
    });
  }
}
