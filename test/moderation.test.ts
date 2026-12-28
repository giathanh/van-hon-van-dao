import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, post, get, ws, pool, close } = await boot();
after(close);
type Player = Awaited<ReturnType<typeof player>>;
const api = '/api/moderation';

async function enter(token?: string) {
  const room: Room = await new Client(ws).joinOrCreate('world', token ? { token } : {});
  const inbox: { text: string }[] = [], toasts: string[] = [];
  let left: number | undefined;
  room.onMessage('*', () => {});
  room.onMessage('chat', (m: { text: string }) => inbox.push(m));
  room.onMessage('toast', (m: string) => toasts.push(m));
  room.onLeave((code: number) => { left = code; });
  return {
    room, toasts,
    texts: () => inbox.map(m => m.text),
    heard: (text: string) => waitFor(() => inbox.some(m => m.text === text), 'chat: ' + text),
    refused: (pattern: RegExp) => waitFor(() => toasts.some(t => pattern.test(t)), 'toast: ' + pattern),
    kicked: () => waitFor(() => left !== undefined, 'kicked'),
  };
}
const userOf = async (who: Player) => (await who.me()).user_id as string;
async function makeAdmin() {
  const admin = await player();
  await pool.query('update users set is_admin=true where id=$1', [await userOf(admin)]);
  return admin;
}
const befriend = async (a: Player, b: Player) => {
  assert.equal((await a.post('/api/extras/friends/add', { name: b.name })).status, 200);
  assert.equal((await b.post('/api/extras/friends/accept', { name: a.name })).status, 200);
};

test('a block is enforced on chat, mail, friend invitations and trade offers', async () => {
  const [a, b, c] = [await player(), await player(), await player({}, { inventory: { 'Linh Thảo': 3 } })];
  const { data: { guild } } = await a.post('/api/social/guild/create', { name: 'Bang Chặn' });
  assert.equal((await c.post('/api/social/guild/join', { id: guild.id })).status, 200);
  assert.equal((await a.post('/api/social/guild/approve', { id: guild.id, name: c.name })).status, 200);
  await befriend(a, c);
  assert.equal((await c.post('/api/extras/mail/send', { to: a.name, body: 'old words' })).status, 201);
  assert.equal((await c.post('/api/extras/mail/send', { to: a.name, body: 'gift words', stones: 5 })).status, 201);
  assert.equal((await c.post('/api/economy/trade/offer', { to: a.name, item: 'Linh Thảo', price: 1 })).status, 201);
  const [alice, bob, carol] = [await enter(a.token), await enter(b.token), await enter(c.token)];

  assert.equal((await a.post(api + '/block', { name: a.name })).status, 400);
  assert.equal((await a.post(api + '/block', { name: c.name })).status, 200);
  assert.deepEqual((await a.get(api + '/blocks')).data.blocked, [c.name]);
  assert.deepEqual((await a.get('/api/extras/friends')).data.friends, []);

  carol.room.send('chat', { channel: 'world', text: 'world line' });
  carol.room.send('chat', { channel: 'guild', guildId: guild.id, text: 'guild line' });
  carol.room.send('chat', { channel: 'friend', to: a.name, text: 'private line' });
  await bob.heard('world line');
  await carol.heard('guild line');
  await carol.refused(/thêm nhau/);
  bob.room.send('chat', 'marker');
  await alice.heard('marker');
  assert.deepEqual(alice.texts(), ['marker']);

  assert.equal((await c.post('/api/extras/friends/add', { name: a.name })).status, 403);
  assert.equal((await a.post('/api/extras/friends/add', { name: c.name })).status, 403);
  assert.equal((await c.post('/api/extras/mail/send', { to: a.name, body: 'again' })).status, 403);
  assert.equal((await c.post('/api/economy/trade/offer', { to: a.name, item: 'Linh Thảo', price: 1 })).status, 403);
  assert.deepEqual((await a.get('/api/economy/trades')).data.trades, []);
  // Only the mail that still carries stones is left, without its words.
  const mails = (await a.get('/api/extras/mail')).data.mails;
  assert.deepEqual(mails.map((m: any) => [m.body, Number(m.spirit_stones)]), [['', 5]]);

  assert.equal((await a.post(api + '/unblock', { name: c.name })).status, 200);
  carol.room.send('chat', 'after unblock');
  await alice.heard('after unblock');
  for (const p of [alice, bob, carol]) await p.room.leave();
});

