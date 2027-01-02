import type { Request } from 'express';
import { sql, type RawBuilder } from 'kysely';
import { GameError, onlineCharacters, pick, uuid } from './character.js';
import { pool } from './db.js';
import { baseMap } from './farm-rules.js';
import { first } from './query.js';
import { MAPS } from './world.js';

const PAGE_SIZE = 20;
const isOnline = (connected: string[]) => sql`c.id = any(${connected}::uuid[])`;
const filters: Record<string, (connected: string[]) => RawBuilder<unknown>> = {
  all: () => sql`true`,
  online: isOnline,
  guest: () => sql`u.is_guest`,
  sanctioned: () => sql`(u.banned_at is not null or u.muted_until > now())`,
  deleting: () => sql`u.delete_after is not null`,
};

// A dropped session stays in the room during the reconnect grace period.
function connectedIds() {
  return [...onlineCharacters].filter(([, player]) => player.chatClient()).map(([id]) => id);
}

const fields = (connected: string[]) => sql`u.id, c.name, c.realm, c.layer, c.spirit_stones::text as stones, u.created_at as "createdAt",
  coalesce(${isOnline(connected)}, false) as online, u.is_guest as guest, u.is_admin as admin,
  u.banned_at is not null as banned, case when u.muted_until > now() then u.muted_until end as "mutedUntil",
  u.delete_after as "deleteAt"`;
// Match the character selected at sign-in even for legacy accounts with multiple characters.
const accounts = sql`from users u left join lateral (
  select id, name, realm, layer, spirit_stones, map, state from characters
  where user_id=u.id order by created_at, id limit 1
) c on true`;

export async function listUsers(query: Request['query']) {
  const { q = '', filter = 'all', page = '1' } = query;
  if (typeof q !== 'string' || q.length > 254 || q.includes('\0')) throw new GameError('Từ khóa không hợp lệ');
  if (typeof page !== 'string' || !/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(Number(page) * PAGE_SIZE)) {
    throw new GameError('Số trang không hợp lệ');
  }
  const condition = pick(filters, filter, 'Bộ lọc');
  // A literal substring search gives %, _ and backslashes no special meaning.
  // Count and slice the same snapshot, including when the requested page is empty.
  const connected = connectedIds(), search = q.normalize('NFC').trim();
  const found = await first(pool, sql<{ total: number; users: unknown[] }>`with matches as (
    select ${fields(connected)} ${accounts} where ${condition(connected)} and
      (${search}::text = '' or strpos(lower(c.name), lower(${search}::text)) > 0 or strpos(lower(u.email), lower(${search}::text)) > 0)
  ), page as (
    select * from matches order by "createdAt" desc, id desc limit ${PAGE_SIZE} offset ${(Number(page) - 1) * PAGE_SIZE}
  )
  select (select count(*)::int from matches) as total,
    coalesce(json_agg(page order by "createdAt" desc, id desc), '[]') as users from page`);
  return { users: found!.users, page: Number(page), pageSize: PAGE_SIZE, total: found!.total };
}

function maskedEmail(email: string | null) {
  if (!email) return null;
  const [local, domain] = email.split('@');
  if (!local || !domain) return null;
  const prefix = [...local].slice(0, -1).slice(0, 2).join('');
  const masked = `${prefix}***@${domain}`;
  return masked === email ? `${prefix}****@${domain}` : masked;
}

type Details = {
  profile: unknown; email: string | null; emailVerified: boolean; map: string | null; guild: string | null; reportCount: number; history: unknown[];
};
export async function userDetails(id: string) {
  // Serialize the summary in PostgreSQL on both endpoints to keep timestamp precision identical.
  const found = await first(pool, sql<Details>`select row_to_json(summary) as profile, u.email, u.email_verified_at is not null as "emailVerified",
    c.map, g.name as guild, (select count(*)::int from reports where target_id=c.id) as "reportCount",
    array(select json_build_object('action', action, 'createdAt', created_at, 'until', until_at, 'note', note)
      from moderation_log where target_character_id=c.id and action in ('mute','unmute','ban','unban')
      order by id desc limit 50) as history
    ${accounts} cross join lateral (select ${fields(connectedIds())}) summary
    left join guilds g on g.id::text=c.state->>'guildId' where u.id=${uuid(id)}`);
  if (!found) throw new GameError('Không tìm thấy tài khoản', 404);
  const { profile: user, email, emailVerified, map, guild, reportCount, history } = found;
  const key = map && baseMap(map);
  const place = key && Object.hasOwn(MAPS, key) ? MAPS[key as keyof typeof MAPS].name : null;
  return { user, email: maskedEmail(email), emailVerified, map: place, guild, reportCount, history };
}
