// The admins' switch for the donate page: open by default, only admins move it, and it is remembered.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { boot } from './helpers.ts';

const { player, pool, port, close } = await boot();
after(close);
const { ensureSchema } = await import('../dist-server/db.js');
const route = '/api/moderation/admin/donate';

const open = async () => {
  const r = await fetch(`http://127.0.0.1:${port}/api/donate`);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  return r.json();
};
const logged = async () => ((await pool.query(`select action, target_name from moderation_log order by id`)).rows as { action: string; target_name: string }[])
  .map(row => `${row.action} ${row.target_name}`);
const admin = await player();
await pool.query('update users set is_admin=true where id=$1', [(await admin.me()).user_id]);

test('open by default, without logging in', async () => {
  assert.deepEqual(await open(), { enabled: true });
  // Turning on what is already on is no change, so nothing to log.
  assert.equal((await admin.post(route, { enabled: true })).status, 200);
  assert.deepEqual(await logged(), []);
});

test('only admins read or move the switch', async () => {
  const user = await player();
  assert.equal((await user.get(route)).status, 403);
  assert.equal((await user.post(route, { enabled: false })).status, 403);
  assert.deepEqual(await open(), { enabled: true });
});

test('turned off, kept over a restart, turned on again, each change logged once', async () => {
  for (const enabled of [undefined, 'false', 0]) assert.equal((await admin.post(route, { enabled })).status, 400);
  assert.equal((await admin.post(route, { enabled: false })).status, 200);
  assert.equal((await admin.post(route, { enabled: false })).status, 200);
  assert.deepEqual(await open(), { enabled: false });
  await ensureSchema(); // what every start runs
  assert.deepEqual(await open(), { enabled: false });
  assert.deepEqual((await admin.get(route)).data, { enabled: false });
  assert.equal((await admin.post(route, { enabled: true })).status, 200);
  assert.deepEqual(await open(), { enabled: true });
  assert.deepEqual(await logged(), ['donate_off trang Ủng hộ', 'donate_on trang Ủng hộ']);
});
