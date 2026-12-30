// Morning mist at Sương Khẩu (issue #268): smooth strength by hour, gating, lean mode, reduced motion, and cleanup.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { SPELL_MS, weatherAt } from '../dist-server/weather.js';
import { hourAt } from '../dist-server/world-clock.js';

const PHASER = `export default { BlendModes: { ADD: 1 }, Math: { Between: (a) => a, Vector2: class { constructor(x, y) { this.x = x; this.y = y; } } } };`;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'phaser') return { url: `data:text/javascript,${encodeURIComponent(PHASER)}`, shortCircuit: true };
    if (/^\.\.?\//.test(specifier) && context.parentURL?.endsWith('.ts')) return next(`${specifier.replace(/\.[jt]s$/, '')}.ts`, context);
    return next(specifier, context);
  },
});

const { WeatherView, fogStrength, morningFog } = await import('../src/client/weather-view.ts');

/** Finds a timestamp matching the requested hour (Vietnam UTC+7) and weather on `village`. */
function findTime(hour: number, wantWeather: string): number {
  const base = Date.UTC(2026, 5, 1) - 7 * 3600_000 + Math.round(hour * 3600_000);
  for (let i = 0; i < 400; i++) {
    const ms = base + i * 24 * 3600_000;
    if (weatherAt('village', ms) === wantWeather && Math.abs(hourAt(ms) - hour) < 0.01) return ms;
  }
  throw new Error(`Could not find time for hour=${hour} weather=${wantWeather}`);
}

function fakeCloud() {
  const o: any = {
    destroyed: false,
    alpha: 1,
    depth: 0,
    x: 0,
    y: 0,
    setOrigin: () => o,
    setScrollFactor: () => o,
    setDepth(d: number) { o.depth = d; return o; },
    scaleX: 1,
    scaleY: 1,
    setScale(x: number, y = x) { o.scaleX = x; o.scaleY = y; return o; },
    setTileScale: () => o,
    setStrokeStyle: () => o,
    setSize: () => o,
    setTilePosition: () => o,
    setAlpha(a: number) { o.alpha = a; return o; },
    setPosition(x: number, y: number) { o.x = x; o.y = y; return o; },
    destroy() { o.destroyed = true; },
  };
  return o;
}

function fakeScene(reducedMotion = false) {
  const clouds: ReturnType<typeof fakeCloud>[] = [];
  const scene: any = {
    add: {
      image: () => { const c = fakeCloud(); clouds.push(c); return c; },
      tileSprite: () => fakeCloud(),
      rectangle: () => fakeCloud(),
      ellipse: () => fakeCloud(),
      graphics: () => fakeCloud(),
    },
    tweens: { add: () => ({}), killTweensOf: () => {} },
    cameras: { main: { width: 1280, height: 720, scrollX: 0, scrollY: 0, zoom: 1 } },
    reducedMotion: { matches: reducedMotion },
    textures: { exists: () => true },
    time: { now: 0 },
  };
  return { scene, tiles: clouds };
}

test('fogStrength rises smoothly from 04:30, peaks at 06:00, and clears before 08:00', () => {
  assert.equal(fogStrength(0), 0);
  assert.equal(fogStrength(4), 0);
  assert.equal(fogStrength(4.5), 0);
  assert.ok(fogStrength(5) > 0 && fogStrength(5) < fogStrength(5.5));
  assert.ok(fogStrength(5.5) > fogStrength(5) && fogStrength(5.5) < fogStrength(6));
  assert.equal(fogStrength(6), 1);
  assert.ok(fogStrength(6.5) < 1 && fogStrength(6.5) > fogStrength(7));
  assert.ok(fogStrength(7.5) > 0 && fogStrength(7.5) < fogStrength(7));
  assert.equal(fogStrength(8), 0);
  assert.equal(fogStrength(12), 0);
  assert.equal(fogStrength(23.5), 0);

  // No sudden jump from one minute to the next across the whole day.
  for (let m = 0; m < 1440; m++) {
    const a = fogStrength(m / 60), b = fogStrength((m + 1) / 60);
    assert.ok(Math.abs(b - a) < 0.02, `jump at minute ${m}: ${a} -> ${b}`);
  }
});

test('morningFog only appears on village with clear weather and not in lean mode', () => {
  assert.equal(morningFog('village', 'quang', 6, false), 1);
  assert.equal(morningFog('village', 'quang', 6, true), 0);
  assert.equal(morningFog('village', 'mua', 6, false), 0);
  assert.equal(morningFog('village', 'giong', 6, false), 0);
  assert.equal(morningFog('village', 'tuyet', 6, false), 0);
  assert.equal(morningFog('sect', 'quang', 6, false), 0);
  assert.equal(morningFog('nongtrai:1', 'quang', 6, false), 0);
  assert.equal(morningFog('sea', 'quang', 6, false), 0);
  assert.equal(morningFog('village', 'quang', 12, false), 0);
});

