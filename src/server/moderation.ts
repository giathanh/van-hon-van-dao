// Player side: block and report. Admin side (users.is_admin): read reports, mute, ban, and a log of all of it.
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { PoolClient } from 'pg';
import { authMiddleware } from './auth.js';
import { listUsers, userDetails } from './admin-users.js';
import { recentChat } from './chat.js';
import { GameError, amount, myCharacterId, onlineCharacters, text, tx, uuid, withCharacters } from './character.js';
import { pool } from './db.js';
import { activeAnnouncement, removeAnnouncement, sendAnnouncement } from './announcement.js';
import { donateOpen, setDonateOpen } from './donate.js';
import { playerStats } from './player-stats.js';
import { metricsReport } from './metrics.js';
import { ANNOUNCEMENT_KINDS, BLOCK_LIMIT, MUTE_MAX_MINUTES, REPORT_DAILY_LIMIT, REPORT_REASONS, type Announcement } from './moderation-rules.js';

export const moderationRouter: Router = Router();
moderationRouter.use(authMiddleware);

type Queryable = Pick<PoolClient, 'query'>;

/** For anything one player sends to another. Throws when either of the two has blocked the other. */
export async function assertCanContact(me: string, other: string, db: Queryable = pool) {
  const { rows } = await db.query<{ blocker_id: string }>(`select blocker_id from blocks
    where (blocker_id=$1 and blocked_id=$2) or (blocker_id=$2 and blocked_id=$1)`, [me, other]);
  if (rows.some(row => row.blocker_id === me)) throw new GameError('Bạn đang chặn người này, hãy bỏ chặn trước', 403);
  if (rows.length) throw new GameError('Người này không nhận tin từ bạn', 403);
}

async function target(name: unknown) {
  const wanted = text(name, 'Tên', 24);
  const { rows } = await pool.query<{ id: string; name: string; user_id: string; is_admin: boolean }>(
    'select c.id, c.name, c.user_id, u.is_admin from characters c join users u on u.id=c.user_id where c.name=$1', [wanted]);
  if (!rows[0]) throw new GameError(`Không có nhân vật tên ${wanted}`, 404);
  return rows[0];
}
const myId = (req: Request) => myCharacterId((req as any).userId);

moderationRouter.get('/blocks', async (req, res) => {
  const { rows } = await pool.query<{ name: string }>(`select c.name from blocks b join characters c on c.id=b.blocked_id
    where b.blocker_id=$1 order by c.name`, [await myId(req)]);
  res.json({ blocked: rows.map(row => row.name) });
});
moderationRouter.post('/block', async (req, res) => {
  const me = await myId(req), other = await target(req.body?.name);
  if (other.id === me) throw new GameError('Không thể tự chặn mình');
  // Both rows are locked, so a friend invitation cannot slip in between the two statements.
  await withCharacters([me, other.id], async (_chars, client) => {
    const { rows } = await client.query('select count(*) from blocks where blocker_id=$1 and blocked_id<>$2', [me, other.id]);
    if (Number(rows[0].count) >= BLOCK_LIMIT) throw new GameError(`Chỉ chặn được tối đa ${BLOCK_LIMIT} người`, 409);
    await client.query('insert into blocks(blocker_id,blocked_id) values($1,$2) on conflict do nothing', [me, other.id]);
    await client.query(`delete from party_invites i using parties p where i.party_id=p.id and
      ((p.leader_character_id=$1 and i.invitee_id=$2) or (p.leader_character_id=$2 and i.invitee_id=$1))`, [me, other.id]);
    await client.query(`delete from guild_applications a using guilds g where a.guild_id=g.id and
      ((g.leader_character_id=$1 and a.applicant_id=$2) or (g.leader_character_id=$2 and a.applicant_id=$1))`, [me, other.id]);
    await client.query('delete from friendships where (sender_id=$1 and receiver_id=$2) or (sender_id=$2 and receiver_id=$1)', [me, other.id]);
  });
  // The character rows did not change, so the rooms have to be told to read the lists again.
  await Promise.all([me, other.id].map(async id => onlineCharacters.get(id)?.reload()));
  res.json({ message: `đã chặn ${other.name}` });
});
moderationRouter.post('/unblock', async (req, res) => {
  const me = await myId(req), other = await target(req.body?.name);
  await pool.query('delete from blocks where blocker_id=$1 and blocked_id=$2', [me, other.id]);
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
    const { rows } = await client.query<{ sent: string; same: string }>(`select count(*) as sent, count(*) filter (where target_id=$2) as same
      from reports where reporter_id=$1 and created_at > now() - interval '24 hours'`, [c.id, other.id]);
    if (Number(rows[0].same)) throw new GameError('Bạn đã báo cáo người này trong 24 giờ qua', 429);
    if (Number(rows[0].sent) >= REPORT_DAILY_LIMIT) throw new GameError(`Mỗi 24 giờ gửi tối đa ${REPORT_DAILY_LIMIT} báo cáo`, 429);
    // The evidence is taken from the server's own memory and mail table, never from the request.
    const mails = await client.query<{ body: string; created_at: Date }>(
      `select body, created_at from mails where from_name=$1 and to_name=$2 and body<>'' order by created_at desc limit 5`, [other.name, c.name]);
    const chat = [...recentChat(other.id, c.id),
      ...mails.rows.map(mail => ({ channel: 'mail', text: mail.body, at: mail.created_at.getTime() }))].sort((a, b) => a.at - b.at);
    await client.query('insert into reports(reporter_id,target_id,reporter_name,target_name,reason,detail,chat) values($1,$2,$3,$4,$5,$6,$7)',
      [c.id, other.id, c.name, other.name, reason, detail, JSON.stringify(chat)]);
  });
  res.status(201).json({ message: `đã gửi báo cáo về ${other.name}` });
});

