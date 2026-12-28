import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { boot } from './helpers.ts';

test('normal startup creates a usable demo admin by default and disabling it ends access', async t => {
  const demoHome = await mkdtemp(join(tmpdir(), 'vhvd-demo-'));
  t.after(() => rm(demoHome, { recursive: true, force: true }));
  const { pool, post, get, close } = await boot({ demoHome });
  t.after(close);
  const { provisionDemo } = await import('../dist-server/demo.js');
  const email = 'demo@test.local';
  const users = await pool.query('select id from users where email=$1 and is_admin', [email]);
  assert.equal(users.rowCount, 1);
  const file = join(demoHome, `.vhvd-demo-${users.rows[0].id}.password`);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const password = (await readFile(file, 'utf8')).trim();
  assert.ok(password.length >= 16);
  const login = () => post('/api/auth/login', undefined, { email, password });
  const first = await login();
  assert.equal(first.status, 200);
  const reports = () => get('/api/moderation/admin/reports', first.data.token);
  assert.equal((await reports()).status, 200);

  await assert.rejects(provisionDemo({ DEMO_ENABLED: 'tru' }), /DEMO_ENABLED/);
  await provisionDemo({ DEMO_ENABLED: 'true' });
  assert.equal((await readdir(demoHome)).length, 1);
  assert.equal((await login()).status, 200);
  assert.equal((await reports()).status, 200);
  await provisionDemo({ DEMO_ENABLED: 'false' });
  assert.equal((await reports()).status, 401);
  assert.equal((await login()).status, 401);
  assert.equal((await pool.query('select id from users where is_admin')).rowCount, 0);
});
