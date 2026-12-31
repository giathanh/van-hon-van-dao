import { containsBannedWord } from './text-filter.js';
import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { PoolClient } from 'pg';
import { APPEARANCE, PARTS, appearanceOf, isChoice, type Part } from './appearance.js';
import { pool } from './db.js';
import { DELETION_GRACE_DAYS, purgeAccount } from './account-deletion.js';
import { GameError, onlineCharacters, text, tx, withCharacterLock } from './character.js';
import { mailReady, sendResetMail, sendVerifyMail } from './mail.js';

const SECRET = loadSecret();
function loadSecret() {
  const secret = process.env.AUTH_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret.length < 32 || secret === 'dev-secret-change-me') throw new Error('AUTH_SECRET must be set to at least 32 random characters');
    return secret;
  }
  if (secret) return secret;
  console.warn('[auth] AUTH_SECRET is not set: using a random one, all logins end when the server restarts');
  return crypto.randomBytes(32).toString('hex');
}

// Async scrypt runs in the thread pool; scryptSync froze every player for ~60 ms per login.
const scrypt = promisify(crypto.scrypt) as (pw: string, salt: string, len: number) => Promise<Buffer>;
export async function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
async function verifyPassword(pw: string, stored: string) {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), await scrypt(pw, salt, 64));
}
const DUMMY_HASH = await hashPassword(crypto.randomUUID());

const sign = (payload: string) => crypto.createHmac('sha256', SECRET).update(payload).digest();
/** `version` is users.token_version at sign-in: changing the password raises it and ends every older login. */
export function signToken(userId: string, version = 0) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, v: version, exp: Date.now() + 7 * 86400000 })).toString('base64url');
  return `${payload}.${sign(payload).toString('base64url')}`;
}
/** What a token says, if this server signed it and it has not expired. No database, so it cannot tell whether the login was ended since. */
function readToken(token: string): { sub: string; v?: number } | null {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const given = Buffer.from(sig, 'base64url');
  const expected = sign(payload);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  return data.exp < Date.now() ? null : data;
}
export async function verifyToken(token: string): Promise<string | null> {
  const data = readToken(token);
  if (!data) return null;
  const user = (await pool.query('select token_version from users where id=$1', [data.sub])).rows[0];
  // Tokens signed before versions existed carry none and count as version 0.
  return user && user.token_version === (data.v ?? 0) ? data.sub : null;
}
const BANNED = 'Tài khoản đã bị khóa';
/** A token stays valid for days, so a ban is checked in the database wherever one is accepted. */
export async function assertNotBanned(userId: string) {
  const { rows } = await pool.query('select 1 from users where id=$1 and banned_at is not null', [userId]);
  if (rows.length) throw new GameError(BANNED, 403);
}
const bearer = (req: Request) => String(req.headers.authorization || '').replace('Bearer ', '');
export async function authMiddleware(req: Request, _res: Response, next: NextFunction) {
  const userId = await verifyToken(bearer(req));
  if (!userId) throw new GameError('Phiên đăng nhập không hợp lệ hoặc đã hết hạn', 401);
  await assertNotBanned(userId);
  (req as any).userId = userId;
  next();
}

/** Writes the new password and returns what ending the older logins needs, so nothing after the commit can fail on the database. */
async function replacePassword(client: PoolClient, userId: string, hash: string) {
  const version: number = (await client.query('update users set password_hash=$1,token_version=token_version+1 where id=$2 returning token_version', [hash, userId])).rows[0].token_version;
  await client.query('delete from password_resets where user_id=$1', [userId]);
  const characterIds: string[] = (await client.query('select id from characters where user_id=$1', [userId])).rows.map((r) => r.id);
  return { version, characterIds };
}

/** Throws the account's character out of the world, unless it is the session the player is changing the password from. */
async function endSessions(characterIds: string[], keepSessionId?: unknown) {
  for (const id of characterIds) {
    // Behind the same lock as joining, so a join that checked the old token has registered by now.
    await withCharacterLock(id, async () => {
      const online = onlineCharacters.get(id);
      if (online && online.sessionId !== keepSessionId) online.kick('Mật khẩu đã đổi, hãy đăng nhập lại');
    });
  }
}

