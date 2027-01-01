// Milestones, play time and the retention numbers of the admin overview (issue #432).
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const { pool, player, ws, close } = await boot();
after(close);
const dist = (file: string) => import(pathToFileURL(path.resolve(process.env.TEST_DIST || 'dist-server', file)).href);
const { ensureSchema } = await dist('db.js');
const { purgeAccount } = await dist('account-deletion.js');

const route = '/api/moderation/admin/retention';
const milestones = async (id: string) => (await pool.query(
  'select milestone, reached_at from character_milestones where character_id=$1 order by milestone', [id])).rows;
const names = async (id: string) => (await milestones(id)).map((row: { milestone: string }) => row.milestone);
const played = async (id: string) => (await pool.query(
  'select count(*)::int as days, coalesce(sum(ms),0)::int as ms, coalesce(sum(auto_ms),0)::int as auto from play_days where character_id=$1', [id])).rows[0];
const admin = await player();
await pool.query('update users set is_admin=true where id=$1', [(await admin.me()).user_id]);
const report = async () => (await admin.get(route)).data;
const reached = async (name: string) => (await report()).funnel.find((row: { name: string }) => row.name === name).total;

test('each milestone is recorded once, however often it is reported or the player comes back', async () => {
  const hero = await player(), id = (await hero.me()).id;
  assert.deepEqual(await names(id), ['realm:Khai Hồn']);
  await hero.post('/api/progression/onboarding', { step: 'attack' }); // the two steps before it count too
  const first = await milestones(id);
  assert.deepEqual(first.map((row: { milestone: string }) => row.milestone), ['realm:Khai Hồn', 'step:1', 'step:2', 'step:3']);
  for (let i = 0; i < 2; i++) {
    const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
    await hero.post('/api/progression/onboarding', { step: 'attack' });
    await room.leave();
    await sleep(100);
  }
  assert.deepEqual(await milestones(id), first);
  await pool.query(`update characters set realm='Luyện Phách', state=jsonb_set(state,'{story}','{"chapter":3}') where id=$1`, [id]);
  assert.deepEqual(await names(id), ['chapter:1', 'chapter:2', 'realm:Khai Hồn', 'realm:Luyện Phách', 'step:1', 'step:2', 'step:3']);
  // Reaching a realm counts for the ones before it, also without a row of their own.
  assert.equal(await reached('Đạt Ngưng Hồn'), 1);
  assert.equal(await reached('Đạt Thông Mạch'), 0);
});

test('a skipped tutorial is told apart from a finished one', async () => {
  const hero = await player(), id = (await hero.me()).id;
  const steps = async () => [await reached('Hướng dẫn 1: Di chuyển'), await reached('Hướng dẫn 2: Trò chuyện'), await reached('Hướng dẫn 6: Xem cách lên tầng')];
  const before = await steps();
  await hero.post('/api/progression/onboarding', { step: 'move' });
  await hero.post('/api/progression/onboarding', { skip: true });
  await hero.post('/api/progression/onboarding', { skip: true });
  assert.equal((await names(id)).filter((name: string) => name === 'tutorial:skipped').length, 1);
  assert.equal(await reached('Bỏ qua hướng dẫn'), 1);
  // Only the step done before the skip counts, not the ones jumped over.
  assert.deepEqual(await steps(), [before[0] + 1, before[1], before[2]]);
});

test('admin and demo accounts are not counted', async () => {
  const before = await reached('Tạo nhân vật');
  const boss = await player(), demo = await player();
  const [a, d] = [await boss.me(), await demo.me()];
  await pool.query('update users set is_admin=true where id=$1', [a.user_id]);
  await pool.query('insert into test_demo(user_id,character_id) values($1,$2)', [d.user_id, d.id]);
  await pool.query('insert into play_days(character_id,day,ms) select unnest($1::uuid[]), (now() at time zone \'Asia/Ho_Chi_Minh\')::date, 1000', [[a.id, d.id]]);
  assert.equal(await reached('Tạo nhân vật'), before);
  const today = (await report()).days[0];
  assert.equal(today.players, (await pool.query(`select count(*)::int as n from play_days x join characters c on c.id=x.character_id
    join users u on u.id=c.user_id where x.day=$1 and not u.is_admin and u.id<>$2`, [today.day, d.user_id])).rows[0].n);
  assert.equal((await demo.get(route)).status, 403);
  await pool.query('delete from test_demo');
});

