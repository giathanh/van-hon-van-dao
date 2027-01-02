// Connected time of each character per Vietnam day. Kept in memory and written in one batch, never per action.
import { sql } from 'kysely';
import { pool } from './db.js';
import { run } from './query.js';

/** Time of one session not yet written. since is 0 while the connection is down. */
export type Played = { since: number; ms: number; autoMs: number; auto: boolean };

export const newPlayed = (): Played => ({ since: Date.now(), ms: 0, autoMs: 0, auto: false });

/** Adds the time since the last count. Call before changing `auto` or pausing. */
export function countPlayed(s: Played, now = Date.now()) {
  if (!s.since) return;
  const ms = now - s.since;
  s.since = now;
  s.ms += ms;
  if (s.auto) s.autoMs += ms;
}

export async function writePlayTime(sessions: [characterId: string, played: Played][]) {
  const taken = sessions.map(([id, s]) => {
    countPlayed(s);
    const row = { id, s, ms: s.ms, autoMs: s.autoMs };
    s.ms = s.autoMs = 0;
    return row;
  }).filter(row => row.ms > 0);
  if (!taken.length) return;
  try {
    // Joined so that a character deleted meanwhile is skipped, ordered to take the row locks like lockCharacters.
    await run(pool, sql`insert into play_days as d (character_id, day, ms, auto_ms)
      select c.id, (now() at time zone 'Asia/Ho_Chi_Minh')::date, u.ms, u.auto_ms
      from unnest(${taken.map(r => r.id)}::uuid[], ${taken.map(r => r.ms)}::bigint[], ${taken.map(r => r.autoMs)}::bigint[]) u(id, ms, auto_ms) join characters c on c.id = u.id order by c.id
      on conflict (character_id, day) do update set ms = d.ms + excluded.ms, auto_ms = d.auto_ms + excluded.auto_ms`);
  } catch (e) {
    for (const { s, ms, autoMs } of taken) { s.ms += ms; s.autoMs += autoMs; }
    console.error('[play-time] write failed:', e);
  }
}
