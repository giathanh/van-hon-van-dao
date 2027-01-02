// Player side: block and report. Admin side (users.is_admin): read reports, mute, ban, and a log of all of it.
import { Router, type NextFunction, type Request, type Response } from 'express';
import { sql, type UpdateObject } from 'kysely';
import { authMiddleware } from './auth.js';
import { listUsers, userDetails } from './admin-users.js';
import { recentChat } from './chat.js';
import { GameError, amount, myCharacterId, onlineCharacters, text, tx, uuid, withCharacters } from './character.js';
import { pool } from './db.js';
import type { DB } from './db-types.js';
import { qb, run, type Queryable } from './query.js';
import { activeAnnouncement, removeAnnouncement, sendAnnouncement } from './announcement.js';
import { donateOpen, setDonateOpen } from './donate.js';
import { playerStats } from './player-stats.js';
import { metricsReport } from './metrics.js';
import { ANNOUNCEMENT_KINDS, BLOCK_LIMIT, MUTE_MAX_MINUTES, REPORT_DAILY_LIMIT, REPORT_REASONS, type Announcement } from './moderation-rules.js';

export const moderationRouter: Router = Router();
moderationRouter.use(authMiddleware);

const now = sql<Date>`now()`;

/** For anything one player sends to another. Throws when either of the two has blocked the other. */
export async function assertCanContact(me: string, other: string, db: Queryable = pool) {
  const rows = await run(db, qb.selectFrom('blocks').select('blocker_id').where(eb => eb.or([
    eb.and({ blocker_id: me, blocked_id: other }),
    eb.and({ blocker_id: other, blocked_id: me }),
  ])));
  if (rows.some(row => row.blocker_id === me)) throw new GameError('Bạn đang chặn người này, hãy bỏ chặn trước', 403);
  if (rows.length) throw new GameError('Người này không nhận tin từ bạn', 403);
}

async function target(name: unknown) {
  const wanted = text(name, 'Tên', 24);
  const [found] = await run(pool, qb.selectFrom('characters as c').innerJoin('users as u', 'u.id', 'c.user_id')
    .select(['c.id', 'c.name', 'c.user_id', 'u.is_admin']).where('c.name', '=', wanted));
  if (!found) throw new GameError(`Không có nhân vật tên ${wanted}`, 404);
  return found;
}
const myId = (req: Request) => myCharacterId((req as any).userId);

moderationRouter.get('/blocks', async (req, res) => {
  const rows = await run(pool, qb.selectFrom('blocks as b').innerJoin('characters as c', 'c.id', 'b.blocked_id')
    .select('c.name').where('b.blocker_id', '=', await myId(req)).orderBy('c.name'));
  res.json({ blocked: rows.map(row => row.name) });
});
moderationRouter.post('/block', async (req, res) => {
  const me = await myId(req), other = await target(req.body?.name);
  if (other.id === me) throw new GameError('Không thể tự chặn mình');
  // Both rows are locked, so a friend invitation cannot slip in between the two statements.
  await withCharacters([me, other.id], async (_chars, client) => {
    const [{ count }] = await run(client, qb.selectFrom('blocks').select(eb => eb.fn.countAll<number>().as('count'))
      .where('blocker_id', '=', me).where('blocked_id', '<>', other.id));
    if (count >= BLOCK_LIMIT) throw new GameError(`Chỉ chặn được tối đa ${BLOCK_LIMIT} người`, 409);
    await run(client, qb.insertInto('blocks').values({ blocker_id: me, blocked_id: other.id }).onConflict(oc => oc.doNothing()));
    await run(client, qb.deleteFrom('party_invites as i').using('parties as p').whereRef('i.party_id', '=', 'p.id').where(eb => eb.or([
      eb.and({ 'p.leader_character_id': me, 'i.invitee_id': other.id }),
      eb.and({ 'p.leader_character_id': other.id, 'i.invitee_id': me }),
    ])));
    await run(client, qb.deleteFrom('guild_applications as a').using('guilds as g').whereRef('a.guild_id', '=', 'g.id').where(eb => eb.or([
      eb.and({ 'g.leader_character_id': me, 'a.applicant_id': other.id }),
      eb.and({ 'g.leader_character_id': other.id, 'a.applicant_id': me }),
    ])));
    await run(client, qb.deleteFrom('friendships').where(eb => eb.or([
      eb.and({ sender_id: me, receiver_id: other.id }),
      eb.and({ sender_id: other.id, receiver_id: me }),
    ])));
  });
  // The character rows did not change, so the rooms have to be told to read the lists again.
  await Promise.all([me, other.id].map(async id => onlineCharacters.get(id)?.reload()));
  res.json({ message: `đã chặn ${other.name}` });
});
moderationRouter.post('/unblock', async (req, res) => {
  const me = await myId(req), other = await target(req.body?.name);
  await run(pool, qb.deleteFrom('blocks').where('blocker_id', '=', me).where('blocked_id', '=', other.id));
  await onlineCharacters.get(me)?.reload();
  res.json({ message: `đã bỏ chặn ${other.name}` });
});