// shortcut: counters live in memory and use req.ip, use Redis when running more than one server process.
const attempts = new Map<string, { count: number; resetAt: number }>();
setInterval(() => { for (const [k, v] of attempts) if (v.resetAt < Date.now()) attempts.delete(k); }, 60_000).unref();
function limit(key: string, max: number, windowMs: number, message = 'Thử quá nhiều lần, vui lòng đợi ít phút') {
  const now = Date.now();
  let entry = attempts.get(key);
  if (!entry || entry.resetAt < now) attempts.set(key, entry = { count: 0, resetAt: now + windowMs });
  if (++entry.count > max) throw new GameError(message, 429);
}
const WINDOW = 15 * 60_000;
// One press in the client costs up to 8 requests (the action, then the panel, story and bag again), so this is about 4 presses a second.
const API_MAX = 300, API_WINDOW = 10_000;
/** For every /api route: per account when signed in, so players behind one address do not share it, per address otherwise. */
export function limitApi(req: Request, _res: Response, next: NextFunction) {
  const token = readToken(bearer(req));
  // The version keeps a login that was ended from using up the limit of the account it belonged to.
  limit(token ? `api|${token.sub}|${token.v ?? 0}` : `api|${req.ip}`, API_MAX, API_WINDOW, 'Thao tác quá nhanh, vui lòng đợi vài giây');
  next();
}

function emailOf(body: any) {
  const email = text(body?.email, 'Email', 254, 3).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new GameError('Email không hợp lệ');
  return email;
}
function newPassword(value: unknown) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) throw new GameError('Mật khẩu phải dài 8–128 ký tự');
  return value;
}
const credentials = (body: any) => ({ email: emailOf(body), password: newPassword(body?.password) });
const conflict = (message: string) => (e: any) => { throw e?.code === '23505' || /unique|duplicate/i.test(e?.message) ? new GameError(message, 409) : e; };

// Links sent by mail: only the hash of the token is stored, and each works once.
const hashLinkToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
async function mailLink(table: 'password_resets' | 'email_verifications', userId: string, minutes: number, send: (token: string) => Promise<void>) {
  const token = crypto.randomBytes(32).toString('base64url');
  const hash = hashLinkToken(token);
  await pool.query(`insert into ${table}(token_hash,user_id,expires_at) values($1,$2,now() + make_interval(mins => $3))`, [hash, userId, minutes]);
  try { await send(token); } catch (e) {
    // Nobody got this link; the one from an earlier mail keeps working.
    await pool.query(`delete from ${table} where token_hash=$1`, [hash]);
    throw e;
  }
  // Only now retire older links. "Older" so that two requests at once cannot delete each other's.
  await pool.query(`delete from ${table} where user_id=$1 and expires_at < (select expires_at from ${table} where token_hash=$2)`, [userId, hash]);
}

const VERIFY_MINUTES = 24 * 60;
const mailVerifyLink = (userId: string, email: string) => mailLink('email_verifications', userId, VERIFY_MINUTES, (token) => sendVerifyMail(email, token));
/** These mails go to an address nobody has proven to own, so one player must not send many or use up the mail quota. */
const limitVerifyMail = (req: Request) => limit(`verify-mail|${req.ip}`, 10, WINDOW);
/** The first mail, on linking an email. It never holds up or fails the request: the player can ask for another. Returns whether one is on its way. */
function startVerification(req: Request, userId: string, email: string) {
  if (!mailReady()) return false;
  try { limitVerifyMail(req); } catch { return false; }
  void mailVerifyLink(userId, email).catch((e) => console.error('[auth] verification mail failed:', e.message));
  return true;
}

