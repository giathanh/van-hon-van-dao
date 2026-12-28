// The server-wide announcement of the admins. The database holds it; every room of this process shows the copy in memory.
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { GameError, amount, pick, text, tx, uuid } from './character.js';
import { pool } from './db.js';
import { ANNOUNCEMENT_COOLDOWN_MS, ANNOUNCEMENT_KINDS, ANNOUNCEMENT_MAX_LENGTH, ANNOUNCEMENT_MAX_MINUTES, type Announcement } from './moderation-rules.js';

type Row = { id: string; kind: string; text: string; created_at: Date; expires_at: Date; removed_at: Date | null };
type Log = (db: PoolClient, announcement: Announcement) => Promise<unknown>;

let current: Announcement | null = null, encoded = '';
function show(next: Announcement | null) {
  current = next;
  encoded = next ? JSON.stringify(next) : '';
}
const fromRow = (row: Row): Announcement => ({ id: row.id, kind: row.kind, text: row.text, expiresAt: row.expires_at.getTime() });

// One change at a time, from the transaction to the copy in memory, so memory never ends up behind the database.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.catch(() => {});
  return next;
}

/** The announcement in force, or null. */
export function activeAnnouncement(): Announcement | null {
  if (current && current.expiresAt <= Date.now()) show(null);
  return current;
}
/** What WorldState.announcement carries: the announcement as JSON, or ''. */
export function announcementState(): string {
  activeAnnouncement();
  return encoded;
}

export function loadAnnouncement() {
  return inTurn(async () => {
    const { rows } = await pool.query<Row>('select * from server_announcement where removed_at is null and expires_at > now()');
    show(rows[0] ? fromRow(rows[0]) : null);
  });
}

export async function sendAnnouncement(body: any, log: Log): Promise<Announcement> {
  // One line: line breaks and control characters have no place on the banner.
  const words = text(typeof body?.text === 'string' ? body.text.replace(/[\s\p{Cc}]+/gu, ' ') : body?.text, 'Nội dung', ANNOUNCEMENT_MAX_LENGTH);
  pick(ANNOUNCEMENT_KINDS, body?.kind, 'Loại thông báo');
  const minutes = amount(body?.minutes);
  if (minutes > ANNOUNCEMENT_MAX_MINUTES) throw new GameError(`Thời hạn hiển thị tối đa ${ANNOUNCEMENT_MAX_MINUTES} phút`);
  return inTurn(async () => {
    const sent = await tx(async (db) => {
      const { rows } = await db.query<Row>('select * from server_announcement for update');
      const now = Date.now();
      const wait = rows[0] ? rows[0].created_at.getTime() + ANNOUNCEMENT_COOLDOWN_MS - now : 0;
      if (wait > 0) throw new GameError(`Vừa gửi thông báo, hãy chờ ${Math.ceil(wait / 1000)} giây`, 429);
      const next: Announcement = { id: randomUUID(), kind: body.kind, text: words, expiresAt: now + minutes * 60_000 };
      await db.query(`insert into server_announcement(id,kind,text,created_at,expires_at) values($1,$2,$3,$4,$5)
        on conflict (singleton) do update set id=excluded.id, kind=excluded.kind, text=excluded.text,
        created_at=excluded.created_at, expires_at=excluded.expires_at, removed_at=null`,
      [next.id, next.kind, next.text, new Date(now), new Date(next.expiresAt)]);
      await log(db, next);
      return next;
    });
    show(sent);
    return sent;
  });
}

/** Takes down the announcement the admin was looking at, never a newer one that replaced it meanwhile. */
export async function removeAnnouncement(id: unknown, log: Log) {
  const wanted = uuid(id);
  await inTurn(async () => {
    await tx(async (db) => {
      const { rows } = await db.query<Row>(`update server_announcement set removed_at=now()
        where id=$1 and removed_at is null and expires_at > now() returning *`, [wanted]);
      if (!rows[0]) throw new GameError('Thông báo đã hết hạn hoặc đã thay đổi, hãy tải lại', 409);
      await log(db, fromRow(rows[0]));
    });
    show(null);
  });
}
