// Central texture store ("kho hình"): chooses the source (atlas, single file, or sewn fashion frame),
// queues loads and notifies waiters, discards late arrivals after leaving a map, refuses to free
// textures still shown on screen, and applies texture + origin + scale in one place.
// Pure TypeScript (no runtime imports) so both Vite and node --test can load it directly.

const isSpells = (group: string) => group.startsWith('chieu-');

/**
 * Which atlas made the texture of each sprite key.
 * A key belongs to one atlas. A map atlas never takes a key a shared atlas holds, whichever page arrives first,
 * so leaving a map can never destroy (or hide) a texture that a shared atlas serves.
 */
export class Claims {
  private by = new Map<string, string>(); // sprite key -> atlas that made its texture
  private made = new Map<string, string[]>(); // installed atlas -> texture keys it made
  private isMap: (group: string) => boolean;
  private sharedOf: (key: string) => string | undefined;
  constructor(isMap: (group: string) => boolean, sharedOf: (key: string) => string | undefined) { this.isMap = isMap; this.sharedOf = sharedOf; }

  /** Installed atlases. */
  groups() { return [...this.made.keys()]; }
  ownerOf(key: string) { return this.by.get(key); }

  /** Marks `group` installed and returns the [sprite key, texture key] pairs it must cut. `exists`: is that texture key taken already. */
  install(group: string, keys: string[], exists: (texKey: string) => boolean): [string, string][] {
    if (this.made.has(group)) return [];
    const out: [string, string][] = [];
    for (const key of keys) {
      if (this.isMap(group) && this.sharedOf(key) !== undefined) continue; // the shared atlas serves it
      const owner = this.by.get(key);
      if (owner !== undefined && owner !== group) continue; // another atlas already made it: no second copy
      const texKey = exists(key) ? key + '~hd' : key;
      if (exists(texKey)) continue; // made elsewhere (a single file): not ours to claim or destroy
      this.by.set(key, group); out.push([key, texKey]);
    }
    this.made.set(group, out.map(([, texKey]) => texKey));
    return out;
  }

  /** Forgets everything `group` made and returns its texture keys, for the caller to destroy. */
  release(group: string): string[] {
    for (const [key, owner] of [...this.by]) if (owner === group) this.by.delete(key);
    const lost = this.made.get(group) ?? [];
    this.made.delete(group);
    return lost;
  }
}

export interface ImageLike {
  active: boolean;
  readonly texture: { key: string };
  readonly originY: number;
  readonly scaleX: number;
  readonly height: number;
  setTexture(key: string): unknown;
  setOrigin(x: number, y?: number): unknown;
  setScale(x: number, y?: number): unknown;
  getData(key: string): unknown;
  setData(key: string, value: unknown): unknown;
}

export interface AtlasProvider {
  has(group: string): boolean;
  groupOf(key: string, currentMap: string): string | undefined;
  wanted(group: string, currentMap: string): boolean;
  isMap(group: string): boolean;
  sharedOf(key: string): string | undefined;
  pages(group: string): [string, string][];
  frames(group: string): string[];
  cut(group: string, made: [string, string][]): void;
  dropGroup(group: string, texKeys: string[]): void;
}

export interface TextureBackend {
  exists(texKey: string): boolean;
  remove(texKey: string): void;
  isLoading(): boolean;
  startLoad(): void;
  loadImage(texKey: string, url: string): void;
  sew(key: string): Promise<void>;
  isShown(texKey: string): boolean;
  urlOf(key: string): string;
  /** Whether urlOf(key) leads to a file. Left out: always. */
  hasFile?(key: string): boolean;
}

export type StoreOptions = {
  proceduralOnly?: Iterable<string>;
  failed?: Iterable<string>;
  villageGround?: Iterable<string>;
  originY?: (key: string, height: number) => number;
  atlasOfMap?: (map: string) => string;
  dressedOf?: (key: string) => { code: string } | undefined;
};

export class TextureStore {
  map = '';
  private resolved = new Map<string, string>();
  private failed: Set<string>;
  private callbacks = new Map<string, ((texKey: string) => void)[]>();
  private inflight = new Map<string, { key: string; group?: string }>(); // texKey -> sprite key + atlas group at request time
  private loadingPages = new Map<string, string>(); // pageKey -> atlas group
  private brokenAtlases = new Set<string>();
  private unsewn = new Set<string>();
  private proceduralOnly: Set<string>;
  private villageGround: Set<string>;
  private originY: (key: string, height: number) => number;
  private atlasOfMap: (map: string) => string;
  private dressedOf: (key: string) => { code: string } | undefined;
  private claims: Claims;
  private atlases: AtlasProvider;
  private backend: TextureBackend;