const admin = Router();
moderationRouter.use('/admin', admin);
admin.use(async (req: Request, _res: Response, next: NextFunction) => {
  const { rows } = await pool.query('select 1 from users where id=$1 and is_admin', [(req as any).userId]);
  if (!rows.length) throw new GameError('Bạn không có quyền quản trị', 403);
  next();
});
admin.get('/overview', async (_req, res) => {
  const metrics = await metricsReport();
  const { rows } = await pool.query<{ count: number }>('select count(*) as count from reports where resolved_at is null');
  res.json({ ...metrics, pendingReports: rows[0].count });
});
admin.get('/retention', async (_req, res) => { res.json(await playerStats()); });
admin.get('/users', async (req, res) => { res.json(await listUsers(req.query)); });
admin.get('/users/:id', async (req, res) => { res.json(await userDetails(req.params.id)); });

type Target = Awaited<ReturnType<typeof target>>;
const log = (db: Queryable, req: Request, action: string, who: { id: string | null; name: string }, note: string, until: Date | null = null) =>
  db.query('insert into moderation_log(admin_user_id,action,target_character_id,target_name,note,until_at) values($1,$2,$3,$4,$5,$6)',
    [(req as any).userId, action, who.id, who.name, note, until]);
/** Changes the target's account and writes the log entry in one transaction. Admins cannot be punished from here, but a sanction from before the appointment can be lifted. */
async function sanction(req: Request, action: string, sql: string, values: unknown[], note: string, until: Date | null = null): Promise<Target> {
  const who = await target(req.body?.name);
  // A stale directory row must not sanction a new account that reused the name.
  if (req.body.userId !== undefined && uuid(req.body.userId) !== who.user_id) {
    throw new GameError('Tài khoản đã thay đổi, hãy tải lại danh sách', 409);
  }
  if (who.is_admin && (action === 'mute' || action === 'ban')) throw new GameError('Không thể xử phạt tài khoản quản trị', 403);
  await tx(async (client) => {
    await client.query(sql, [who.user_id, ...values]);
    await log(client, req, action, who, note, until);
  });
  return who;
}
const note = (req: Request) => text(req.body?.note ?? '', 'Ghi chú', 200, 0);

admin.get('/reports', async (_req, res) => {
  const { rows } = await pool.query(`select id, reporter_name, target_name, reason, detail, chat, created_at from reports
    where resolved_at is null order by created_at limit 50`);
  res.json({ reports: rows });
});
admin.get('/sanctions', async (_req, res) => {
  const { rows } = await pool.query(`select c.name, u.banned_at is not null as banned,
      case when u.muted_until > now() then u.muted_until end as muted_until
    from users u join characters c on c.user_id=u.id where u.banned_at is not null or u.muted_until > now() order by c.name limit 100`);
  res.json({ sanctions: rows });
});
admin.get('/log', async (_req, res) => {
  const { rows } = await pool.query(`select l.action, l.target_name, l.note, l.until_at, l.created_at, coalesce(c.name, u.email, 'đã xóa') as admin_name
    from moderation_log l left join users u on u.id=l.admin_user_id left join characters c on c.user_id=u.id order by l.id desc limit 50`);
  res.json({ log: rows });
});
admin.post('/resolve', async (req, res) => {
  const id = uuid(req.body?.id), remark = note(req);
  await tx(async (client) => {
    const { rows } = await client.query('update reports set resolved_at=now() where id=$1 and resolved_at is null returning target_id, target_name', [id]);
    if (!rows[0]) throw new GameError('Báo cáo không tồn tại hoặc đã xử lý', 409);
    await log(client, req, 'resolve', { id: rows[0].target_id, name: rows[0].target_name }, remark);
  });
  res.json({ message: 'đã đóng báo cáo' });
});
admin.post('/mute', async (req, res) => {
  const minutes = amount(req.body?.minutes);
  if (minutes > MUTE_MAX_MINUTES) throw new GameError(`Cấm chat tối đa ${MUTE_MAX_MINUTES} phút`);
  const until = new Date(Date.now() + minutes * 60_000);
  const who = await sanction(req, 'mute', 'update users set muted_until=$2 where id=$1', [until], note(req), until);
  await onlineCharacters.get(who.id)?.reload();
  res.json({ message: `đã cấm chat ${who.name}` });
});
admin.post('/unmute', async (req, res) => {
  const who = await sanction(req, 'unmute', 'update users set muted_until=null where id=$1', [], note(req));
  await onlineCharacters.get(who.id)?.reload();
  res.json({ message: `đã bỏ cấm chat ${who.name}` });
});
admin.post('/ban', async (req, res) => {
  const who = await sanction(req, 'ban', 'update users set banned_at=now() where id=$1', [], note(req));
  onlineCharacters.get(who.id)?.kick('Tài khoản đã bị khóa');
  res.json({ message: `đã khóa tài khoản ${who.name}` });
});
admin.post('/unban', async (req, res) => {
  const who = await sanction(req, 'unban', 'update users set banned_at=null where id=$1', [], note(req));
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