export const authRouter: Router = Router();
authRouter.post('/register', async (req, res) => {
  const { email, password } = credentials(req.body);
  limit(`signup|${req.ip}`, 100, WINDOW);
  const r = await pool.query('insert into users(email,password_hash) values($1,$2) returning id,email,is_guest', [email, await hashPassword(password)])
    .catch(conflict('Email đã được đăng ký'));
  startVerification(req, r.rows[0].id, email);
  res.status(201).json({ token: signToken(r.rows[0].id), user: r.rows[0] });
});
authRouter.post('/login', async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '').slice(0, 128);
  const key = `login|${req.ip}|${email}`;
  limit(`login|${req.ip}`, 100, WINDOW);
  limit(key, 10, WINDOW);
  const u = (await pool.query('select id,email,is_guest,password_hash,token_version,delete_after from users where email=$1', [email])).rows[0];
  // Hash even for unknown emails so response time does not reveal which ones exist.
  const ok = await verifyPassword(password, u?.password_hash ?? DUMMY_HASH);
  if (!u?.password_hash || !ok) throw new GameError('Email hoặc mật khẩu không đúng', 401);
  if (u.delete_after && u.delete_after <= new Date()) { // the sweep has not reached it yet
    await purgeAccount(u.id).catch((e) => console.error('[account] deletion failed, will retry:', u.id, e));
    throw new GameError('Email hoặc mật khẩu không đúng', 401);
  }
  attempts.delete(key);
  await assertNotBanned(u.id); // after the password, so it tells nothing to a stranger
  res.json({ token: signToken(u.id, u.token_version), user: { id: u.id, email: u.email, is_guest: u.is_guest } });
});
authRouter.post('/guest', async (req, res) => {
  limit(`signup|${req.ip}`, 100, WINDOW);
  const r = await pool.query('insert into users(is_guest) values(true) returning id,is_guest');
  res.status(201).json({ token: signToken(r.rows[0].id), user: r.rows[0] });
});
authRouter.post('/upgrade', authMiddleware, async (req, res) => {
  limit(`upgrade|${(req as any).userId}`, 10, WINDOW);
  const { email, password } = credentials(req.body);
  const r = await pool.query('update users set email=$1,password_hash=$2,is_guest=false where id=$3 and is_guest returning id,email,is_guest',
    [email, await hashPassword(password), (req as any).userId]).catch(conflict('Email đã được đăng ký'));
  if (!r.rows[0]) throw new GameError('Chỉ tài khoản khách mới nâng cấp được', 403);
  const mailed = startVerification(req, r.rows[0].id, email);
  res.json({ user: r.rows[0], message: 'Đã gắn email.' + (mailed ? ' Mở liên kết trong thư vừa gửi để xác nhận.' : '') });
});
authRouter.post('/verify-email/send', authMiddleware, async (req, res) => {
  const userId = (req as any).userId;
  const u = (await pool.query('select email,email_verified_at from users where id=$1', [userId])).rows[0];
  if (!u?.email) throw new GameError('Tài khoản chưa gắn email');
  if (u.email_verified_at) throw new GameError('Email đã được xác nhận');
  if (!mailReady()) throw new GameError('Máy chủ chưa bật gửi email, chưa xác nhận được', 503);
  limit(`verify-mail|${userId}`, 3, 4 * WINDOW, 'Đã gửi lại nhiều lần, vui lòng đợi một giờ');
  limitVerifyMail(req);
  await mailVerifyLink(userId, u.email).catch((e) => {
    console.error('[auth] verification mail failed:', e.message);
    throw new GameError('Chưa gửi được thư, hãy thử lại sau', 502);
  });
  res.json({ message: `Đã gửi thư xác nhận tới ${u.email} (hạn 24 giờ). Không thấy thì xem mục thư rác.` });
});
// No login needed: the link may be opened on another device.
authRouter.post('/verify-email', async (req, res) => {
  limit(`verify|${req.ip}`, 20, WINDOW);
  await tx(async (client) => {
    // Deleting is what makes the link single-use, also for two requests at once.
    const { rows } = await client.query('delete from email_verifications where token_hash=$1 and expires_at>now() returning user_id',
      [hashLinkToken(String(req.body?.token ?? ''))]);
    if (!rows[0]) throw new GameError('Liên kết đã dùng hoặc đã hết hạn. Nếu email chưa xác nhận, vào game và gửi lại thư ở mục Tài khoản');
    await client.query('update users set email_verified_at=coalesce(email_verified_at, now()) where id=$1', [rows[0].user_id]);
    await client.query('delete from email_verifications where user_id=$1', [rows[0].user_id]);
  });
  res.json({ message: 'Đã xác nhận email.' });
});

