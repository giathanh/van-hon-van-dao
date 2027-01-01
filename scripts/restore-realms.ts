// Puts every character in realm_backup_402 back to the 20 old realms. Stop the game first, then start the old code.
// Run: DATABASE_URL=... node scripts/restore-realms.ts
import { pool } from '../src/server/db.ts';
import { restoreRealms } from '../src/server/realm-migration.ts';

const db = await pool.connect();
try {
  await db.query('begin');
  const n = await restoreRealms(db);
  await db.query('commit');
  console.log(`restored ${n} characters`);
} catch (error) {
  await db.query('rollback');
  throw error;
} finally {
  db.release();
  await pool.end();
}
