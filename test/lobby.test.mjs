// The village behind the login form (src/client/lobby.ts): it covers every window, and nothing of it reaches the game.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// The client source uses bundler-style imports without extensions.
registerHooks({ resolve: (specifier, context, next) => next(/^\.\.?\/[^.]+$/.test(specifier) && context.parentURL?.endsWith('.ts') ? `${specifier}.ts` : specifier, context) });
const { LobbyView, lobbyCentre, lobbySize } = await import('../src/client/lobby.ts');
const source = (file) => fs.readFileSync(new URL(`../src/client/${file}`, import.meta.url), 'utf8');
const WINDOWS = [[1440, 900], [390, 844], [844, 390], [798, 275], [5120, 1440], [320, 568], [1024, 1366]];

test('the scene has the shape of the window, so no bars show and nothing is stretched', () => {
  for (const [w, h] of WINDOWS) {
    const { width, height } = lobbySize(w, h), k = Math.min(w / width, h / height); // Scale.FIT
    assert.ok(w - width * k < 2 && h - height * k < 2, `${w}x${h}: ${width}x${height}`);
    assert.ok(width <= 1600 && height <= 1100, 'never larger than the map');
  }
  assert.ok(lobbySize(0, 0).width >= 1); // a hidden frame
});

test('the camera always drifts, slowly, and never looks past the map', () => {
  for (const [w, h] of WINDOWS) {
    const { width, height } = lobbySize(w, h), seen = [];
    for (let ms = 0; ms <= 90_000; ms += 100) {
      const { x, y } = lobbyCentre(ms, width, height), last = seen.at(-1);
      assert.ok(x >= width / 2 - 1e-6 && x <= 1600 - width / 2 + 1e-6 && y >= height / 2 - 1e-6 && y <= 1100 - height / 2 + 1e-6, `${w}x${h} at ${ms}`);
      if (last) assert.ok(Math.hypot(x - last.x, y - last.y) < 1.5, 'under 15 px a second');
      seen.push({ x, y });
    }
    assert.ok(Math.max(...seen.map((p) => p.x)) - Math.min(...seen.map((p) => p.x)) >= 99, `${w}x${h} stands still`);
  }
});

test('with reduced motion the camera, the people and the weather stand still', () => {
  const calls = [], reducedMotion = { matches: true }; let time = 1000;
  globalThis.document = { body: { classList: { add() {} } } };
  const view = new LobbyView({
    reducedMotion, clock: { now: () => (time += 500) }, resolvedTex: new Map(), cameras: { main: { width: 1280, height: 800, centerOn: (x, y) => calls.push([x, y]) } },
    animator: { tick() {} }, life: { update: (...a) => calls.push(a.slice(0, 2)), addActors() {} }, sky: { update: (_, dt) => calls.push(dt) }, lighting: { now: { lamp: 0 }, follow() {} },
  });
  view.update(100, 0.016); const first = calls.splice(0);
  view.update(9000, 0.016); assert.deepEqual(calls.splice(0), first); assert.equal(first.at(-1), 0);
  reducedMotion.matches = false;
  view.update(9000, 0.016); assert.notDeepEqual(calls, first);
});

// main.ts needs a browser, so its wiring is checked in the source.
test('the login scene is drawn at start and after a logout, and ends when a room is joined', () => {
  const main = source('main.ts'), part = (from, to) => main.slice(main.indexOf(from), main.indexOf(to, main.indexOf(from)));
  for (const body of [part('\n  create() {', '\n  }\n'), part('async leaveWorld()', '\n  }\n')]) assert.ok(body.includes("this.renderWorld('village')"));
  const world = part('\n  renderWorld(', '\n  }\n');
  assert.ok(world.indexOf('this.lobby.on = !this.room; this.fitView();') < world.indexOf('this.sky.enter('), 'rain is cut to the new view');
  assert.match(main, /if \(this\.room\) \(window as any\)\.__sysLog\?\.\(`Thời tiết đổi/); // the chat of the next session starts empty
});