const alive = (tiles: any[]) => tiles.filter(t => !t.destroyed);
/** Runs update() at 60 frames a second. */
function run(view: any, from: number, seconds: number) {
  let now = from;
  for (let i = 0; i < seconds * 60; i++) view.update(now += 1000 / 60, 1 / 60);
  return now;
}
/** A morning minute when `village` goes from clear to something else, or back, while the fog is thick. */
function findChange(toClear: boolean): number {
  for (let ms = Date.UTC(2026, 5, 1); ; ms += SPELL_MS) {
    const before = weatherAt('village', ms - 1) === 'quang', after = weatherAt('village', ms) === 'quang';
    if (before !== after && after === toClear && fogStrength(hourAt(ms)) > 0.7) return ms;
  }
}

test('fog lies under warnings and names, and goes at once on map change, logout and lean mode', () => {
  const clear6 = findTime(6, 'quang'), rain6 = findTime(6, 'mua');
  const { scene, tiles } = fakeScene();
  const view = new WeatherView(scene);

  view.enter('village', clear6);
  assert.equal(view.fog, 1);
  assert.ok(alive(tiles).length > 0 && tiles.every(t => t.depth > 8 && t.depth < 8.2));

  view.tick(clear6, true);
  assert.equal(view.fog, 0);
  assert.equal(alive(tiles).length, 0);

  view.tick(clear6, false);
  run(view, 0, 7);
  assert.equal(view.fog, 1, 'comes back after lean mode');

  view.enter('sect', clear6);
  assert.equal(alive(tiles).length, 0);

  view.enter('village', rain6);
  run(view, 10_000, 1);
  assert.equal(alive(tiles).length, 0);

  view.enter('village', clear6);
  assert.ok(alive(tiles).length > 0);
  view.forget();
  assert.equal(alive(tiles).length, 0);
});

test('a change of weather in the morning fades the fog instead of switching it', () => {
  for (const toClear of [false, true]) for (const calm of [false, true]) {
    const at = findChange(toClear), { scene, tiles } = fakeScene(calm);
    const view = new WeatherView(scene);
    view.enter('village', at - 1);
    let now = run(view, 0, 1), last = view.fog;
    const start = last;
    assert.equal(view.tick(at), true);
    for (let i = 0; i < 7 * 60; i++) {
      view.update(now += 1000 / 60, calm ? 0 : 1 / 60); // the login screen passes dt 0 under reduced motion
      assert.ok(Math.abs(view.fog - last) < 0.01, `jump from ${last} to ${view.fog}`);
      last = view.fog;
    }
    assert.ok(toClear ? start === 0 && view.fog > 0.7 : start > 0.7 && view.fog === 0);
    assert.equal(alive(tiles).length > 0, toClear);
  }
});

test('fog stays on the map while the camera moves, and still under reduced motion', () => {
  const clear6 = findTime(6, 'quang');
  const { scene, tiles } = fakeScene(true), cam = scene.cameras.main;
  const view = new WeatherView(scene);
  view.enter('village', clear6);
  const before = alive(tiles).map(t => [t.x, t.y]);
  run(view, 0, 5);
  assert.deepEqual(alive(tiles).map(t => [t.x, t.y]), before, 'no drift');
  // Each layer may only move by whole repeats of its picture, so what is seen at one spot of the map does not change.
  cam.scrollX = 1234; cam.scrollY = 777;
  run(view, 6000, 0.1);
  alive(tiles).forEach((t, i) => {
    for (const [moved, step] of [[t.x - before[i][0], 224 * t.scaleX], [t.y - before[i][1], 224 * t.scaleY]]) {
      assert.ok(Math.abs(moved / step - Math.round(moved / step)) < 1e-6, `slid by ${moved}`);
    }
  });

  const moving = fakeScene(false), drifting = new WeatherView(moving.scene);
  drifting.enter('village', clear6);
  const x0 = moving.tiles[0].x;
  run(drifting, 0, 1);
  assert.notEqual(moving.tiles[0].x, x0);
});

test('every layer covers the whole view after hours of drift, a walk and a resize', () => {
  const { scene, tiles } = fakeScene(), cam = scene.cameras.main;
  const view = new WeatherView(scene);
  view.enter('village', findTime(6, 'quang'));
  for (let i = 0; i < 3000; i++) {
    cam.width = i < 1500 ? 1280 : 1600; cam.height = 800; cam.zoom = i % 2 ? 1 : 1.55; // a zoomed camera sees less, around the same middle
    cam.scrollX = (i * 37) % 3000 - 200; cam.scrollY = (i * 23) % 2000 - 200;
    const w = cam.width / cam.zoom, h = cam.height / cam.zoom, left = cam.scrollX + (cam.width - w) / 2, top = cam.scrollY + (cam.height - h) / 2;
    view.update(i * 5000, 5);
    for (const scale of new Set(alive(tiles).map(t => t.scaleX))) {
      const layer = alive(tiles).filter(t => t.scaleX === scale), edge = 32;
      // Inside the fading border the neighbour takes over, so the solid part starts after the first border and ends before the last.
      assert.ok(Math.min(...layer.map(t => t.x)) + edge * scale <= left);
      assert.ok(Math.min(...layer.map(t => t.y)) + edge * layer[0].scaleY <= top);
      assert.ok(Math.max(...layer.map(t => t.x)) + 224 * scale >= left + w);
      assert.ok(Math.max(...layer.map(t => t.y)) + 224 * layer[0].scaleY >= top + h);
    }
  }
});
