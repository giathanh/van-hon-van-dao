// Writes src/server/db-types.ts, the table types that qb (src/server/query.ts) checks queries against, from db/schema.sql.
// Run after every change of the schema: pnpm run db:types. With --verify it only fails when the file is out of date.
// Needs PostgreSQL, at the same address as the tests. Works in a database of its own and drops it.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const ROOT = path.join(import.meta.dirname, '..');
const ADMIN_URL = process.env.TEST_DATABASE_URL || 'postgres://cuutieu:cuutieu_dev@127.0.0.1:5432/cuutieu';
const name = 'vhvd_types_' + crypto.randomBytes(6).toString('hex');
const url = new URL(ADMIN_URL);
url.pathname = '/' + name;

const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
await admin.query(`create database ${name}`);
try {
  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  try { await db.query(fs.readFileSync(path.join(ROOT, 'db/schema.sql'), 'utf8')); } finally { await db.end(); }
  const { status, error } = spawnSync(path.join(ROOT, 'node_modules/.bin/kysely-codegen'), [
    '--dialect', 'postgres', '--url', url.href, '--out-file', path.join(ROOT, 'src/server/db-types.ts'),
    '--type-mapping', '{"int8":"number"}', // db.ts reads bigint columns as numbers
    ...(process.argv.includes('--verify') ? ['--verify'] : []),
  ], { stdio: 'inherit', cwd: ROOT });
  if (error) throw error;
  process.exitCode = status ?? 1;
} finally {
  await admin.query(`drop database ${name} with (force)`);
  await admin.end();
}