// Asking only schedules the deletion, so the player can still sign in and take it back.
authRouter.post('/delete-account', authMiddleware, async (req, res) => {
  const userId = (req as any).userId;
  limit(`delete|${userId}`, 10, WINDOW);
  const u = (await pool.query('select is_guest,password_hash from users where id=$1', [userId])).rows[0];
  if (!u) throw new GameError('Tài khoản không tồn tại', 401);
  if (!u.is_guest) {
    const password = String(req.body?.password ?? '').slice(0, 128);
    if (!(await verifyPassword(password, u.password_hash ?? DUMMY_HASH))) throw new GameError('Mật khẩu không đúng', 403);
  } else { // a guest has no password: typing the character's name stands in for it
    const c = (await pool.query('select name from characters where user_id=$1', [userId])).rows[0];
    if (c && String(req.body?.name ?? '').normalize('NFC').trim() !== c.name) throw new GameError('Tên nhân vật không khớp', 403);
  }
  // Asking again keeps the first date.
  const r = await pool.query(`update users set delete_after=coalesce(delete_after, now() + make_interval(days => $2))
    where id=$1 returning delete_after`, [userId, DELETION_GRACE_DAYS]);
  res.json({ deleteAt: r.rows[0].delete_after });
});
authRouter.post('/delete-account/cancel', authMiddleware, async (req, res) => {
  const r = await pool.query('update users set delete_after=null where id=$1 and delete_after > now() returning id', [(req as any).userId]);
  if (!r.rows[0]) throw new GameError('Không có yêu cầu xóa nào để hủy');
  res.json({ ok: true });
});

authRouter.post('/password', authMiddleware, async (req, res) => {
  const userId = (req as any).userId;
  limit(`password|${userId}`, 10, WINDOW);
  const password = newPassword(req.body?.password);
  const old = (await pool.query('select password_hash from users where id=$1', [userId])).rows[0]?.password_hash;
  if (!old) throw new GameError('Tài khoản khách chưa có mật khẩu, hãy gắn email trước', 403);
  // Not 401: the client takes that as a dead login.
  if (!await verifyPassword(String(req.body?.oldPassword ?? '').slice(0, 128), old)) throw new GameError('Mật khẩu cũ không đúng', 403);
  const hash = await hashPassword(password);
  const { version, characterIds } = await tx(async (client) => {
    const r = await client.query('select id from users where id=$1 and password_hash=$2 for update', [userId, old]);
    if (!r.rows[0]) throw new GameError('Mật khẩu vừa được đổi ở nơi khác', 409);
    return replacePassword(client, userId, hash);
  });
  await endSessions(characterIds, req.body?.sessionId);
  res.json({ token: signToken(userId, version), message: 'Đã đổi mật khẩu. Nơi khác đang đăng nhập đã bị thoát.' });
});

const RESET_MINUTES = 30;
async function mailResetLink(email: string) {
  const user = (await pool.query('select id from users where email=$1 and password_hash is not null', [email])).rows[0];
  if (user) await mailLink('password_resets', user.id, RESET_MINUTES, (token) => sendResetMail(email, token));
}
authRouter.post('/forgot', (req, res) => {
  const email = emailOf(req.body);
  // Both limits count unknown addresses too, so a 429 says nothing about who is registered.
  limit(`forgot|${req.ip}`, 10, WINDOW);
  limit(`forgot-mail|${email}`, 3, 4 * WINDOW);
  if (!mailReady()) throw new GameError('Máy chủ chưa bật gửi email, chưa lấy lại mật khẩu được', 503);
  res.json({ message: `Nếu email này đã đăng ký, liên kết đặt lại mật khẩu sẽ tới trong ít phút (hạn ${RESET_MINUTES} phút).` });
  // Looked up after answering, so response time does not reveal it either.
  void mailResetLink(email).catch((e) => console.error('[auth] reset mail failed:', e.message));
});
authRouter.post('/reset', async (req, res) => {
  limit(`reset|${req.ip}`, 20, WINDOW);
  const hash = await hashPassword(newPassword(req.body?.password));
  const { characterIds, kept } = await tx(async (client) => {
    // Deleting is what makes the link single-use, also for two requests at once.
    const { rows } = await client.query('delete from password_resets where token_hash=$1 and expires_at>now() returning user_id',
      [hashLinkToken(String(req.body?.token ?? ''))]);
    if (!rows[0]) throw new GameError('Liên kết đã dùng hoặc đã hết hạn, hãy yêu cầu lại');
    const replaced = await replacePassword(client, rows[0].user_id, hash);
    // Owning the mailbox outranks knowing the old password, which is all it took to ask for the deletion.
    const cancelled = await client.query('update users set delete_after=null where id=$1 and delete_after > now()', [rows[0].user_id]);
    return { ...replaced, kept: cancelled.rowCount! > 0 };
  });
  await endSessions(characterIds);
  res.json({ message: 'Đã đặt mật khẩu mới, hãy đăng nhập.' + (kept ? ' Lệnh xóa tài khoản đã được hủy.' : '') });
});