test('a report carries the chat the reporter could read, and is limited', async () => {
  const a = await player(), b = await player(), admin = await makeAdmin();
  const others = await Promise.all(Array.from({ length: 6 }, () => player()));
  await befriend(a, b);
  await befriend(b, others[0]);
  const [alice, bob, third] = [await enter(a.token), await enter(b.token), await enter(others[0].token)];
  bob.room.send('chat', 'rude in public');
  bob.room.send('chat', { channel: 'friend', to: a.name, text: 'rude to you' });
  bob.room.send('chat', { channel: 'friend', to: others[0].name, text: 'secret for someone else' });
  await third.heard('secret for someone else');
  await alice.heard('rude to you');

  const report = (name: string, extra: object = {}) => a.post(api + '/report', { name, reason: 'Quấy rối', ...extra });
  assert.equal((await report(a.name)).status, 400);
  assert.equal((await a.post(api + '/report', { name: b.name, reason: 'constructor' })).status, 400);
  assert.equal((await report(b.name, { detail: 'x', chat: [{ text: 'forged' }] })).status, 201);
  assert.equal((await report(b.name)).status, 429);
  const stored = (await admin.get(api + '/admin/reports')).data.reports.find((r: any) => r.target_name === b.name);
  assert.deepEqual(stored.chat.map((l: any) => l.text), ['rude in public', 'rude to you']);

  // Sent at once: the daily limit must hold.
  const replies = await Promise.all(others.map(o => report(o.name)));
  assert.equal(replies.filter(r => r.status === 201).length, 4);
  assert.equal(replies.filter(r => r.status === 429).length, 2);
  for (const p of [alice, bob, third]) await p.room.leave();
});

test('two players reporting each other at once do not deadlock', async () => {
  const pairs = await Promise.all(Array.from({ length: 8 }, () => Promise.all([player(), player()])));
  const replies = await Promise.all(pairs.flatMap(([a, b]) => [
    a.post(api + '/report', { name: b.name, reason: 'Khác' }), b.post(api + '/report', { name: a.name, reason: 'Khác' })]));
  assert.deepEqual(replies.map(r => r.status), Array(16).fill(201));
});

test('flooding does not push a line out of the evidence, which is kept unfiltered', async () => {
  const victim = await player(), offender = await player(), admin = await makeAdmin();
  await befriend(victim, offender);
  const listener = await enter(victim.token);
  let talker = await enter(offender.token);
  talker.room.send('chat', { channel: 'friend', to: victim.name, text: 'threat đm' });
  await listener.heard('threat ***');
  // Joining again restarts the rate limit, the quickest way to send a lot.
  for (let round = 0; round < 6; round++) {
    await talker.room.leave();
    talker = await enter(offender.token);
    for (let i = 0; i < 5; i++) talker.room.send('chat', i % 2 ? { channel: 'friend', to: victim.name, text: `filler ${round}.${i}` } : `noise ${round}.${i}`);
    await listener.heard(`noise ${round}.4`);
  }
  assert.equal((await victim.post(api + '/report', { name: offender.name, reason: 'Quấy rối' })).status, 201);
  const stored = (await admin.get(api + '/admin/reports')).data.reports.find((r: any) => r.target_name === offender.name);
  assert.equal(stored.chat.length, 31);
  assert.equal(stored.chat[0].text, 'threat đm');
  for (const p of [listener, talker]) await p.room.leave();
});

