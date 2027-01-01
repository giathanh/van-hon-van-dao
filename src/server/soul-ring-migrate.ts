import type { PoolClient } from 'pg';
import { absorbGranted, grantPassed, readBag, writeBag } from './soul-ring-rules.js';
import { readPending } from './tribulation-rules.js';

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
  const { rows } = await db.query(`select id, map, x, y, state from characters
    where state ? 'tribulationTrial' order by id for update`);
  for (const row of rows) {
    const state = row.state ?? {};
    const pending = readPending(state.tribulationTrial);
    if (!pending) continue;
    state.inventory ??= {};
    if (pending.pill) state.inventory['Ngưng Khí Đan'] = (state.inventory['Ngưng Khí Đan'] || 0) + 1;
    delete state.tribulationTrial;
    state.vitals = { ...state.vitals, hp: pending.before.hp, mp: pending.before.mp };
    await db.query('update characters set state=$2, map=$3, x=$4, y=$5 where id=$1',
      [row.id, JSON.stringify(state), pending.before.map, Math.round(pending.before.x), Math.round(pending.before.y)]);
  }
}
