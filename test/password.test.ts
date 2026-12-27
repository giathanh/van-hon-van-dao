// Changing and recovering a password: the old one is required, a reset link works once and expires,
// answers do not reveal who is registered, and older logins are refused by the API and by the room.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const { pool, ws, get, post, close } = await boot();
after(close);

// Stands in for Brevo: the server runs in this process.
const mails: { to: string; text: string }[] = [];
let brevoDown = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (!String(input).startsWith('https://api.brevo.com/')) return realFetch(input, init);
  if (brevoDown) return new Response('{}', { status: 500 });
  const body = JSON.parse(String(init!.body));
  mails.push({ to: body.to[0].email, text: body.textContent });
  return new Response('{}', { status: 201 });
};
const MAIL_ENV = { BREVO_API_KEY: 'test-key', MAIL_FROM: 'game@example.test', APP_URL: 'https://play.example.test/' };
Object.assign(process.env, MAIL_ENV);

let n = 0;
async function account() {
  const email = `p${++n}@example.test`, password = 'old password';
  const { data: { token } } = await post('/api/auth/register', undefined, { email, password });
  await post('/api/auth/character', token, { name: `Pass ${n}`, gender: 'nam', weapon: 'Kiếm' });
  return { email, password, token: token as string };
}
async function enter(token: string) {
  const room = await new Client(ws).joinOrCreate('world', { token });
  for (const type of ['vfx', 'chat', 'syncState', 'toast', 'result', 'chatContacts', 'gain', 'npcTalk']) room.onMessage(type, () => {});
  const left: { code?: number } = {};
  room.onLeave((code) => { left.code = code; });
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  return { room, left };
}
const login = (email: string, password: string) => post('/api/auth/login', undefined, { email, password });
/** Asks for a link and returns the token in the mail. */
async function askLink(email: string) {
  const before = mails.length;
  assert.equal((await post('/api/auth/forgot', undefined, { email })).status, 200);
  const mail = await waitFor(() => mails[before], 'reset mail');
  assert.equal(mail.to, email);
  return mail.text.match(/https:\/\/play\.example\.test\/#reset=([\w-]+)/)![1];
}

test('changing the password needs the old one and ends the other logins', async () => {
  const me = await account();
  assert.equal((await post('/api/auth/password', me.token, { oldPassword: 'wrong guess', password: 'new password' })).status, 403);
  assert.equal((await post('/api/auth/password', me.token, { oldPassword: me.password, password: 'short' })).status, 400);
  assert.equal((await login(me.email, me.password)).status, 200, 'nothing changed');

  const other = await enter(me.token);
  const changed = await post('/api/auth/password', me.token, { oldPassword: me.password, password: 'new password' });
  assert.equal(changed.status, 200, JSON.stringify(changed));
  await waitFor(() => other.left.code, 'the room drops the older session');
  assert.equal(other.left.code, 4000, 'a consented code, so the client does not reconnect by itself');
  assert.equal((await get('/api/auth/character', me.token)).status, 401);
  await assert.rejects(enter(me.token));
  assert.equal((await get('/api/auth/character', changed.data.token)).status, 200);
  assert.equal((await login(me.email, me.password)).status, 401);
  assert.equal((await login(me.email, 'new password')).status, 200);
});

test('the session that changes its own password stays in the world', async () => {
  const me = await account();
  const mine = await enter(me.token);
  const r = await post('/api/auth/password', me.token, { oldPassword: me.password, password: 'new password', sessionId: mine.room.sessionId });
  assert.equal(r.status, 200);
  await sleep(300);
  assert.equal(mine.left.code, undefined);
  await mine.room.leave();
});

test('a session that had dropped cannot reconnect after the change', async () => {
  const me = await account();
  const first = await enter(me.token);
  first.room.reconnection.enabled = false;
  const ticket = first.room.reconnectionToken;
  first.room.connection.close(4010);
  await sleep(300);
  assert.equal((await post('/api/auth/password', me.token, { oldPassword: me.password, password: 'new password' })).status, 200);
  await assert.rejects(new Client(ws).reconnect(ticket), /Mật khẩu đã đổi/);
});

test('a guest has no password to change', async () => {
  const { data: { token } } = await post('/api/auth/guest');
  assert.equal((await post('/api/auth/password', token, { oldPassword: 'whatever', password: 'new password' })).status, 403);
});

test('a reset link is stored hashed, works once and ends every login', async () => {
  const me = await account();
  const playing = await enter(me.token);
  const link = await askLink(me.email);
  const row = async () => (await pool.query('select p.token_hash from password_resets p join users u on u.id=p.user_id where u.email=$1', [me.email])).rows[0];
  assert.equal((await row()).token_hash, crypto.createHash('sha256').update(link).digest('hex'));

  const reset = () => post('/api/auth/reset', undefined, { token: link, password: 'reset password' });
  const codes = (await Promise.all([reset(), reset()])).map((r) => r.status).sort();
  assert.deepEqual(codes, [200, 400], 'single use, also for two requests at once');
  assert.equal(await row(), undefined);
  await waitFor(() => playing.left.code, 'the room drops the session');
  assert.equal((await get('/api/auth/character', me.token)).status, 401);
  assert.equal((await login(me.email, me.password)).status, 401);
  assert.equal((await login(me.email, 'reset password')).status, 200);
});

test('a newer link retires the older one, and an expired link is refused', async () => {
  const me = await account();
  const rows = async () => (await pool.query('select p.token_hash from password_resets p join users u on u.id=p.user_id where u.email=$1', [me.email])).rows;
  const first = await askLink(me.email);
  // A mail that never left must not take the delivered link with it.
  const delivered = await rows();
  brevoDown = true;
  const logged: string[] = [], log = console.error;
  console.error = (...args) => { logged.push(args.join(' ')); };
  await post('/api/auth/forgot', undefined, { email: me.email });
  await waitFor(() => logged.some((line) => line.includes('reset mail failed')), 'the failure');
  console.error = log; brevoDown = false;
  assert.deepEqual(await rows(), delivered);
  const second = await askLink(me.email);
  await waitFor(async () => (await rows()).length === 1, 'the older link is retired');
  const use = (token: string) => post('/api/auth/reset', undefined, { token, password: 'reset password' });
  assert.equal((await use(first)).status, 400);
  await pool.query(`update password_resets set expires_at=now() - interval '1 second'`);
  assert.equal((await use(second)).status, 400);
  assert.equal((await login(me.email, me.password)).status, 200);
});

test('without a mail service the request is refused for every address alike', async () => {
  for (const key of Object.keys(MAIL_ENV)) delete process.env[key];
  const r = await post('/api/auth/forgot', undefined, { email: 'someone@example.test' });
  Object.assign(process.env, MAIL_ENV);
  assert.equal(r.status, 503);
});

test('asking for a link answers the same for unknown emails and is rate limited', async () => {
  const me = await account();
  const sent = mails.length;
  const known = await post('/api/auth/forgot', undefined, { email: me.email });
  const unknown = await post('/api/auth/forgot', undefined, { email: 'nobody@example.test' });
  assert.deepEqual(unknown, known);
  await waitFor(() => mails.length > sent, 'mail for the known address');
  await sleep(200);
  assert.equal(mails.length, sent + 1, 'nothing for the unknown one');
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push((await post('/api/auth/forgot', undefined, { email: me.email })).status);
  assert.deepEqual(codes, [200, 200, 429], 'three per address');
  for (let i = 0; i < 4; i++) codes.push((await post('/api/auth/forgot', undefined, { email: `other${i}@example.test` })).status);
  assert.equal(codes.at(-1), 429, 'and a limit per IP');
});

test('a token signed before versions existed still logs in', async () => {
  const me = await account();
  const id = (await pool.query('select id from users where email=$1', [me.email])).rows[0].id;
  const payload = Buffer.from(JSON.stringify({ sub: id, exp: Date.now() + 60_000 })).toString('base64url');
  const old = `${payload}.${crypto.createHmac('sha256', process.env.AUTH_SECRET!).update(payload).digest('base64url')}`;
  assert.equal((await get('/api/auth/character', old)).status, 200);
});
