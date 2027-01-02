import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, post, get, ws, pool, close } = await boot();
after(close);
type Player = Awaited<ReturnType<typeof player>>;
const api = '/api/moderation';

async function enter(token: string) {
  const room: Room = await new Client(ws).joinOrCreate('world', { token });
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
      where datname=current_database() and wait_event_type='Lock' and query like '%from "party_members"%'`)).rows.length, 'join is held');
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
  const { data: { token } } = await post('/api/auth/register', undefined, { email: 'player308@example.com', password: 'password123' });
  assert.equal((await post('/api/auth/character', token, { name: 'Lam Vân', gender: 'nam', weapon: 'Kiếm' })).status, 201);
  assert.equal((await get('/api/auth/character', token)).data.admin, false);
  const actions = ['mute', 'unmute', 'ban', 'unban', 'resolve'];
  const pages = ['overview', 'reports', 'sanctions', 'log', 'users', 'users/' + await userOf(victim)];
  for (const action of actions) {
    const body = { name: victim.name, minutes: 5, id: '00000000-0000-0000-0000-000000000000' };
    assert.equal((await post(`${api}/admin/${action}`, undefined, body)).status, 401, action);
    assert.equal((await post(`${api}/admin/${action}`, token, body)).status, 403, action);
    assert.equal((await user.post(`${api}/admin/${action}`, body)).status, 403, action);
  }
  for (const page of pages) {
    assert.equal((await get(`${api}/admin/${page}`)).status, 401, page);
    assert.equal((await get(`${api}/admin/${page}`, token)).status, 403, page);
    assert.equal((await user.get(`${api}/admin/${page}`)).status, 403, page);
    assert.equal((await admin.get(`${api}/admin/${page}`)).status, 200, page);
  }
  assert.equal((await user.get('/api/auth/character')).data.admin, false);
  assert.equal((await admin.get('/api/auth/character')).data.admin, true);
  assert.equal((await admin.post(api + '/admin/ban', { name: otherAdmin.name, userId: await userOf(otherAdmin) })).status, 403);
  assert.equal((await admin.post(api + '/admin/ban', { name: admin.name })).status, 403);
  // Appointed while muted and banned: no new sanction, but the old ones can still be lifted.
  await pool.query(`update users set banned_at=now(), muted_until=now() + interval '1 day' where id=$1`, [await userOf(otherAdmin)]);
  assert.equal((await admin.post(api + '/admin/mute', { name: otherAdmin.name, minutes: 1 })).status, 403);
  assert.equal((await admin.post(api + '/admin/unmute', { name: otherAdmin.name })).status, 200);
  assert.equal((await admin.post(api + '/admin/unban', { name: otherAdmin.name })).status, 200);
});

const directory = api + '/admin/users';

test('the player directory pages accounts with tied creation dates and includes accounts without characters', async () => {
  const admin = await makeAdmin();
  const { rows } = await pool.query(`insert into users(email, created_at)
    select 'directory' || n || '@example.test', now() - interval '1 day' from generate_series(1,21) n returning id`);
  const newest = (await pool.query("insert into users(email) values ('directory-new@example.test') returning id")).rows[0].id;
  const page = async (n: number) => (await admin.get(directory + '?q=directory&page=' + n + '&pageSize=100')).data;
  const first = await page(1), second = await page(2);
  assert.deepEqual([first.page, first.pageSize, first.total, first.users.length, second.page, second.users.length], [1, 20, 22, 20, 2, 2]);
  assert.deepEqual(await page(1), first);
  assert.equal(first.users[0].id, newest);
  const ids = [...first.users, ...second.users].map(user => user.id);
  assert.deepEqual(ids.sort(), [newest, ...rows.map((row: { id: string }) => row.id)].sort());
  const { user, reportCount, history } = (await admin.get(directory + '/' + newest)).data;
  assert.deepEqual(user, first.users[0]);
  assert.deepEqual([user.name, user.realm, user.layer, user.stones, user.online, reportCount, history], [null, null, null, null, false, 0, []]);
  for (const query of ['page=0', 'page=1.5', 'filter=constructor']) {
    assert.equal((await admin.get(directory + '?' + query)).status, 400, query);
  }
});

test('directory searches are literal and filter online, guest, active sanctions and scheduled deletion', async () => {
  const admin = await makeAdmin(), guest = await player(), guestId = await userOf(guest);
  await pool.query("update users set email='finder_live@example.test' where id=$1", [guestId]);
  await pool.query(`insert into users(email, banned_at, muted_until, delete_after) values
    ('finder%ban@example.test', now(), null, null),
    ('finder-muted@example.test', null, now() + interval '1 hour', null),
    ('finder-deleting@example.test', null, now() - interval '1 minute', now() + interval '1 day')`);
  const search = async (q: string, filter = 'all') => (await admin.get(directory + '?' + new URLSearchParams({ q, filter }))).data.users;
  assert.equal((await search('INdeR')).length, 4);
  const banned = await search('finder%'), guests = await search('finder', 'guest');
  assert.equal(banned.length, 1);
  assert.equal(banned[0].banned, true);
  assert.deepEqual(guests.map((u: any) => u.id), [guestId]);
  assert.deepEqual(await search('finder_'), guests);
  const deleting = await search('finder', 'deleting');
  assert.equal(deleting.length, 1);
  assert.ok(deleting[0].deleteAt);
  assert.equal(deleting[0].mutedUntil, null);
  const sanctioned = await search('finder', 'sanctioned');
  assert.equal(sanctioned.length, 2);
  assert.ok(sanctioned.some((u: any) => u.banned) && sanctioned.some((u: any) => u.mutedUntil));
  assert.deepEqual(await search('finder', 'online'), []);
  const live = await enter(guest.token);
  try {
    const online = await search('finder', 'online');
    assert.equal(online.length, 1);
    assert.equal(online[0].id, guestId);
    assert.ok(online[0].online && online[0].guest);
  } finally { await live.room.leave(); }
});

test('player details mask credentials and keep sanctions tied to the selected account', async () => {
  const admin = await makeAdmin(), target = await player({ spirit_stones: 1234 }), userId = await userOf(target);
  await pool.query("update users set email='private307@example.test', password_hash='secret-hash' where id=$1", [userId]);
  assert.equal((await target.post('/api/social/guild/create', { name: 'Thanh Sơn' })).status, 201);
  assert.equal((await admin.post(api + '/report', { name: target.name, reason: 'Quấy rối' })).status, 201);
  const report = (await admin.get(api + '/admin/reports')).data.reports.find((r: any) => r.target_name === target.name);
  assert.equal((await admin.post(api + '/admin/resolve', { id: report.id })).status, 200);
  const body = { name: target.name, userId, minutes: 5, note: 'spam' }, wrongId = await userOf(admin);
  for (const action of ['mute', 'unmute', 'ban', 'unban']) {
    const path = api + '/admin/' + action;
    assert.equal((await admin.post(path, { ...body, userId: wrongId })).status, 409);
    assert.equal((await admin.post(path, body)).status, 200);
  }
  const list = (await admin.get(directory + '?q=' + encodeURIComponent(target.name.slice(1).toUpperCase()))).data;
  const detail = (await admin.get(directory + '/' + userId)).data;
  assert.doesNotMatch(JSON.stringify([list, detail]), /password|token|secret-hash|private307@example\.test/i);
  assert.deepEqual(list.users.find((u: any) => u.id === userId), detail.user);
  assert.equal(detail.user.stones, String((await target.me()).spirit_stones));
  assert.deepEqual([detail.email, detail.emailVerified, detail.map, detail.guild, detail.reportCount],
    ['pr***@example.test', true, 'Sương Khẩu', 'Thanh Sơn', 1]);
  assert.deepEqual(detail.history.map((h: any) => h.action), ['unban', 'ban', 'unmute', 'mute']);
  assert.equal(detail.history[3].note, 'spam');
  assert.ok(detail.history[3].until);
  await pool.query("update users set email='ab***@example.test' where id=$1", [userId]);
  assert.equal((await admin.get(directory + '/' + userId)).data.email, 'ab****@example.test');
});

test('a muted account cannot chat or send mail, and connections without a character are refused', async () => {
  const a = await player(), b = await player(), admin = await makeAdmin();
  const [alice, bob] = [await enter(a.token), await enter(b.token)];
  const bareToken = (await post('/api/auth/guest')).data.token;
  await assert.rejects(() => new Client(ws).joinOrCreate('world', {}), /đăng nhập/);
  await assert.rejects(() => new Client(ws).joinOrCreate('world', { token: bareToken }), /nhân vật/);
  assert.equal((await admin.post(api + '/admin/mute', { name: a.name, minutes: 10, note: 'spam' })).status, 200);
  alice.room.send('chat', 'muted line');
  await alice.refused(/cấm chat/);
  assert.equal((await a.post('/api/extras/mail/send', { to: b.name, body: 'hi' })).status, 403);
  bob.room.send('chat', 'marker');
  await bob.heard('marker');
  assert.deepEqual(bob.texts(), ['marker']);
  assert.equal((await admin.post(api + '/admin/unmute', { name: a.name })).status, 200);
  alice.room.send('chat', 'free again');
  await bob.heard('free again');
  const log = (await admin.get(api + '/admin/log')).data.log.filter((l: any) => l.target_name === a.name);
  assert.deepEqual(log.map((l: any) => [l.action, l.note, l.admin_name]), [['unmute', '', admin.name], ['mute', 'spam', admin.name]]);
  for (const p of [alice, bob]) await p.room.leave();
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
