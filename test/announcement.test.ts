// The admins' server-wide announcement: who may send it, who receives it, how long it lasts.
import assert from 'node:assert/strict';
import { after, mock, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, waitFor } from './helpers.ts';
import { Banner, clearTop, findSpot, isClosed, readAnnouncement, rememberClosed } from '../src/client/announcement.ts';

const { player, pool, ws, close } = await boot();
after(close);
const { loadAnnouncement } = await import('../dist-server/announcement.js');
const { PORTALS } = await import('../dist-server/world.js');
const api = '/api/moderation/admin/announcement';

const admin = await player();
await pool.query('update users set is_admin=true where id=$1', [(await admin.me()).user_id]);
const send = (body: object = {}) => admin.post(api, { text: 'Bảo trì lúc 22:00', kind: 'maintenance', minutes: 30, ...body });
/** Lets the cooldown between two announcements pass. */
const rest = () => pool.query(`update server_announcement set created_at = created_at - interval '1 minute'`);

async function enter(token?: string, roomId?: string) {
  const options = { token: token ?? (await player()).token };
  const room: any = roomId ? await new Client(ws).joinById(roomId, options) : await new Client(ws).create('world', options);
  room.onMessage('*', () => {});
  const self = () => room.state?.players?.get(room.sessionId);
  await waitFor(self, 'join');
  const seen = () => readAnnouncement(room.state.announcement);
  return { room, self, seen, world: matchMaker.getLocalRoomById(room.roomId) as any };
}

test('only admins read, send or remove announcements', async () => {
  const user = await player();
  assert.equal((await user.get(api)).status, 403);
  assert.equal((await user.post(api, { text: 'Giả mạo', kind: 'general', minutes: 5 })).status, 403);
  assert.equal((await user.post(api + '/remove', { id: crypto.randomUUID() })).status, 403);
  assert.equal((await pool.query('select 1 from server_announcement')).rowCount, 0);
});