test('a mute that lands while its player is joining still holds', async () => {
  const a = await player(), admin = await makeAdmin();
  const gate = await pool.connect();
  let muted;
  try {
    // Holds the join in the middle of its loading: the party is read next to the mute.
    await gate.query('begin');
    await gate.query('lock table party_members in access exclusive mode');
    const joining = enter(a.token);
    await waitFor(async () => (await pool.query(`select 1 from pg_stat_activity
      where datname=current_database() and wait_event_type='Lock' and query like '%from party_members%'`)).rows.length, 'join is held');
    await sleep(100); // the queries beside the held one finish
    assert.equal((await admin.post(api + '/admin/mute', { name: a.name, minutes: 5 })).status, 200);
    await gate.query('commit');
    muted = await joining;
  } finally { await gate.query('rollback'); gate.release(); }
  muted.room.send('chat', 'slipped through');
  await muted.refused(/cấm chat/);
  await muted.room.leave();
});

test('only admins reach the admin tools', async () => {
  const user = await player(), victim = await player(), admin = await makeAdmin(), otherAdmin = await makeAdmin();
  const actions = ['mute', 'unmute', 'ban', 'unban', 'resolve'], pages = ['reports', 'sanctions', 'log'];
  for (const action of actions) {
    const body = { name: victim.name, minutes: 5, id: '00000000-0000-0000-0000-000000000000' };
    assert.equal((await post(`${api}/admin/${action}`, undefined, body)).status, 401, action);
    assert.equal((await user.post(`${api}/admin/${action}`, body)).status, 403, action);
  }
  for (const page of pages) {
    assert.equal((await get(`${api}/admin/${page}`)).status, 401, page);
    assert.equal((await user.get(`${api}/admin/${page}`)).status, 403, page);
    assert.equal((await admin.get(`${api}/admin/${page}`)).status, 200, page);
  }
  assert.equal((await user.get('/api/auth/character')).data.admin, false);
  assert.equal((await admin.get('/api/auth/character')).data.admin, true);
  assert.equal((await admin.post(api + '/admin/ban', { name: otherAdmin.name })).status, 403);
  assert.equal((await admin.post(api + '/admin/ban', { name: admin.name })).status, 403);
  // Appointed while muted and banned: no new sanction, but the old ones can still be lifted.
  await pool.query(`update users set banned_at=now(), muted_until=now() + interval '1 day' where id=$1`, [await userOf(otherAdmin)]);
  assert.equal((await admin.post(api + '/admin/mute', { name: otherAdmin.name, minutes: 1 })).status, 403);
  assert.equal((await admin.post(api + '/admin/unmute', { name: otherAdmin.name })).status, 200);
  assert.equal((await admin.post(api + '/admin/unban', { name: otherAdmin.name })).status, 200);
});

test('a muted account cannot chat or send mail, and a connection without a character only listens', async () => {
  const a = await player(), b = await player(), admin = await makeAdmin();
  const [alice, bob, nobody] = [await enter(a.token), await enter(b.token), await enter()];
  assert.equal((await admin.post(api + '/admin/mute', { name: a.name, minutes: 10, note: 'spam' })).status, 200);
  alice.room.send('chat', 'muted line');
  await alice.refused(/cấm chat/);
  nobody.room.send('chat', 'anonymous line');
  await nobody.refused(/chọn nhân vật/);
  assert.equal((await a.post('/api/extras/mail/send', { to: b.name, body: 'hi' })).status, 403);
  bob.room.send('chat', 'marker');
  await bob.heard('marker');
  await nobody.heard('marker');
  assert.deepEqual(bob.texts(), ['marker']);
  assert.equal((await admin.post(api + '/admin/unmute', { name: a.name })).status, 200);
  alice.room.send('chat', 'free again');
  await bob.heard('free again');
  const log = (await admin.get(api + '/admin/log')).data.log.filter((l: any) => l.target_name === a.name);
  assert.deepEqual(log.map((l: any) => [l.action, l.note, l.admin_name]), [['unmute', '', admin.name], ['mute', 'spam', admin.name]]);
  for (const p of [alice, bob, nobody]) await p.room.leave();
});

