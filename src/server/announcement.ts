// The server-wide announcement of the admins. The database holds it; every room of this process shows the copy in memory.
import { randomUUID } from 'node:crypto';
import type { Selectable } from 'kysely';
import type { PoolClient } from 'pg';
import { GameError, amount, pick, text, tx, uuid } from './character.js';
import { pool } from './db.js';
import type { ServerAnnouncement } from './db-types.js';
import { first, now, qb, run } from './query.js';
import { ANNOUNCEMENT_COOLDOWN_MS, ANNOUNCEMENT_KINDS, ANNOUNCEMENT_MAX_LENGTH, ANNOUNCEMENT_MAX_MINUTES, type Announcement } from './moderation-rules.js';

type Row = Selectable<ServerAnnouncement>;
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
    const row = await first(pool, qb.selectFrom('server_announcement').selectAll().where('removed_at', 'is', null).where('expires_at', '>', now));
    show(row ? fromRow(row) : null);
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
      const last = await first(db, qb.selectFrom('server_announcement').select('created_at').forUpdate());
      const sentAt = Date.now();
      const wait = last ? last.created_at.getTime() + ANNOUNCEMENT_COOLDOWN_MS - sentAt : 0;
      if (wait > 0) throw new GameError(`Vừa gửi thông báo, hãy chờ ${Math.ceil(wait / 1000)} giây`, 429);
      const next: Announcement = { id: randomUUID(), kind: body.kind, text: words, expiresAt: sentAt + minutes * 60_000 };
      const row = { id: next.id, kind: next.kind, text: next.text, created_at: new Date(sentAt), expires_at: new Date(next.expiresAt) };
      await run(db, qb.insertInto('server_announcement').values(row).onConflict(oc => oc.column('singleton').doUpdateSet({ ...row, removed_at: null })));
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
      const removed = await first(db, qb.updateTable('server_announcement').set({ removed_at: now })
        .where('id', '=', wanted).where('removed_at', 'is', null).where('expires_at', '>', now).returningAll());
      if (!removed) throw new GameError('Thông báo đã hết hạn hoặc đã thay đổi, hãy tải lại', 409);
      await log(db, fromRow(removed));
    });
    show(null);
  });
}