test('bad announcements are refused', async () => {
  for (const body of [{ text: '' }, { text: '   ' }, { text: 'a'.repeat(201) }, { text: 5 }, { kind: 'constructor' }, { kind: 'gift' },
    { minutes: 0 }, { minutes: 1.5 }, { minutes: 7 * 24 * 60 + 1 }]) {
    assert.equal((await send(body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await admin.get(api)).data.announcement, null);
});

test('every map receives it, newcomers too, and a new one replaces the old', async () => {
  const back = PORTALS.find((p: any) => p.to === 'village' && p.map === 'nongtrai')!;
  const [a, b, c, d] = [await player(), await player({ map: 'cave', x: 800, y: 620 }), await player(),
    await player({ map: 'nongtrai:x', x: back.x, y: back.y })];
  const village = await enter(a.token);
  const cave = await enter(b.token, village.room.roomId), realm = await enter(c.token, village.room.roomId);
  const farm = await enter(d.token, village.room.roomId), elsewhere = await enter();
  realm.room.send('dungeon', 'enter');
  await waitFor(() => realm.self().map.startsWith('bicanh:'), 'in the secret realm');
  assert.equal(cave.self().map, 'cave');
  assert.ok(farm.self().map.startsWith('nongtrai:'));

  const html = '<img src=x onerror=alert(1)>';
  const first = await send({ text: `  ${html}\n` });
  assert.equal(first.status, 201);
  const id = first.data.announcement.id;
  const all = [village, cave, realm, farm, elsewhere];
  for (const p of all) await waitFor(() => p.seen()?.id === id, 'announcement on ' + p.self().map);
  assert.equal(village.seen()!.text, html, 'kept as plain text');
  assert.equal(village.seen()!.kind, 'maintenance');

  const late = await enter(undefined, village.room.roomId);
  assert.equal(late.seen()?.id, id, 'whoever comes later sees it');

  assert.equal((await send({ text: 'Bấm nhầm' })).status, 429);
  await rest();
  const second = await send({ text: 'Lễ hội tối nay', kind: 'event', minutes: 60 });
  assert.equal(second.status, 201);
  for (const p of [...all, late]) await waitFor(() => p.seen()?.text === 'Lễ hội tối nay', 'replaced');
  assert.equal((await pool.query('select 1 from server_announcement')).rowCount, 1);

  // A stale page must not take down the newer announcement.
  assert.equal((await admin.post(api + '/remove', { id })).status, 409);
  assert.equal((await admin.post(api + '/remove', { id: second.data.announcement.id })).status, 200);
  for (const p of [...all, late]) await waitFor(() => p.room.state.announcement === '', 'removed');
  assert.equal((await admin.get(api)).data.announcement, null);
  assert.equal((await admin.post(api + '/remove', { id: second.data.announcement.id })).status, 409);
  await loadAnnouncement();
  const after = await enter();
  assert.equal(after.room.state.announcement, '', 'a removed announcement stays gone after a restart');
  await Promise.all([...all, late, after].map(p => p.room.leave()));

  const log = (await admin.get('/api/moderation/admin/log')).data.log;
  assert.deepEqual(log.map((l: any) => l.action), ['unannounce', 'announce', 'announce']);
  assert.equal(log[1].note, 'Sự kiện: Lễ hội tối nay');
  assert.ok(log[1].until_at);
});

test('a restart keeps an announcement in force, and it ends on time', async () => {
  await rest();
  const sent = (await send({ text: 'Cập nhật mới', kind: 'general', minutes: 10 })).data.announcement;
  assert.ok(Math.abs(sent.expiresAt - Date.now() - 10 * 60_000) < 5000);
  // Change the stored row behind the server's back: only a fresh read of the database can show this.
  await pool.query(`update server_announcement set text='Từ cơ sở dữ liệu', expires_at=now() + interval '1500 milliseconds'`);
  await loadAnnouncement();
  const p = await enter();
  assert.equal(p.seen()?.text, 'Từ cơ sở dữ liệu');
  await waitFor(() => p.room.state.announcement === '', 'expired');
  assert.equal((await admin.get(api)).data.announcement, null);
  await loadAnnouncement();
  const later = await enter();
  assert.equal(later.room.state.announcement, '');
  await Promise.all([p.room.leave(), later.room.leave()]);
});

test('a closed announcement stays closed on that machine', () => {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  assert.equal(isClosed(store, 'one'), false);
  rememberClosed(store, 'one');
  assert.equal(isClosed(store, 'one'), true);
  assert.equal(isClosed(store, 'two'), false);
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  rememberClosed(broken, 'one');
  assert.equal(isClosed(broken, 'one'), false);
  assert.equal(readAnnouncement(''), undefined);
  assert.equal(readAnnouncement('{'), undefined);
});

test('the banner goes below whatever stands in its way at the top', () => {
  const strip = { left: 400, right: 800, height: 40 };
  assert.equal(clearTop(strip, 14, []), 14);
  assert.equal(clearTop(strip, 14, [{ left: 0, right: 300, top: 0, bottom: 120 }]), 14, 'beside it');
  assert.equal(clearTop(strip, 14, [{ left: 350, right: 850, top: 6, bottom: 130 }]), 138);
  assert.equal(clearTop(strip, 8, [{ left: 450, right: 700, top: 56, bottom: 120 }, { left: 450, right: 700, top: 8, bottom: 50 }]), 128);
  assert.equal(clearTop(strip, 14, [{ left: 0, right: 900, top: 600, bottom: 700 }]), 14, 'far below');
});

test('a banner without room in its own column moves to a free one', () => {
  const screen = { width: 800, height: 400 }, home = { left: 200, top: 10, width: 400 };
  const height = () => 40;
  assert.deepEqual(findSpot(home, screen, [], [], height), { left: 200, top: 10, width: 400, room: 382 });
  const chat = { left: 0, right: 450, top: 0, bottom: 300 }, skills = { left: 0, right: 800, top: 340, bottom: 400 };
  const spot = findSpot(home, screen, [chat], [skills], height)!;
  assert.ok(spot.left >= chat.right, JSON.stringify(spot));
  assert.ok(spot.top + 40 <= skills.top);
  assert.equal(findSpot(home, screen, [{ left: 0, right: 800, top: 0, bottom: 320 }], [skills], height), undefined);
  // An opened banner grows down to the controls at most.
  assert.equal(findSpot(home, screen, [], [skills], height)!.room, 322);
});

test('the banner shows, logs and speaks each announcement once, and stays closed once closed', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const view = { shown: '', spoken: '', aside: false, open: false }, logged: string[] = [];
    const page = () => new Banner({
      show: (a, kind) => { view.shown = `${kind}: ${a.text}`; }, hide: () => { view.shown = ''; },
      speak: text => { view.spoken = text; }, aside: on => { view.aside = on; }, expand: on => { view.open = on; },
    }, (kind, text) => logged.push(`${kind}: ${text}`), { maintenance: 'Bảo trì' }, () => store);
    const raw = (id: string, kind = 'maintenance') => JSON.stringify({ id, kind, text: '<b>' + id + '</b>', expiresAt: 0 });
    const banner = page();
    banner.update(raw('one')); banner.update(raw('one'));
    assert.equal(view.shown, 'Bảo trì: <b>one</b>');
    assert.deepEqual(logged, ['Bảo trì: <b>one</b>']);
    mock.timers.tick(300);
    assert.equal(view.spoken, 'Thông báo Bảo trì: <b>one</b>');
    banner.warning(true); assert.equal(view.aside, true);
    banner.warning(false); assert.equal(view.aside, false);
    banner.toggle(); assert.equal(view.open, true);
    banner.close();
    assert.deepEqual([view.shown, view.spoken, view.open], ['', '', false]);
    banner.reset(); banner.update(raw('one'));
    assert.equal(view.shown, '', 'closed for this session');
    page().update(raw('one'));
    assert.equal(view.shown, '', 'closed after a reload');
    banner.update(raw('two', 'constructor'));
    assert.equal(view.shown, 'Thông báo: <b>two</b>');
    banner.update('');
    mock.timers.tick(300);
    assert.deepEqual([view.shown, view.spoken], ['', ''], 'an ended announcement is not spoken');
  } finally { mock.timers.reset(); }
});
