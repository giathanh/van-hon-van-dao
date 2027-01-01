import type { PoolClient } from 'pg';
import { grantPassed, readBag, writeBag } from './soul-ring-rules.js';

/** Startup: old characters at R2+ receive the rings they already passed. Idempotent. */
export async function migrateSoulRings(db: PoolClient) {
  const { rows } = await db.query(`select id, realm, state from characters
    where realm <> $1 and coalesce((state->>'soulRingGrant')::int, 0) < 8 order by id for update`, ['Khai Hồn']);
  for (const row of rows) {
    const state = row.state ?? {};
    const before = JSON.stringify({ rings: state.soulRings, hold: state.soulRingHold, grant: state.soulRingGrant, pity: state.soulPity });
    writeBag(state, grantPassed(row.realm, readBag(state)));
    const after = JSON.stringify({ rings: state.soulRings, hold: state.soulRingHold, grant: state.soulRingGrant, pity: state.soulPity });
    if (before !== after) await db.query('update characters set state=$2 where id=$1', [row.id, JSON.stringify(state)]);
  }
}