moderationRouter.post('/report', async (req, res) => {
  const reason = req.body?.reason;
  if (!REPORT_REASONS.includes(reason)) throw new GameError('Lý do: ' + REPORT_REASONS.join(', '));
  const detail = text(req.body?.detail ?? '', 'Mô tả', 300, 0);
  const other = await target(req.body?.name);
  const me = await myId(req);
  if (other.id === me) throw new GameError('Không thể tự báo cáo mình');
  // The report's foreign keys lock both characters, so both are locked up front in id order: two players
  // reporting each other would deadlock otherwise. The reporter's lock also keeps the limits true.
  await withCharacters([me, other.id], async (chars, client) => {
    const c = chars.get(me)!;
    const [{ sent, same }] = await run(client, qb.selectFrom('reports')
      .select(eb => [eb.fn.countAll<number>().as('sent'), eb.fn.countAll<number>().filterWhere('target_id', '=', other.id).as('same')])
      .where('reporter_id', '=', c.id).where('created_at', '>', sql<Date>`now() - interval '24 hours'`));
    if (same) throw new GameError('Bạn đã báo cáo người này trong 24 giờ qua', 429);
    if (sent >= REPORT_DAILY_LIMIT) throw new GameError(`Mỗi 24 giờ gửi tối đa ${REPORT_DAILY_LIMIT} báo cáo`, 429);
    // The evidence is taken from the server's own memory and mail table, never from the request.
    const mails = await run(client, qb.selectFrom('mails').select(['body', 'created_at'])
      .where('from_name', '=', other.name).where('to_name', '=', c.name).where('body', '<>', '').orderBy('created_at', 'desc').limit(5));
    const chat = [...recentChat(other.id, c.id),
      ...mails.map(mail => ({ channel: 'mail', text: mail.body, at: mail.created_at.getTime() }))].sort((a, b) => a.at - b.at);
    await run(client, qb.insertInto('reports').values({
      reporter_id: c.id, target_id: other.id, reporter_name: c.name, target_name: other.name, reason, detail, chat: JSON.stringify(chat),
    }));
  });
  res.status(201).json({ message: `đã gửi báo cáo về ${other.name}` });
});

const admin = Router();
moderationRouter.use('/admin', admin);
admin.use(async (req: Request, _res: Response, next: NextFunction) => {
  const rows = await run(pool, qb.selectFrom('users').select('id').where('id', '=', (req as any).userId).where('is_admin', '=', true));
  if (!rows.length) throw new GameError('Bạn không có quyền quản trị', 403);
  next();
});
admin.get('/overview', async (_req, res) => {
  const metrics = await metricsReport();
  const [{ count }] = await run(pool, qb.selectFrom('reports').select(eb => eb.fn.countAll<number>().as('count')).where('resolved_at', 'is', null));
  res.json({ ...metrics, pendingReports: count });
});
admin.get('/retention', async (_req, res) => { res.json(await playerStats()); });
admin.get('/users', async (req, res) => { res.json(await listUsers(req.query)); });
admin.get('/users/:id', async (req, res) => { res.json(await userDetails(req.params.id)); });

type Target = Awaited<ReturnType<typeof target>>;
const log = (db: Queryable, req: Request, action: string, who: { id: string | null; name: string }, note: string, until: Date | null = null) =>
  run(db, qb.insertInto('moderation_log').values({
    admin_user_id: (req as any).userId, action, target_character_id: who.id, target_name: who.name, note, until_at: until,
  }));
/** Changes the target's account and writes the log entry in one transaction. Admins cannot be punished from here, but a sanction from before the appointment can be lifted. */
async function sanction(req: Request, action: string, change: UpdateObject<DB, 'users'>, note: string, until: Date | null = null): Promise<Target> {
  const who = await target(req.body?.name);
  // A stale directory row must not sanction a new account that reused the name.
  if (req.body.userId !== undefined && uuid(req.body.userId) !== who.user_id) {
    throw new GameError('Tài khoản đã thay đổi, hãy tải lại danh sách', 409);
  }
  if (who.is_admin && (action === 'mute' || action === 'ban')) throw new GameError('Không thể xử phạt tài khoản quản trị', 403);
  await tx(async (client) => {
    await run(client, qb.updateTable('users').set(change).where('id', '=', who.user_id));
    await log(client, req, action, who, note, until);
  });
  return who;
}
const note = (req: Request) => text(req.body?.note ?? '', 'Ghi chú', 200, 0);

