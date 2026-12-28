import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { WorldRoom } from './WorldRoom.js';
import { GameError, recoverReservedPills } from './character.js';
import { provisionDemo } from './demo.js';
import { healthcheck, ensureSchema } from './db.js';
import { startAccountSweep } from './account-deletion.js';
import { authRouter, limitApi } from './auth.js';
import { economyRouter, startAuctionSweep } from './economy.js';
import { socialRouter } from './social.js';
import { progressionRouter } from './progression.js';
import { lifeRouter } from './life.js';
import { extrasRouter } from './extras.js';
import { farmRouter } from './farm.js';
import { shopRouter } from './shop.js';
import { towerRouter } from './tower.js';
import { moderationRouter } from './moderation.js';
import { donateRouter } from './donate.js';
import { loadAnnouncement } from './announcement.js';
import { flushMetrics, metricsHandler, startMetrics, timeApi } from './metrics.js';

const distDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const indexFile = path.join(distDir, 'index.html');
// Vite leaves the game's classic inline scripts in the built HTML. Hash the bytes the browser parses.
const html = existsSync(indexFile) ? readFileSync(indexFile, 'utf8').replace(/\r\n?/g, '\n') : '';
const inlineScriptHashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)]
  .map(([, script]) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`);

const app = express();
app.disable('x-powered-by');
// Number of reverse proxies in front (Render/Caddy: 1). Wrong values make every player share one login limit.
app.set('trust proxy', Number(process.env.TRUST_PROXY || 0));
app.use(helmet({
  contentSecurityPolicy: { directives: {
    // Some browsers need the WebSocket origin explicitly. Only interpolate a host and optional port.
    connectSrc: ["'self'", (req) => {
      const { host, secure } = req as express.Request;
      return /^(?:[a-z\d.-]+|\[[a-f\d:]+\])(?::\d{1,5})?$/i.test(host)
        ? `${secure ? 'wss' : 'ws'}://${host}` : "'self'";
    }],
    fontSrc: ["'self'"],
    frameAncestors: ["'none'"],
    imgSrc: ["'self'", 'blob:', 'data:'],
    scriptSrc: ["'self'", ...inlineScriptHashes],
    styleSrc: ["'self'", "'unsafe-inline'"],
    upgradeInsecureRequests: null,
  } },
  strictTransportSecurity: false,
  xFrameOptions: { action: 'deny' },
}));
const hsts = helmet.strictTransportSecurity({ includeSubDomains: false });
app.use((req, res, next) => req.secure ? hsts(req, res, next) : next());
app.use('/api', timeApi);
app.use('/api', limitApi);
app.use(express.json({ limit: '16kb' }));
app.use('/api/auth', authRouter);
app.use('/api/economy', economyRouter);
app.use('/api/social', socialRouter);
app.use('/api/progression', progressionRouter);
app.use('/api/life', lifeRouter);
app.use('/api/extras', extrasRouter);
app.use('/api/farm', farmRouter);
app.use('/api/shop', shopRouter);
app.use('/api/tower', towerRouter);
app.use('/api/moderation', moderationRouter);
app.use('/api/donate', donateRouter);
app.use('/api', () => { throw new GameError('API không tồn tại', 404); });
app.get('/health', async (_req, res) => {
  try { res.json({ ok: true, db: await healthcheck() }); }
  catch (e) { console.error('[health]', e); res.status(503).json({ ok: false, db: false }); }
});
app.get('/metrics', metricsHandler);
// Names in /build carry a content hash, so browsers may keep them for good; index.html is still checked on every visit.
app.use('/build', (req, res, next) => {
  if (/\.(js|css|json)$/.test(req.path)) {
    res.vary('Accept-Encoding');
    if (req.acceptsEncodings('gzip')) req.url = req.path + '.gz'; // written by vite.config.ts
  }
  next();
}, express.static(path.join(distDir, 'build'), {
  maxAge: '1y', immutable: true, fallthrough: false, // a missing file is a 404, never index.html
  setHeaders: (res, file) => {
    if (file.endsWith('.gz')) res.type(path.extname(file.slice(0, -3))).set('Content-Encoding', 'gzip');
  },
}));
app.get('/admin', (_req, res) => res.sendFile(path.join(distDir, 'admin.html')));
app.get('/donate', (_req, res) => res.sendFile(path.join(distDir, 'donate.html')));
app.use(express.static(distDir));
app.get(/^(?!\/api|\/health|\/metrics).*/, (_req, res) => res.sendFile(indexFile));
// Express 5 forwards rejected async handlers here, so the routers need no try/catch.
const onError: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) { next(err); return; }
  if (err instanceof GameError) { res.status(err.status).json({ error: err.message }); return; }
  if (err?.code === '22P02') { res.status(400).json({ error: 'Dữ liệu không hợp lệ' }); return; }
  if (err?.code === '23505') { res.status(409).json({ error: 'Dữ liệu đã tồn tại' }); return; }
  if (err?.status >= 400 && err.status < 500) { res.status(err.status).json({ error: 'Yêu cầu không hợp lệ' }); return; }
  console.error('[api]', err);
  res.status(500).json({ error: 'Lỗi máy chủ, hãy thử lại' });
};
app.use(onError);
const httpServer = createServer(app);
const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });
gameServer.define('world', WorldRoom);
// Colyseus allows every origin on every route by default. The client is always served from the same origin
// (Vite proxies in development), so no CORS headers are sent.
Object.assign(matchMaker.controller, { DEFAULT_CORS_HEADERS: {}, getCorsHeaders: () => ({}) });
const port = Number(process.env.PORT || 2567);
await ensureSchema();
if (process.env.DATABASE_URL) {
  await provisionDemo(process.env);
  await recoverReservedPills();
  await loadAnnouncement();
}
startAccountSweep();
export const stopAuctionSweep = process.env.DATABASE_URL ? startAuctionSweep() : undefined;
if (stopAuctionSweep) gameServer.onBeforeShutdown(stopAuctionSweep);
await gameServer.listen(port);
startMetrics();
gameServer.onShutdown(() => flushMetrics().catch((e) => console.error('[metrics] flush failed:', e.message)));
console.log(`Vạn Hồn Vấn Đạo Colyseus server: http://localhost:${port}`);
