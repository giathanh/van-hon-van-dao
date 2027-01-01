// How the server sends the built client: compressed, cached for good when the name carries a hash, and never stale.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const skip = !fs.existsSync('dist/build') && 'needs the client: pnpm run build';

test('static files of the client', { skip }, async (t) => {
  // Give the server its own HTML file so the rebuild test cannot overwrite a real build.
  const fixture = fs.mkdtempSync(path.resolve('node_modules/static-test-'));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));
  const serverBuild = process.env.TEST_DIST || 'dist-server';
  process.env.TEST_DIST = path.join(fixture, 'dist-server');
  fs.cpSync(serverBuild, process.env.TEST_DIST, { recursive: true });
  const clientBuild = path.join(fixture, 'dist');
  fs.mkdirSync(clientBuild);
  const indexFile = path.join(clientBuild, 'index.html');
  fs.copyFileSync('dist/index.html', indexFile);
  for (const file of fs.readdirSync('dist')) {
    if (file !== 'index.html') fs.symlinkSync(path.resolve('dist', file), path.join(clientBuild, file));
  }
  const { boot } = await import('./helpers.ts');
  process.env.TRUST_PROXY = '1';
  const { port, close } = await boot(); t.after(close);
  const load = (route: string, encoding = 'gzip') => fetch(`http://127.0.0.1:${port}${route}`, { headers: { 'accept-encoding': encoding } });
  const page = await load('/'), html = await page.text();
  const adminPage = await load('/admin'), admin = await adminPage.text();
  const assets = (markup: string) => [...markup.matchAll(/(?:src|href)="(\/build\/[^"]+\.(?:js|css))"/g)].map(m => m[1]);
  const gameFiles = assets(html), adminFiles = assets(admin);

  await t.test('HTML and API responses carry security headers over HTTP', async () => {
    for (const [route, status] of [['/', 200], ['/admin', 200], ['/donate', 200], ['/api/donate', 200], ['/api/cluster/list', 404], ['/api/missing', 404]] as const) {
      const response = await fetch(`http://127.0.0.1:${port}${route}`, { headers: { Origin: 'https://example.test' } });
      assert.equal(response.status, status, route);
      assert.equal(response.headers.get('x-frame-options'), 'DENY', route);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff', route);
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer', route);
      assert.equal(response.headers.get('access-control-allow-origin'), null, route);
      assert.equal(response.headers.get('strict-transport-security'), null, route);
      assert.equal(response.headers.get('cross-origin-opener-policy'), null, route);
      assert.match(response.headers.get('content-security-policy') ?? '', /(?:^|;)frame-ancestors 'none'(?:;|$)/, route);
      await response.arrayBuffer();
    }
  });

  await t.test('HSTS and COOP are sent when the trusted reverse proxy reports HTTPS', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/donate`, { headers: { 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'play.example.test' } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('strict-transport-security') ?? '', /^max-age=[1-9]\d*$/);
    assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.ok(response.headers.get('content-security-policy')?.split(';').includes("connect-src 'self' wss://play.example.test"));
    await response.arrayBuffer();
  });

  await t.test('CSP authorizes the built game scripts and Phaser images without upgrading HTTP', () => {
    const directives = page.headers.get('content-security-policy')?.split(';') ?? [];
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
      .filter(([, attributes]) => !/\bsrc\s*=/i.test(attributes));
    assert.ok(scripts.length > 0);
    const hashes = scripts.map(([, , script]) => `'sha256-${createHash('sha256').update(script.replace(/\r\n?/g, '\n')).digest('base64')}'`);
    assert.ok(directives.includes(["script-src 'self'", ...hashes].join(' ')));
    assert.ok(directives.includes("img-src 'self' blob: data:"));
    assert.ok(directives.some(directive => directive.startsWith(`connect-src 'self' ws://127.0.0.1:${port}`)));
    assert.ok(!directives.includes('upgrade-insecure-requests'));
  });

  await t.test('a client rebuild updates the CSP hashes and configured Colyseus origins', async () => {
    const script = '\nconsole.info("rebuilt client");\n';
    const hash = createHash('sha256').update(script).digest('base64');
    const rebuilt = html.replace(/<meta name="colyseus-origin"[^>]*>/, '')
      .replace('</head>', '<meta name="colyseus-origin" content="https://rooms.example.test:8443"></head>')
      .replace('</body>', `<script>${script}</script></body>`);
    try {
      fs.writeFileSync(indexFile, rebuilt);
      for (const route of ['/', '/%69ndex.html', '/game']) {
        const response = await load(route);
        assert.equal(response.status, 200, route);
        assert.equal(await response.text(), rebuilt, route);
        const directives = response.headers.get('content-security-policy')?.split(';') ?? [];
        assert.ok(directives.find(d => d.startsWith('script-src '))?.includes(`'sha256-${hash}'`), route);
        assert.ok(directives.includes(`connect-src 'self' ws://127.0.0.1:${port} https://rooms.example.test:8443 wss://rooms.example.test:8443`), route);
      }
      fs.writeFileSync(indexFile, rebuilt.replace('https://rooms.example.test:8443', '//rooms.example.test:8443'));
      for (const [protocol, socket] of [['http', 'ws'], ['https', 'wss']]) {
        const response = await fetch(`http://127.0.0.1:${port}/`, { headers: { 'X-Forwarded-Proto': protocol } });
        const directives = response.headers.get('content-security-policy')?.split(';') ?? [];
        assert.ok(directives.includes(`connect-src 'self' ${socket}://127.0.0.1:${port} ${protocol}://rooms.example.test:8443 ${socket}://rooms.example.test:8443`));
        await response.arrayBuffer();
      }
    } finally {
      fs.writeFileSync(indexFile, html);
    }
  });

  await t.test('the admin entry works without loading the game and vice versa', async () => {
    assert.equal(adminPage.status, 200);
    assert.equal(adminPage.headers.get('cache-control'), 'public, max-age=0');
    assert.equal(await (await load('/admin/')).text(), admin);
    assert.match(admin, /id="login"/);
    assert.doesNotMatch(admin, /id="hud"/);
    assert.match(html, /id="hud"/);
    for (const [files, other] of [[gameFiles, adminFiles], [adminFiles, gameFiles]]) {
      const own = files.filter(file => !other.includes(file));
      assert.deepEqual(own.map(file => file.split('.').pop()).sort(), ['css', 'js']);
    }
    for (const file of gameFiles.filter(file => file.endsWith('.js'))) {
      assert.doesNotMatch(fs.readFileSync('dist' + file, 'utf8'), /\/moderation\/admin\//);
    }
  });

  await t.test('the donate page stands on its own, with or without the slash', async () => {
    const r = await load('/donate'), donate = await r.text();
    assert.equal(r.status, 200);
    assert.equal(await (await load('/donate/')).text(), donate);
    assert.match(donate, /id="account"/);
    assert.doesNotMatch(donate, /id="hud"/);
    for (const file of assets(donate).filter(f => f.endsWith('.js')))
      assert.ok(fs.statSync('dist' + file).size < 20_000, `${file} must not pull in the game`);
    assert.match(html, /href="\/donate"/);
  });

  await t.test('index.html is checked on every visit', () => {
    assert.equal(page.headers.get('cache-control'), 'public, max-age=0');
    assert.ok(page.headers.get('etag'));
    assert.equal(page.headers.get('x-powered-by'), null);
  });

  await t.test('scripts and styles are compressed and kept for a year', async () => {
    for (const f of new Set([...gameFiles, ...adminFiles])) {
      const raw = fs.readFileSync('dist' + f), type = f.endsWith('.js') ? /^text\/javascript/ : /^text\/css/;
      for (const encoding of ['gzip', 'identity']) {
        const r = await load(f, encoding), sent = Number(r.headers.get('content-length'));
        assert.equal(r.headers.get('content-encoding'), encoding === 'gzip' ? 'gzip' : null);
        // Tiny shared modules can have a lower compression ratio than the game bundle.
        const limit = gameFiles.includes(f) && !adminFiles.includes(f) ? raw.length / 2 : raw.length;
        assert.ok(encoding === 'gzip' ? sent < limit : sent === raw.length, `${f}: ${sent} of ${raw.length} bytes`);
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