  constructor(atlases: AtlasProvider, backend: TextureBackend, options: StoreOptions = {}) {
    this.atlases = atlases;
    this.backend = backend;
    this.proceduralOnly = new Set(options.proceduralOnly);
    this.failed = new Set(options.failed);
    this.villageGround = new Set(options.villageGround);
    this.originY = options.originY ?? (() => 0.5);
    this.atlasOfMap = options.atlasOfMap ?? (m => m);
    this.dressedOf = options.dressedOf ?? (() => undefined);
    this.claims = new Claims(group => atlases.isMap(group), key => atlases.sharedOf(key));
  }

  get(key: string): string | undefined { return this.resolved.get(key); }
  has(key: string): boolean { return this.resolved.has(key); }
  hasFailed(key: string): boolean { return this.failed.has(key); }
  hasOrFailed(key: string): boolean { return this.resolved.has(key) || this.failed.has(key); }
  isProceduralOnly(key: string): boolean { return this.proceduralOnly.has(key); }
  isAtlasBroken(group: string): boolean { return this.brokenAtlases.has(group); }
  private arrived(group: string): boolean { return this.atlases.pages(group).every(([page]) => this.backend.exists(page)); }

  /** Queues the pages of an initial atlas during scene preload() without starting the loader early. */
  preload(group: string) {
    if (!this.atlases.has(group)) return;
    for (const [page, url] of this.atlases.pages(group)) {
      if (!this.backend.exists(page) && !this.loadingPages.has(page)) {
        this.loadingPages.set(page, group);
        this.backend.loadImage(page, url);
      }
    }
  }

  /** Requests `key` if not yet loaded, calling `cb(texKey)` once ready (or with `key` on failure/procedural). */
  ensure(key: string, cb?: (texKey: string) => void) {
    const done = this.resolved.get(key);
    if (done) { cb?.(done); return; }
    if (this.failed.has(key) || this.proceduralOnly.has(key)) { cb?.(key); return; }
    const cbs = this.callbacks.get(key);
    if (cbs) { if (cb) cbs.push(cb); return; }
    this.callbacks.set(key, cb ? [cb] : []);
    const dressed = this.dressedOf(key);
    if (dressed) { this.unsewn.delete(dressed.code); this.sew(key); return; }
    this.flush();
  }

  /** Sets `key` on `img` with the canonical origin and scale, waiting lazily if not ready yet. */
  apply(img: ImageLike, key: string, scale?: number) {
    img.setData('wantKey', key);
    const ready = this.resolved.get(key);
    if (ready) { this.place(img, ready, key, scale); return; }
    if (this.failed.has(key) || this.proceduralOnly.has(key)) {
      if (this.backend.exists(key)) this.place(img, key, key, scale);
      return;
    }
    this.ensure(key, texKey => {
      if (img.active && img.getData('wantKey') === key && !this.failed.has(key)) this.place(img, texKey, key, scale);
    });
  }

  /** Single place that applies texture, figure originY and scale; skips redundant updates for the same frame. */
  private place(img: ImageLike, texKey: string, key: string, scale?: number) {
    const at = img.getData('placed') as { ready: string; oy: number; scale?: number } | undefined;
    if (at && at.ready === texKey && at.scale === scale && img.texture.key === texKey && img.originY === at.oy && (!scale || img.scaleX === scale)) return;
    img.setTexture(texKey);
    img.setOrigin(0.5, this.originY(key, img.height));
    if (scale) img.setScale(scale);
    img.setData('placed', { ready: texKey, oy: img.originY, scale });
  }

  private sew(key: string) {
    this.backend.sew(key).then(() => {
      const dressed = this.dressedOf(key);
      if (dressed && this.unsewn.has(dressed.code)) {
        this.backend.remove(key);
        this.callbacks.delete(key);
        return;
      }
      this.resolved.set(key, key);
      this.notify(key, key);
    }).catch(() => {
      this.failed.add(key);
      this.notify(key, key);
    });
  }

  /** Drops the dressed frames of `code` when nobody wears it and none of its frames are still drawn on screen. */
  unsew(code: string, isWornByAnyone: boolean): boolean {
    if (!code || isWornByAnyone) return true;
    this.unsewn.add(code);
    const keys = [...this.resolved.keys()].filter(key => this.dressedOf(key)?.code === code);
    if (keys.some(key => this.backend.isShown(this.resolved.get(key)!))) return false;
    for (const key of keys) {
      const texKey = this.resolved.get(key)!;
      this.resolved.delete(key);
      this.backend.remove(texKey);
    }
    return true;
  }

  /** Releases a single resolved texture if nothing on screen is currently drawing it. */
  release(key: string): boolean {
    const texKey = this.resolved.get(key);
    this.callbacks.delete(key);
    if (!texKey) return true;
    if (this.backend.isShown(texKey)) return false;
    this.resolved.delete(key);
    this.backend.remove(texKey);
    return true;
  }

