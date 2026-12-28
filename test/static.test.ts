// How the server sends the built client: compressed, cached for good when the name carries a hash, and never stale.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { boot } from './helpers.ts';

const skip = !fs.existsSync('dist/build') && 'needs the client: pnpm run build';

test('static files of the client', { skip }, async (t) => {
  const { port, close } = await boot(); t.after(close);
  const load = (route: string, encoding = 'gzip') => fetch(`http://127.0.0.1:${port}${route}`, { headers: { 'accept-encoding': encoding } });
  const page = await load('/'), html = await page.text();
  const files = [...html.matchAll(/(?:src|href)="(\/build\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);

  await t.test('index.html is checked on every visit', () => {
    assert.equal(page.headers.get('cache-control'), 'public, max-age=0');
    assert.ok(page.headers.get('etag'));
    assert.equal(page.headers.get('x-powered-by'), null);
  });

  await t.test('scripts and styles are compressed and kept for a year', async () => {
    assert.deepEqual(files.map((f) => f.split('.').pop()).sort(), ['css', 'js']);
    for (const f of files) {
      const raw = fs.readFileSync('dist' + f), type = f.endsWith('.js') ? /^text\/javascript/ : /^text\/css/;
      for (const encoding of ['gzip', 'identity']) {
        const r = await load(f, encoding), sent = Number(r.headers.get('content-length'));
        assert.equal(r.headers.get('content-encoding'), encoding === 'gzip' ? 'gzip' : null);
        assert.ok(encoding === 'gzip' ? sent < raw.length / 2 : sent === raw.length, `${f}: ${sent} of ${raw.length} bytes`);
        assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable');
        assert.equal(r.headers.get('vary'), 'Accept-Encoding');
        assert.match(r.headers.get('content-type')!, type);
        assert.ok(Buffer.from(await r.arrayBuffer()).equals(raw), `${f} arrives intact`);
      }
    }
  });

  await t.test('a file of an older release is a 404 that nobody caches', async () => {
    const r = await load('/build/index-00000000.js');
    assert.equal(r.status, 404);
    assert.equal(r.headers.get('content-encoding'), null);
    assert.doesNotMatch(r.headers.get('cache-control') ?? '', /immutable|max-age=[1-9]/);
    assert.deepEqual(await r.json(), { error: 'Yêu cầu không hợp lệ' });
  });

  await t.test('pictures copied from public/ have no hash, so they are checked again', async () => {
    const r = await load('/favicon.png');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=0');
  });

  await t.test('the install manifest is served with the page', async () => {
    const r = await load('/manifest.webmanifest');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') ?? '', /json|manifest/);
    const manifest = await r.json() as { name: string; display: string };
    assert.equal(manifest.name, 'Vạn Hồn Vấn Đạo');
    assert.equal(manifest.display, 'fullscreen');
    assert.equal((await load('/icon-192.png')).status, 200);
    assert.equal((await load('/icon-512.png')).status, 200);
    assert.equal((await load('/icon-maskable-512.png')).status, 200);
  });
});
