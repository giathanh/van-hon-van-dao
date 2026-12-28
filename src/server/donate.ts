// Whether the public donate page is open. No row means open; nothing is cached, so a change holds from the next page load.
import { Router } from 'express';
import type { PoolClient } from 'pg';
import { tx } from './character.js';
import { pool } from './db.js';

export async function donateOpen(): Promise<boolean> {
  const { rows } = await pool.query<{ enabled: boolean }>('select enabled from donate_page');
  return rows[0]?.enabled ?? true;
}

/** `log` runs in the same transaction, and only when the switch really moved. */
export function setDonateOpen(enabled: boolean, log: (db: PoolClient) => Promise<unknown>) {
  return tx(async (db) => {
    await db.query('insert into donate_page(enabled) values(true) on conflict do nothing');
    const { rowCount } = await db.query('update donate_page set enabled=$1 where enabled<>$1', [enabled]);
    if (rowCount) await log(db);
  });
}

/** Public: the sign-in screen and the donate page ask before anybody has logged in. */
export const donateRouter: Router = Router();
donateRouter.get('/', async (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ enabled: await donateOpen() });
});