admin.get('/reports', async (_req, res) => {
  const reports = await run(pool, qb.selectFrom('reports')
    .select(['id', 'reporter_name', 'target_name', 'reason', 'detail', 'chat', 'created_at'])
    .where('resolved_at', 'is', null).orderBy('created_at').limit(50));
  res.json({ reports });
});
admin.get('/sanctions', async (_req, res) => {
  const sanctions = await run(pool, qb.selectFrom('users as u').innerJoin('characters as c', 'c.user_id', 'u.id')
    .select(eb => ['c.name', eb('u.banned_at', 'is not', null).as('banned'),
      eb.case().when('u.muted_until', '>', now).then(eb.ref('u.muted_until')).end().as('muted_until')])
    .where(eb => eb.or([eb('u.banned_at', 'is not', null), eb('u.muted_until', '>', now)]))
    .orderBy('c.name').limit(100));
  res.json({ sanctions });
});
admin.get('/log', async (_req, res) => {
  const entries = await run(pool, qb.selectFrom('moderation_log as l')
    .leftJoin('users as u', 'u.id', 'l.admin_user_id').leftJoin('characters as c', 'c.user_id', 'u.id')
    .select(eb => ['l.action', 'l.target_name', 'l.note', 'l.until_at', 'l.created_at',
      eb.fn.coalesce('c.name', 'u.email', eb.val('đã xóa')).as('admin_name')])
    .orderBy('l.id', 'desc').limit(50));
  res.json({ log: entries });
});
admin.post('/resolve', async (req, res) => {
  const id = uuid(req.body?.id), remark = note(req);
  await tx(async (client) => {
    const [report] = await run(client, qb.updateTable('reports').set({ resolved_at: now })
      .where('id', '=', id).where('resolved_at', 'is', null).returning(['target_id', 'target_name']));
    if (!report) throw new GameError('Báo cáo không tồn tại hoặc đã xử lý', 409);
    await log(client, req, 'resolve', { id: report.target_id, name: report.target_name }, remark);
  });
  res.json({ message: 'đã đóng báo cáo' });
});
admin.post('/mute', async (req, res) => {
  const minutes = amount(req.body?.minutes);
  if (minutes > MUTE_MAX_MINUTES) throw new GameError(`Cấm chat tối đa ${MUTE_MAX_MINUTES} phút`);
  const until = new Date(Date.now() + minutes * 60_000);
  const who = await sanction(req, 'mute', { muted_until: until }, note(req), until);
  await onlineCharacters.get(who.id)?.reload();
  res.json({ message: `đã cấm chat ${who.name}` });
});
admin.post('/unmute', async (req, res) => {
  const who = await sanction(req, 'unmute', { muted_until: null }, note(req));
  await onlineCharacters.get(who.id)?.reload();
  res.json({ message: `đã bỏ cấm chat ${who.name}` });
});
admin.post('/ban', async (req, res) => {
  const who = await sanction(req, 'ban', { banned_at: now }, note(req));
  onlineCharacters.get(who.id)?.kick('Tài khoản đã bị khóa');
  res.json({ message: `đã khóa tài khoản ${who.name}` });
});
admin.post('/unban', async (req, res) => {
  const who = await sanction(req, 'unban', { banned_at: null }, note(req));
  res.json({ message: `đã mở khóa ${who.name}` });
});

const everyone = { id: null, name: 'toàn server' };
const announced = (a: Announcement) => `${ANNOUNCEMENT_KINDS[a.kind] ?? a.kind}: ${a.text}`;
admin.get('/announcement', (_req, res) => { res.json({ announcement: activeAnnouncement() }); });
admin.post('/announcement', async (req, res) => {
  const announcement = await sendAnnouncement(req.body, (db, a) => log(db, req, 'announce', everyone, announced(a), new Date(a.expiresAt)));
  res.status(201).json({ message: 'đã gửi thông báo toàn server', announcement });
});
admin.post('/announcement/remove', async (req, res) => {
  await removeAnnouncement(req.body?.id, (db, a) => log(db, req, 'unannounce', everyone, announced(a)));
  res.json({ message: 'đã gỡ thông báo' });
});

admin.get('/donate', async (_req, res) => { res.json({ enabled: await donateOpen() }); });
admin.post('/donate', async (req, res) => {
  const enabled = req.body?.enabled;
  if (typeof enabled !== 'boolean') throw new GameError('Trạng thái không hợp lệ');
  await setDonateOpen(enabled, db => log(db, req, enabled ? 'donate_on' : 'donate_off', { id: null, name: 'trang Ủng hộ' }, ''));
  res.json({ message: enabled ? 'đã bật trang Ủng hộ' : 'đã tắt trang Ủng hộ' });
});
