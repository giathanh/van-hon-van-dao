// Installing the game is a home-screen shortcut: a manifest, icons from the current logo, and no offline cache.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const root = new URL('..', import.meta.url);
const read = (name: string) => fs.readFileSync(new URL(name, root));
const pngSize = (name: string) => {
  const png = read(name);
  assert.equal(png.subarray(0, 8).toString('binary'), '\x89PNG\r\n\x1a\n', name);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
};

test('the web app manifest names the game, opens full screen, and matches the login cover', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest').toString('utf8'));
  assert.equal(manifest.name, 'Vạn Hồn Vấn Đạo');
  assert.equal(manifest.display, 'fullscreen');
  assert.equal(manifest.background_color, '#0b1f1c');
  assert.equal(manifest.theme_color, '#0b1f1c');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.orientation, 'any'); // portrait login must still work
  const html = read('index.html').toString('utf8');
  assert.match(html, /<link rel="manifest" href="\/manifest.webmanifest"\/>/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="Vạn Hồn Vấn Đạo"\/>/);
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes"\/>/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon.png"\/>/);
  assert.match(fs.readFileSync(new URL('src/client/hud.css', root), 'utf8'), /#login::before\{[^}]*#0b1f1c/);
});

test('home-screen icons come from the current logo, with a padded maskable copy', () => {
  assert.deepEqual(pngSize('public/icon-192.png'), { width: 192, height: 192 });
  assert.deepEqual(pngSize('public/icon-512.png'), { width: 512, height: 512 });
  assert.deepEqual(pngSize('public/icon-maskable-512.png'), { width: 512, height: 512 });
  const manifest = JSON.parse(read('public/manifest.webmanifest').toString('utf8'));
  assert.deepEqual(manifest.icons.map((icon: { src: string; sizes: string; purpose: string }) => [icon.src, icon.sizes, icon.purpose]), [
    ['/icon-192.png', '192x192', 'any'],
    ['/icon-512.png', '512x512', 'any'],
    ['/icon-maskable-512.png', '512x512', 'maskable'],
  ]);
  assert.notDeepEqual(read('public/icon-512.png'), read('public/icon-maskable-512.png'));
});

test('the game does not register a service worker or cache pictures for offline play', () => {
  const files = ['index.html', 'src/client/main.ts', 'src/client/fullscreen.ts'].map((name) => read(name).toString('utf8')).join('\n');
  assert.doesNotMatch(files, /serviceWorker|service-worker/);
  assert.equal(fs.existsSync(new URL('public/sw.js', root)), false);
  assert.equal(fs.existsSync(new URL('public/service-worker.js', root)), false);
});

test('an upright phone can still reach the login form; the rotate screen waits until the world is open', () => {
  const css = fs.readFileSync(new URL('src/client/hud.css', root), 'utf8');
  assert.match(css, /#hud:not\(\[hidden\]\)~#rotate\{display:flex\}/);
  assert.doesNotMatch(css, /#login[^{]*#rotate/);
});