test('connected time and the auto-farm share of it are written when the player leaves', async () => {
  const hero = await player(), id = (await hero.me()).id;
  const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
  await sleep(300);
  room.send('autoFarm', true);
  await sleep(300);
  room.send('autoFarm', false);
  await sleep(200);
  await room.leave();
  const first = await waitFor(async () => { const row = await played(id); return row.ms ? row : null; }, 'play time');
  assert.ok(first.ms >= 750 && first.ms < 5000, String(first.ms));
  assert.ok(first.auto >= 250 && first.auto < first.ms - 300, `${first.auto} of ${first.ms}`);
  const again = await new Client(ws).joinOrCreate('world', { token: hero.token });
  await sleep(200);
  await again.leave();
  const second = await waitFor(async () => { const row = await played(id); return row.ms > first.ms ? row : null; }, 'more play time');
  assert.equal(second.days, 1);
  assert.equal(second.auto, first.auto); // a new session starts with the auto-farm off
});

test('return after 1 and 7 days, by the Vietnam day the character was made', async () => {
  await pool.query('delete from play_days');
  const stayed = await player(), left = await player();
  const [s, l] = [await stayed.me(), await left.me()];
  // 23:30 UTC ten days ago is already the next day in Vietnam.
  await pool.query(`update characters set created_at = ((now() at time zone 'Asia/Ho_Chi_Minh')::date - 10 + time '06:30') at time zone 'Asia/Ho_Chi_Minh'
    where id = any($1)`, [[s.id, l.id]]);
  const day = `(now() at time zone 'Asia/Ho_Chi_Minh')::date`;
  await pool.query(`insert into play_days(character_id,day,ms,auto_ms) values
    ($1, ${day} - 10, 600000, 0), ($2, ${day} - 10, 120000, 60000), ($1, ${day} - 9, 60000, 0), ($1, ${day} - 3, 60000, 0)`, [s.id, l.id]);
  const { days } = await report();
  const born = days.find((row: { new: number }) => row.new === 2);
  assert.equal(born, days.at(-1));
  assert.deepEqual([born.returned1, born.returned7, born.players, born.avgMs, born.autoMs, born.ms], [1, 1, 2, 360000, 60000, 720000]);
  assert.deepEqual([days[0].returned1, days[0].returned7], [null, null]);
});

test('last realm and map come from the saved character', async () => {
  const hero = await player(), id = (await hero.me()).id;
  await pool.query(`update characters set map='nongtrai:' || id, realm='Hóa Linh' where id=$1`, [id]);
  const { realms, maps } = await report();
  assert.equal(realms.find((row: { name: string }) => row.name === 'Hóa Linh').count, 1);
  assert.equal(maps.find((row: { name: string }) => row.name === 'Nông trại').count, 1);
});

test('the schema runs again, dating nothing it did not see', async () => {
  const hero = await player(), id = (await hero.me()).id;
  await pool.query('delete from character_milestones where character_id=$1', [id]);
  await ensureSchema();
  await ensureSchema();
  assert.deepEqual(await milestones(id), [{ milestone: 'realm:Khai Hồn', reached_at: null }]);
});

test('deleting the account deletes its milestones and play time', async () => {
  const hero = await player(), { id, user_id } = await hero.me();
  const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
  await room.leave();
  await waitFor(async () => (await played(id)).days, 'play time');
  await pool.query(`update users set delete_after = now() - interval '1 second' where id=$1`, [user_id]);
  assert.equal(await purgeAccount(user_id), true);
  assert.deepEqual([await names(id), (await played(id)).days], [[], 0]);
});