test('a banned account is put out and its old token no longer works', async () => {
  const admin = await makeAdmin();
  const email = 'banned@example.com', password = 'password123';
  const { data: { token } } = await post('/api/auth/register', undefined, { email, password });
  await post('/api/auth/character', token, { name: 'Kẻ Bị Khóa', gender: 'nam', weapon: 'Kiếm' });
  const playing = await enter(token);
  assert.equal((await admin.post(api + '/admin/ban', { name: 'Kẻ Bị Khóa' })).status, 200);
  await playing.kicked();
  assert.equal((await get('/api/auth/character', token)).status, 403);
  assert.equal((await post('/api/extras/checkin', token)).status, 403);
  assert.equal((await post('/api/auth/login', undefined, { email, password })).status, 403);
  await assert.rejects(enter(token), /khóa/);
  assert.equal((await admin.post(api + '/admin/unban', { name: 'Kẻ Bị Khóa' })).status, 200);
  assert.equal((await get('/api/auth/character', token)).status, 200);
  await (await enter(token)).room.leave();
});

test('a ban also reaches a player who is waiting to reconnect', async () => {
  const a = await player(), friend = await player(), admin = await makeAdmin();
  await befriend(a, friend);
  const online = async () => (await friend.get('/api/extras/friends')).data.friends[0].online as boolean;
  const room: Room = await new Client(ws).joinOrCreate('world', { token: a.token });
  room.onMessage('*', () => {});
  const reconnectionToken = room.reconnectionToken;
  room.reconnection.enabled = false;
  await room.leave(false); // the connection drops without saying goodbye
  await sleep(100);
  assert.equal((await admin.post(api + '/admin/ban', { name: a.name })).status, 200);
  await assert.rejects(new Client(ws).reconnect(reconnectionToken), /bị khóa/);
  await waitFor(async () => !(await online()), 'the character leaves the world');
  await sleep(200); // let the last save finish before the database is dropped
});

