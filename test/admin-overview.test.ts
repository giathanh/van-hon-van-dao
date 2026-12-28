// The admin overview: only admins read it, and it matches GET /metrics.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { boot } from './helpers.ts';

const TOKEN = 'test-only-metrics-token-0123456789abcdef';
const { pool, player, get, close } = await boot();
after(close);
const route = '/api/moderation/admin/overview';

async function makeAdmin() {
  const admin = await player({ spirit_stones: 500 });
  await pool.query('update users set is_admin=true where id=$1', [(await admin.me()).user_id]);
  return admin;
}
const vietnamToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

test('only admins read the overview', async () => {
  const user = await player(), admin = await makeAdmin();
  assert.equal((await get(route)).status, 401);
  assert.equal((await user.get(route)).status, 403);
  assert.equal((await admin.get(route)).status, 200);
  await pool.query('update users set is_admin=false where id=$1', [(await admin.me()).user_id]);
  assert.equal((await admin.get(route)).status, 403);
});

test('a server without recorded days still answers with today in Vietnam time', async () => {
  delete process.env.METRICS_TOKEN;
  const admin = await makeAdmin();
  await pool.query('delete from server_days; delete from stone_days; delete from stone_flow');
  const before = vietnamToday();
  const { status, data } = await admin.get(route);
  assert.equal(status, 200);
  assert.equal(data.days.length, 1);
  assert.ok([before, vietnamToday()].includes(data.days[0].day));
  assert.deepEqual([data.online, data.pendingReports, data.days[0].saveErrors, data.days[0].stonesCreated], [0, 0, 0, 0]);
});

test('the overview matches /metrics and counts every open report', async () => {
  process.env.METRICS_TOKEN = TOKEN;
  const admin = await makeAdmin();
  await pool.query(`insert into reports(reporter_name,target_name,reason,resolved_at)
    select 'a','b','Khác', case when n > 52 then now() end from generate_series(1,55) n`);
  await pool.query(`insert into server_days(day,peak_online,save_errors,api_requests,api_errors,api_ms_total,api_ms_max,api_slow)
    select (now() at time zone 'Asia/Ho_Chi_Minh')::date - n, n, 2, 10, 3, 500, 900, 4 from generate_series(1,35) n`);
  await pool.query(`insert into stone_days select (now() at time zone 'Asia/Ho_Chi_Minh')::date - 1, 1200, 300`);

  // The overview request itself is only counted once its response has been sent.
  const metrics = (await get('/metrics', TOKEN)).data;
  const { pendingReports, ...overview } = (await admin.get(route)).data;
  assert.deepEqual(overview, metrics);
  assert.equal(pendingReports, 52);
  assert.equal(overview.days.length, 30);
  const { day, ...yesterday } = overview.days[1];
  assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(yesterday, {
    peakOnline: 1, saveErrors: 2, apiRequests: 10, apiErrors: 3, apiAvgMs: 50, apiMaxMs: 900, apiSlow: 4,
    stonesCreated: 1200, stonesSpent: 300,
  });
  assert.ok(!JSON.stringify(overview).includes(TOKEN));
});