const WEAPONS = ['Kiếm', 'Đao', 'Thương', 'Trượng', 'Quyền', 'Cung', 'Quạt', 'Bút'];
const PART_NAMES: Record<Part, string> = { hair: 'Kiểu tóc', face: 'Khuôn mặt', robe: 'Màu áo' };
authRouter.post('/character', authMiddleware, async (req, res) => {
  const userId = (req as any).userId;
  const { gender, weapon } = req.body ?? {};
  const name = text(req.body?.name, 'Tên', 24, 2);
  if (containsBannedWord(name)) throw new GameError('Tên nhân vật chứa từ cấm');
  if (!/^[\p{L}\p{M}\p{N} _-]+$/u.test(name)) throw new GameError('Tên chỉ gồm chữ, số, dấu cách, _ và -');
  const g = gender === 'male' ? 'nam' : gender === 'female' ? 'nữ' : gender;
  if (!['nam', 'nữ'].includes(g)) throw new GameError('Giới tính phải là nam hoặc nữ');
  if (!WEAPONS.includes(weapon)) throw new GameError('Vũ khí phải là một trong: ' + WEAPONS.join(', '));
  for (const part of PARTS) {
    const value = req.body[part];
    if (value !== undefined && !isChoice(part, value)) throw new GameError(`${PART_NAMES[part]} phải là một trong: ${APPEARANCE[part].join(', ')}`);
  }
  const character = await tx(async (client) => {
    // Locking the user row makes "one character per account" hold for simultaneous requests too.
    const user = await client.query('select id from users where id=$1 for update', [userId]);
    if (!user.rows[0]) throw new GameError('Tài khoản không tồn tại', 401);
    if ((await client.query('select id from characters where user_id=$1', [userId])).rows[0]) throw new GameError('Tài khoản đã có nhân vật', 409);
    const r = await client.query('insert into characters(user_id,name,gender,weapon,onboarding_step,state) values($1,$2,$3,$4,0,$5) returning *',
      [userId, name, g, weapon, JSON.stringify({ inventory: { 'Linh Thảo': 1, 'Hồi Xuân Đan': 1 }, daoAnh: ['Lâm Nghịch', 'Uyển Nhi'], appearance: appearanceOf(req.body) })])
      .catch(conflict('Tên nhân vật đã có người dùng'));
    return r.rows[0];
  });
  res.status(201).json({ character });
});
authRouter.get('/character', authMiddleware, async (req, res) => {
  const userId = (req as any).userId;
  const r = await pool.query('select * from characters where user_id=$1 order by created_at limit 1', [userId]);
  if (r.rows[0]) r.rows[0].state.appearance = appearanceOf(r.rows[0].state.appearance); // made before there was a choice
  const u = (await pool.query('select is_guest,email,email_verified_at,is_admin,delete_after from users where id=$1', [userId])).rows[0];
  if (!u) throw new GameError('Tài khoản không tồn tại', 401); // deleted since the token was checked
  res.json({ character: r.rows[0] ?? null, guest: u.is_guest, email: u.email, emailVerified: Boolean(u.email_verified_at), mailReady: mailReady(), admin: u.is_admin, deleteAt: u.delete_after });
});
