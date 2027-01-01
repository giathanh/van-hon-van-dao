import type { PoolClient } from 'pg';
import { LEGACY_REALMS, REALMS, stageOf } from './realms.js';

/** Run before accepting connections. Preserving the raw total also preserves overflow earned during shutdown. */
export async function migrateRealms(db: PoolClient) {
  const { rows } = await db.query(`select id, name, realm, layer, cultivation, coalesce((state->>'bridge')::int,0) as bridge
    from characters where realm = any($1::text[]) order by id for update`, [LEGACY_REALMS]);
  for (const c of rows) {
    const { realm, layer } = stageOf(c);
    const name = REALMS[realm - 1];
    await db.query(`insert into realm_backup_402 values ($1,$2,$3,$4,$5,$6)`, [c.id, c.realm, c.layer, c.cultivation, name, layer]);
    await db.query('update characters set realm=$2, layer=$3 where id=$1', [c.id, name, layer]);
    await db.query(`insert into mails(from_name,to_name,body) values ('Hệ thống',$1,$2)`,
      [c.name, `Cảnh giới của bạn đã được quy đổi từ ${c.realm} tầng ${c.layer} thành ${name} tầng ${layer}. Tu vi, trang bị và thành tích vẫn được giữ nguyên.`]);
  }
  if (!rows.length) return;
  // Preserve the first known achievement time for the admin dashboard, including unknown dates.
  const stages = LEGACY_REALMS.map(realm => REALMS[stageOf({ realm }).realm - 1]);
  await db.query(`insert into character_milestones (character_id, milestone, reached_at)
    select character_id, 'realm:' || mapping.stage, min(reached_at)
    from character_milestones join unnest($1::text[], $2::text[]) as mapping(old,stage) on milestone = 'realm:' || mapping.old
    group by character_id, mapping.stage
    on conflict (character_id, milestone) do update set reached_at = excluded.reached_at`, [LEGACY_REALMS, stages]);
}

/** Put every backed-up character back. Run with the game stopped, then revert the code. */
export async function restoreRealms(db: PoolClient) {
  const { rows } = await db.query('select character_id, old_realm, old_layer, old_cultivation from realm_backup_402 order by character_id for update');
  for (const c of rows) {
    await db.query('update characters set realm=$2, layer=$3, cultivation=$4 where id=$1', [c.character_id, c.old_realm, c.old_layer, c.old_cultivation]);
  }
  return rows.length;
}
