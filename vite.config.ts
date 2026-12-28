import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import { usedSprites } from './design/sprite-dung.ts';

/** public/assets holds every sprite ever drawn for the project; players get only those the game can ask for. */
const dropUnusedSprites = (): Plugin => ({
  name: 'drop-unused-sprites', apply: 'build',
  closeBundle() {
    const dir = path.resolve('dist/assets'), { mayLoad } = usedSprites();
    if (!fs.existsSync(path.resolve('public/assets'))) return;
    for (const f of fs.readdirSync(path.resolve('public/assets')))
      if (f.endsWith('.png') && !mayLoad(f.slice(0, -4))) fs.rmSync(path.join(dir, f), { force: true });
  },
});

/** Leaves a .gz next to each script and stylesheet, so the server spends no CPU on compression (src/server/index.ts sends it). */
const gzipBuilt = (): Plugin => ({
  name: 'gzip-built', apply: 'build',
  closeBundle() {
    const dir = path.resolve('dist/build');
    for (const f of fs.readdirSync(dir))
      if (/\.(js|css|json)$/.test(f)) fs.writeFileSync(path.join(dir, f + '.gz'), gzipSync(fs.readFileSync(path.join(dir, f)), { level: 9 }));
  },
});

// Keep the server's CSP in sync with the endpoint Vite actually embeds in the client.
const colyseusOrigin = (): Plugin => {
  let origin: string | undefined;
  return {
    name: 'colyseus-origin',
    apply: 'build',
    configResolved({ env }) {
      const setting = env.VITE_COLYSEUS_URL ?? '';
      if (setting.startsWith('//')) {
        const secure = URL.parse(`https:${setting}`);
        const insecure = URL.parse(`http:${setting}`);
        if (!secure || !insecure) return;
        // Preserve a port that URL normalizes away under one of the two schemes.
        const port = secure.port || insecure.port;
        origin = `//${secure.hostname}${port ? `:${port}` : ''}`;
        return;
      }
      const endpoint = URL.parse(setting);
      if (!endpoint || !['http:', 'https:', 'ws:', 'wss:'].includes(endpoint.protocol)) return;
      origin = endpoint.origin.replace(/^ws/, 'http');
    },
    transformIndexHtml(_html, { path }) {
      if (!origin || path !== '/index.html') return;
      return [{ tag: 'meta', attrs: { name: 'colyseus-origin', content: origin }, injectTo: 'head' }];
    },
  };
};

const target = 'http://localhost:2567';
export default defineConfig({
  plugins: [dropUnusedSprites(), gzipBuilt(), colyseusOrigin(), {
    name: 'page-trailing-slash',
    configureServer(server) {
      // Vite resolves /admin as admin.html but falls back to the game for /admin/; /donate likewise.
      server.middlewares.use((req, _res, next) => {
        req.url = req.url?.replace(/^\/(admin|donate)\/(?=\?|$)/, '/$1');
        next();
      });
    },
  }],
  // Hashed files get a folder of their own: public/assets is copied to dist/assets, and those names never change.
  build: { assetsDir: 'build', rolldownOptions: { input: ['index.html', 'admin.html', 'donate.html'] } },
  server: {
    proxy: {
      '/matchmake': target, '/api': target, '/health': target,
      // Colyseus opens ws://host/<processId>/<roomId>?sessionId=…; Vite's own HMR socket must not match.
      '^/[\\w-]+/[\\w-]+\\?.*sessionId=': { target, ws: true },
    },
  },
});
