import type { PoolClient } from 'pg';
import { absorbGranted, grantPassed, readBag, writeBag } from './soul-ring-rules.js';
import { abortPending } from './tribulation.js';
import { withDefaults, type Character } from './character.js';

/** Startup: old characters at R2+ receive the rings they already passed. Idempotent. */
export async function migrateSoulRings(db: PoolClient) {
  const { rows } = await db.query(`select id, realm, state from characters
    where realm <> $1 order by id for update`, ['Khai Hồn']);
  for (const row of rows) {
    const state = row.state ?? {};
    const before = JSON.stringify({
      rings: state.soulRings, hold: state.soulRingHold, grant: state.soulRingGrant, pity: state.soulPity, absorbed: state.absorbedRings ?? state.soulAbsorbed,
    });
    writeBag(state, grantPassed(row.realm, readBag(state)));
    absorbGranted({ realm: row.realm, state });
    const after = JSON.stringify({
      rings: state.soulRings, hold: state.soulRingHold, grant: state.soulRingGrant, pity: state.soulPity, absorbed: state.absorbedRings ?? state.soulAbsorbed,
    });
    if (before !== after) await db.query('update characters set state=$2 where id=$1', [row.id, JSON.stringify(state)]);
  }
}

/** Startup: a trial interrupted by a restart is aborted, never counted as a win. */
export async function migrateTribulation(db: PoolClient) {
  const { rows } = await db.query(`select * from characters
    where state ? 'tribulationTrial' order by id for update`);
  for (const row of rows) {
    const c = withDefaults({ ...row, state: row.state ?? {} } as Character);
    if (!abortPending(c)) continue;
    await db.query('update characters set state=$2, map=$3, x=$4, y=$5 where id=$1',
      [row.id, JSON.stringify(c.state), c.map, Math.round(c.x), Math.round(c.y)]);
  }
}