test('admin user directory enforces permissions, masks sensitive fields, searches literally, filters and paginates', async () => {
  const admin = await makeAdmin();
  const regular = await player();

  // An account with no character yet.
  const noCharEmail = 'nochar_secret@example.com';
  const noCharReg = await post('/api/auth/register', undefined, { email: noCharEmail, password: 'password123' });
  assert.equal(noCharReg.status, 201);
  const noCharUserId = (await pool.query('select id from users where email=$1', [noCharEmail])).rows[0].id as string;

  // Special characters in name/email to test literal % and _ escaping.
  const pctName = 'TỷLệ100%';
  const pctPlayer = await player({ name: pctName });
  const underEmail = 'under_score_test@example.com';
  const underReg = await post('/api/auth/register', undefined, { email: underEmail, password: 'password123' });
  assert.equal(underReg.status, 201);
  await post('/api/auth/character', underReg.data.token, { name: 'Kẻ_Dưới', gender: 'nam', weapon: 'Kiếm' });
  const underUserId = (await pool.query('select id from users where email=$1', [underEmail])).rows[0].id as string;

  // Guest, deleting, and sanctioned users.
  const guestReg = await post('/api/auth/guest', undefined, {});
  assert.equal(guestReg.status, 201);
  const deletingPlayer = await player();
  await pool.query(`update users set delete_after = now() + interval '7 days' where id=$1`, [await userOf(deletingPlayer)]);
  assert.equal((await admin.post(api + '/admin/mute', { name: pctName, minutes: 15, note: 'test mute' })).status, 200);

  // Put regular player in a guild and report them once.
  const { data: { guild } } = await regular.post('/api/social/guild/create', { name: 'Bang Kiểm Tra' });
  assert.ok(guild?.id);
  assert.equal((await pctPlayer.post('/api/moderation/report', { name: regular.name, reason: 'Khác', detail: 'test' })).status, 201);

  // Permissions: 401 for unauthenticated, 403 for non-admin.
  assert.equal((await get(`${api}/admin/users`)).status, 401);
  assert.equal((await get(`${api}/admin/users/${noCharUserId}`)).status, 401);
  assert.equal((await regular.get(`${api}/admin/users`)).status, 403);
  assert.equal((await regular.get(`${api}/admin/users/${noCharUserId}`)).status, 403);
  assert.equal((await admin.get(`${api}/admin/users/not-a-uuid`)).status, 400);
  assert.equal((await admin.get(`${api}/admin/users/00000000-0000-0000-0000-000000000000`)).status, 404);

  // Sensitive fields must never appear in list or detail responses.
  const listRes = await admin.get(`${api}/admin/users?limit=50`);
  assert.equal(listRes.status, 200);
  const listJson = JSON.stringify(listRes.data);
  for (const forbidden of ['password_hash', 'token_version', noCharEmail, underEmail]) {
    assert.ok(!listJson.includes(forbidden), `list leaked ${forbidden}`);
  }
  const noCharRow = listRes.data.users.find((u: any) => u.id === noCharUserId);
  assert.ok(noCharRow);
  assert.equal(noCharRow.name, null);

  // Detail endpoint checks: masked email, guild, map, reportCount, sanctionsLog.
  const regularUserId = await userOf(regular);
  const regularDetail = await admin.get(`${api}/admin/users/${regularUserId}`);
  assert.equal(regularDetail.status, 200);
  assert.equal(regularDetail.data.user.guildName, 'Bang Kiểm Tra');
  assert.equal(regularDetail.data.user.reportCount, 1);
  assert.ok(regularDetail.data.user.map);

  const underDetail = await admin.get(`${api}/admin/users/${underUserId}`);
  assert.equal(underDetail.status, 200);
  assert.equal(underDetail.data.user.email, 'un***@example.com');
  assert.ok(!JSON.stringify(underDetail.data).includes(underEmail));
  assert.ok(!JSON.stringify(underDetail.data).includes('password_hash'));
  assert.ok(!JSON.stringify(underDetail.data).includes('token_version'));

  const pctUserId = (await pool.query('select user_id from characters where name=$1', [pctName])).rows[0].user_id as string;
  const pctDetail = await admin.get(`${api}/admin/users/${pctUserId}`);
  assert.equal(pctDetail.status, 200);
  assert.equal(pctDetail.data.user.sanctionsLog.length, 1);
  assert.equal(pctDetail.data.user.sanctionsLog[0].action, 'mute');

  // Literal % and _ search.
  const pctSearch = await admin.get(`${api}/admin/users?q=${encodeURIComponent('%')}`);
  assert.equal(pctSearch.status, 200);
  assert.deepEqual(pctSearch.data.users.map((u: any) => u.name), [pctName]);

  const underSearch = await admin.get(`${api}/admin/users?q=${encodeURIComponent('under_score')}`);
  assert.equal(underSearch.status, 200);
  assert.deepEqual(underSearch.data.users.map((u: any) => u.id), [underUserId]);

  // Filters: online, guest, sanctioned, deleting.
  const onlineRoom = await enter(regular.token);
  const onlineRes = await admin.get(`${api}/admin/users?filter=online`);
  assert.equal(onlineRes.status, 200);
  assert.ok(onlineRes.data.users.some((u: any) => u.id === regularUserId && u.online === true));
  assert.ok(onlineRes.data.users.every((u: any) => u.online === true));
  await onlineRoom.room.leave();

  const guestRes = await admin.get(`${api}/admin/users?filter=guest`);
  assert.ok(guestRes.data.users.length >= 1);
  assert.ok(guestRes.data.users.every((u: any) => u.isGuest === true));

  const sanctionedRes = await admin.get(`${api}/admin/users?filter=sanctioned`);
  assert.ok(sanctionedRes.data.users.some((u: any) => u.name === pctName));

  const deletingRes = await admin.get(`${api}/admin/users?filter=deleting`);
  assert.ok(deletingRes.data.users.some((u: any) => u.name === deletingPlayer.name));

  // Pagination: no duplicates and no missing users even when timestamps tie.
  const tieTime = new Date('2026-01-01T00:00:00.000Z');
  await pool.query('update users set created_at = $1 where id = any($2::uuid[])', [tieTime, [noCharUserId, underUserId, regularUserId]]);
  const seenIds: string[] = [];
  let page = 0;
  let totalExpected = 0;
  while (true) {
    const pRes = await admin.get(`${api}/admin/users?page=${page}&limit=3`);
    assert.equal(pRes.status, 200);
    totalExpected = pRes.data.total;
    for (const u of pRes.data.users) seenIds.push(u.id);
    if (!pRes.data.more) break;
    page++;
  }
  assert.equal(seenIds.length, totalExpected);
  assert.equal(new Set(seenIds).size, totalExpected);
});
