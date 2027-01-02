// Whether the public donate page is open. No row means open; nothing is cached, so a change holds from the next page load.
import { Router } from 'express';
import type { PoolClient } from 'pg';
import { tx } from './character.js';
import { pool } from './db.js';
import { changed, first, qb, run } from './query.js';

export async function donateOpen(): Promise<boolean> {
  return (await first(pool, qb.selectFrom('donate_page').select('enabled')))?.enabled ?? true;
}

/** `log` runs in the same transaction, and only when the switch really moved. */
export function setDonateOpen(enabled: boolean, log: (db: PoolClient) => Promise<unknown>) {
  return tx(async (db) => {
    await run(db, qb.insertInto('donate_page').values({ enabled: true }).onConflict(oc => oc.doNothing()));
    if (await changed(db, qb.updateTable('donate_page').set({ enabled }).where('enabled', '<>', enabled))) await log(db);
  });
}

/** Public: the sign-in screen and the donate page ask before anybody has logged in. */
export const donateRouter: Router = Router();
donateRouter.get('/', async (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ enabled: await donateOpen() });
});
