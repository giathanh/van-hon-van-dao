// Boots the built server against a throwaway database on a real PostgreSQL, because row locks
// and transactions are exactly what these tests check.
process.env.WORLD_CLOCK ??= '2026-12-24T13:21'; // an hour of clear sky: rain would water the fields of the farm tests
import crypto from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

const ADMIN_URL = process.env.TEST_DATABASE_URL || 'postgres://cuutieu:cuutieu_dev@127.0.0.1:5432/cuutieu';
// TEST_DIST lets the same tests run against another build, for example the code before the fixes.
const DIST = path.resolve(process.env.TEST_DIST || 'dist-server');

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function waitFor<T>(cond: () => T | Promise<T>, label: string, timeoutMs = 5000): Promise<NonNullable<T>> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await cond();
    if (v) return v;
    await sleep(25);
  }
  throw new Error(`timeout waiting for: ${label}`);
}

/** Turns mail on, and stands in for Brevo so that no test ever sends a real one. The server runs in this process. */
export const MAIL_ENV = { BREVO_API_KEY: 'test-key', MAIL_FROM: 'game@example.test', APP_URL: 'https://play.example.test/' };
const brevo = { mails: [] as { to: string; text: string }[], down: false };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (!String(input).startsWith('https://api.brevo.com/')) return realFetch(input, init);
  if (brevo.down) return new Response('{}', { status: 500 });
  const body = JSON.parse(String(init!.body));
  brevo.mails.push({ to: body.to[0].email, text: body.textContent });
  return new Response('{}', { status: 201 });
};

/** `sourceIp` names the address of each request, for more accounts than one address may open. Needs TRUST_PROXY=1. */
export async function boot({ demoHome, sourceIp }: { demoHome?: string; sourceIp?: () => string } = {}) {
  const name = 'cttc_test_' + crypto.randomBytes(6).toString('hex');
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect().catch((e) => {
    throw new Error(`Cần PostgreSQL để chạy test (docker compose up -d postgres, hoặc đặt TEST_DATABASE_URL): ${e.message}`);
  });
  await admin.query(`create database ${name}`);
  const url = new URL(ADMIN_URL); url.pathname = '/' + name;
  const port = await new Promise<number>((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); });
  });
  Object.assign(process.env, MAIL_ENV, { DATABASE_URL: url.href, PORT: String(port), AUTH_SECRET: 'test-only-secret-that-is-long-enough-0123456789' });
  // Never inherit real demo credentials or provision a player in unrelated test databases.
  delete process.env.DEMO_PASSWORD;
  if (demoHome) {
    process.env.HOME = demoHome;
    process.env.NODE_ENV = 'development';
    delete process.env.DEMO_ENABLED;
  } else process.env.DEMO_ENABLED = 'false';
  const { pool } = await import(pathToFileURL(path.join(DIST, 'db.js')).href);
  // Every strike on a monster is an ordinary hit, so tests can name exact damage. For other tiers set `roll` on the room itself (see hitTier()).
  const { WorldRoom } = await import(pathToFileURL(path.join(DIST, 'WorldRoom.js')).href);
  WorldRoom.prototype.roll = () => 0;
  const { stopAuctionSweep } = await import(pathToFileURL(path.join(DIST, 'index.js')).href);
  /** Drops the database. Not a hook here because load.ts is a plain script without node:test. */
  const close = async () => { await stopAuctionSweep?.(); await admin.query(`drop database ${name} with (force)`); await admin.end(); };

  const call = async (method: string, route: string, token?: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${port}${route}`, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(sourceIp ? { 'x-forwarded-for': sourceIp() } : {}) },
    });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  const post = (route: string, token?: string, body = {}) => call('POST', route, token, body);
  const get = (route: string, token?: string) => call('GET', route, token);
  let n = 0;
  /** A guest with a character; `set` writes columns directly, `state` replaces the state column.
   *  The account gets a confirmed email so it may give Linh Thạch away; it stays a guest otherwise. `newcomer` below has none. */
  const player = async (set: Record<string, unknown> = {}, state?: unknown, email = true) => {
    const { data: { token } } = await post('/api/auth/guest');
    const charName = `Hero ${++n}`;
    const made = await post('/api/auth/character', token, { name: charName, gender: 'nam', weapon: 'Kiếm' });
    if (made.status !== 201) throw new Error('character: ' + JSON.stringify(made));
    const cols = { ...set, ...(state ? { state: JSON.stringify(state) } : {}) };
    if (email) await pool.query('update users set email=$2,email_verified_at=now() where id=(select user_id from characters where name=$1)', [charName, `${charName.replace(' ', '').toLowerCase()}@example.test`]);
    const keys = Object.keys(cols);
    if (keys.length) await pool.query(`update characters set ${keys.map((k, i) => `${k}=$${i + 2}`).join(',')} where name=$1`, [charName, ...Object.values(cols)]);
    const me = async () => {
      const c = (await pool.query('select * from characters where name=$1', [charName])).rows[0];
      return { ...c, spirit_stones: Number(c.spirit_stones), cultivation: Number(c.cultivation) };
    };
    return { token, name: charName, me, post: (route: string, body?: object) => post(route, token, body), get: (route: string) => get(route, token) };
  };
  /** A guest as the game makes one: no email, so no Linh Thạch leaves it before Trúc Cơ. */
  const newcomer = (set: Record<string, unknown> = {}, state?: unknown) => player(set, state, false);
  /** Total spirit stones held by characters: no player action may raise it unless it is meant to. */
  const totalStones = async () => Number((await pool.query('select coalesce(sum(spirit_stones),0) s from characters')).rows[0].s);
  return { brevo, port, pool, post, get, player, newcomer, totalStones, close, ws: `ws://127.0.0.1:${port}` };
}