  /** Flushes queued requests into the loader (atlas pages first, then single files). */
  flush() {
    if (this.backend.isLoading()) return;
    const own = this.map;
    let added = !!own && this.atlases.has(own) && !this.brokenAtlases.has(own) && !this.arrived(own) && this.loadAtlas(own);
    for (const key of [...this.callbacks.keys()]) {
      if (this.dressedOf(key)) continue;
      if (this.resolved.has(key) || this.failed.has(key)) continue;
      const group = this.atlases.groupOf(key, this.map);
      if (group && !this.brokenAtlases.has(group)) {
        if (this.arrived(group)) {
          this.openAtlas(group);
          if (this.resolved.has(key)) continue;
        } else {
          if (this.loadAtlas(group)) added = true;
          continue;
        }
      }
      if (this.isInflight(key)) continue;
      const texKey = this.backend.exists(key) ? key + '~hd' : key;
      if (this.backend.exists(texKey)) {
        this.resolved.set(key, texKey);
        this.notify(key, texKey);
        continue;
      }
      if (this.backend.hasFile?.(key) === false) { // only an atlas holds it
        if (group) { this.failed.add(key); this.notify(key, key); } // and that one is broken
        continue; // else the atlas of another map: it waits until we are there
      }
      this.inflight.set(texKey, { key, group });
      this.backend.loadImage(texKey, this.backend.urlOf(key));
      added = true;
    }
    if (added) this.backend.startLoad();
  }

  private isInflight(key: string): boolean {
    for (const entry of this.inflight.values()) if (entry.key === key) return true;
    return false;
  }

  private loadAtlas(group: string): boolean {
    let added = false;
    for (const [page, url] of this.atlases.pages(group)) {
      if (!this.backend.exists(page) && !this.loadingPages.has(page)) {
        this.loadingPages.set(page, group);
        this.backend.loadImage(page, url);
        added = true;
      }
    }
    return added;
  }

  openAtlas(group: string) {
    if (!this.atlases.has(group)) return;
    const made = this.claims.install(group, this.atlases.frames(group), texKey => this.backend.exists(texKey));
    if (made.length) this.atlases.cut(group, made);
    for (const [key, texKey] of made) {
      this.resolved.set(key, texKey);
      this.notify(key, texKey);
    }
  }

  onFileLoaded(fileKey: string) {
    const pageGroup = this.loadingPages.get(fileKey);
    if (pageGroup) {
      this.loadingPages.delete(fileKey);
      if (!this.atlases.wanted(pageGroup, this.map)) {
        this.backend.remove(fileKey);
      } else if (this.arrived(pageGroup)) {
        this.openAtlas(pageGroup);
      }
      return;
    }
    const entry = this.inflight.get(fileKey);
    if (entry) {
      this.inflight.delete(fileKey);
      const { key, group } = entry;
      const staleVillage = this.villageGround.has(key) && this.map !== 'village';
      const staleMap = !!group && this.atlases.isMap(group) && group !== this.map;
      if (staleVillage || staleMap) {
        this.backend.remove(fileKey);
        this.callbacks.delete(key);
        return;
      }
      this.resolved.set(key, fileKey);
      this.notify(key, fileKey);
      return;
    }
    this.resolved.set(fileKey, fileKey);
  }

  onFileError(fileKey: string) {
    const pageGroup = this.loadingPages.get(fileKey);
    if (pageGroup) {
      this.brokenAtlases.add(pageGroup);
      this.loadingPages.delete(fileKey);
      return;
    }
    const entry = this.inflight.get(fileKey);
    if (entry) {
      this.inflight.delete(fileKey);
      this.failed.add(entry.key);
      this.notify(entry.key, entry.key);
    } else {
      this.failed.add(fileKey);
    }
  }

  /** Switches to `map`'s atlas, releasing the old map's atlas and village grounds. Returns lost texture keys. */
  switchMap(map: string): Set<string> {
    const next = this.atlasOfMap(map);
    if (next === this.map) return new Set();
    if (this.map === 'village') for (const key of this.villageGround) this.release(key);
    for (const key of [...this.callbacks.keys()]) {
      if (this.atlases.groupOf(key, this.map) === this.map) {
        this.callbacks.delete(key);
      }
    }
    this.map = next;
    const lost = new Set<string>();
    for (const group of this.claims.groups()) {
      if (!this.atlases.wanted(group, this.map) || isSpells(group)) {
        const texKeys = this.claims.release(group);
        this.atlases.dropGroup(group, texKeys);
        for (const k of texKeys) lost.add(k);
      }
    }
    for (const [key, texKey] of this.resolved) if (lost.has(texKey)) this.resolved.delete(key);
    return lost;
  }

  private notify(key: string, texKey: string) {
    const cbs = this.callbacks.get(key);
    if (!cbs) return;
    this.callbacks.delete(key);
    for (const cb of cbs) cb(texKey);
  }
}
