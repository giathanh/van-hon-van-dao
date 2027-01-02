// How far players get and whether they come back (issue #432). Totals only: no names or emails.
// Admin and demo accounts are never counted.
import { sql } from 'kysely';
import { pool } from './db.js';
import { ONBOARDING_STEPS, type OnboardingStep } from './onboarding-rules.js';
import { CHAPTERS } from './progression.js';
import { run } from './query.js';
import { REALMS } from './stats.js';
import { MAPS } from './world.js';

const STEP_NAMES: Record<OnboardingStep, string> = {
  move: 'Di chuyển', talk: 'Trò chuyện', attack: 'Ra chiêu', pill: 'Dùng đan', bag: 'Mở Túi đồ', realm: 'Xem cách lên tầng',
};
const VN = sql`at time zone 'Asia/Ho_Chi_Minh'`;
const TODAY = sql`(now() ${VN})::date`;
const PLAYERS = sql`players as (select c.id, c.realm, c.map, (c.created_at ${VN})::date as born from characters c
  join users u on u.id = c.user_id where not u.is_admin and not exists (select 1 from test_demo d where d.user_id = u.id))`;

type Day = { day: string; new: number; returned1: number | null; returned7: number | null; players: number; avgMs: number; autoMs: number; ms: number };
type Count = { total: number; today: number; week: number };

async function funnel() {
  // Reaching a realm counts for every realm before it too, and a chapter or step is recorded one by one.
  const rows = await run(pool, sql<Count & { milestone: string }>`with ${PLAYERS}, reached as (
      select 'realm:' || r.name as milestone, m.character_id,
        case when bool_and(m.reached_at is not null) then min(m.reached_at) end as reached_at
      from unnest(${REALMS}::text[]) with ordinality r(name, i)
      join character_milestones m on m.milestone like 'realm:%' and array_position(${REALMS}::text[], substr(m.milestone, 7)) >= r.i
      group by r.name, m.character_id
      union all select milestone, character_id, reached_at from character_milestones m where milestone not like 'realm:%'
        -- Steps written together with a skip were jumped over, not done.
        and not (milestone like 'step:%' and exists (select 1 from character_milestones s
          where s.character_id = m.character_id and s.milestone = 'tutorial:skipped' and s.reached_at = m.reached_at))
    )
    select milestone, count(*)::int as total,
      count(*) filter (where (reached_at ${VN})::date = ${TODAY})::int as today,
      count(*) filter (where (reached_at ${VN})::date > ${TODAY} - 7)::int as week
    from reached join players p on p.id = reached.character_id group by milestone
    union all select 'created', count(*)::int, count(*) filter (where born = ${TODAY})::int,
      count(*) filter (where born > ${TODAY} - 7)::int from players`);
  const counts = new Map(rows.map(({ milestone, ...count }) => [milestone, count]));
  const row = (key: string, name: string) => ({ name, ...(counts.get(key) ?? { total: 0, today: 0, week: 0 }) });
  return [
    row('created', 'Tạo nhân vật'),
    ...ONBOARDING_STEPS.map((step, i) => row(`step:${i + 1}`, `Hướng dẫn ${i + 1}: ${STEP_NAMES[step]}`)),
    row('tutorial:skipped', 'Bỏ qua hướng dẫn'),
    ...CHAPTERS.map((chapter, i) => row(`chapter:${i + 1}`, `Xong chương ${i + 1}: ${chapter.name}`)),
    ...REALMS.slice(1).map(realm => row(`realm:${realm}`, `Đạt ${realm}`)),
  ];
}

/** The last 30 days since play time is recorded. returned1/returned7 are null until that day is over. */
async function daily() {
  return run(pool, sql<Day>`with ${PLAYERS}, days as (
      select generate_series(greatest(${TODAY} - 29, min(day)), ${TODAY}, '1 day')::date as day from play_days
    )
    select to_char(d.day, 'YYYY-MM-DD') as day, born.new, born.returned1, born.returned7, active.players, active."avgMs", active."autoMs", active.ms
    from days d,
    lateral (select count(*)::int as new,
      case when d.day + 1 < ${TODAY} then count(*) filter (where exists
        (select 1 from play_days x where x.character_id = p.id and x.day = d.day + 1))::int end as returned1,
      case when d.day + 7 < ${TODAY} then count(*) filter (where exists
        (select 1 from play_days x where x.character_id = p.id and x.day = d.day + 7))::int end as returned7
      from players p where p.born = d.day) born,
    lateral (select count(*)::int as players, coalesce(sum(x.ms) / nullif(count(*), 0), 0)::bigint as "avgMs",
      coalesce(sum(x.auto_ms), 0)::bigint as "autoMs", coalesce(sum(x.ms), 0)::bigint as ms
      from play_days x join players p on p.id = x.character_id where x.day = d.day) active
    order by d.day desc`);
}

/** Realm and map each character was last saved in. */
async function lastSeen() {
  const rows = await run(pool, sql<{ realm: string; map: string; count: number }>`
    with ${PLAYERS} select realm, split_part(map, ':', 1) as map, count(*)::int as count from players group by 1, 2`);
  const sum = (key: 'realm' | 'map') => rows.reduce((found, row) => found.set(row[key], (found.get(row[key]) ?? 0) + row.count), new Map<string, number>());
  const realms = sum('realm'), maps = sum('map');
  const mapName = (id: string) => id === 'nongtrai' ? 'Nông trại' : Object.hasOwn(MAPS, id) ? MAPS[id as keyof typeof MAPS].name : id;
  return {
    realms: REALMS.filter(realm => realms.has(realm)).map(name => ({ name, count: realms.get(name)! })),
    maps: [...maps].map(([id, count]) => ({ name: mapName(id), count })).sort((a, b) => b.count - a.count),
  };
}

export async function playerStats() {
  return { funnel: await funnel(), days: await daily(), ...await lastSeen() };
}
