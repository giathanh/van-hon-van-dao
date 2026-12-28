// The saved Đạo Ảnh reaches everybody in the room, survives a new session, and only counts while it is unlocked.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';
import { wornDaoAnh } from '../dist-server/dao-anh.js';

let app: Awaited<ReturnType<typeof boot>>;
before(async () => { app = await boot(); });
after(() => app.close());
const join = async (token: string) => {
  const room = await new Client(app.ws).joinOrCreate('world', { token });
  room.onMessage('*', () => {});
  return room;
};

test('only a form that exists and is unlocked is worn', () => {
  const daoAnh = ['Lâm Nghịch', 'constructor'];
  assert.equal(wornDaoAnh({ daoAnh, activeDaoAnh: 'Lâm Nghịch' }), 'Lâm Nghịch');
  for (const activeDaoAnh of [undefined, '', 'Tử Mị Nhi', 'constructor', 7]) assert.equal(wornDaoAnh({ daoAnh, activeDaoAnh }), '');
  assert.equal(wornDaoAnh({ activeDaoAnh: 'Lâm Nghịch' }), '');
  assert.equal(wornDaoAnh(undefined), '');
});

test('another client sees the chosen form, also after a new session, until it is taken off', async () => {
  const [a, b] = await Promise.all([app.player(), app.player()]);
  let ra = await join(a.token); const rb = await join(b.token);
  const seen = () => (rb.state as any).players?.get(ra.sessionId);
  await waitFor(seen, 'both in the room');
  assert.equal(seen().daoAnh, '');
  assert.equal((await a.get('/api/progression/story')).data.activeDaoAnh, '');

  assert.equal((await a.post('/api/progression/daoanh/activate', { name: 'Tử Mị Nhi' })).status, 400); // locked
  assert.equal((await a.post('/api/progression/daoanh/activate', { name: 'Uyển Nhi' })).status, 200);
  await waitFor(() => seen().daoAnh === 'Uyển Nhi', 'the form on the other client');

  await ra.leave(); ra = await join(a.token);
  await waitFor(() => seen()?.daoAnh === 'Uyển Nhi', 'the form after a new session');

  assert.equal((await a.post('/api/progression/daoanh/deactivate')).status, 200);
  await waitFor(() => seen().daoAnh === '', 'the own body again');
  await Promise.all([ra.leave(), rb.leave()]);
});

test('a locked form in the save is not shown to anybody', async () => {
  const a = await app.player({}, { daoAnh: ['Lâm Nghịch'], activeDaoAnh: 'Tử Mị Nhi' });
  const room = await join(a.token);
  await waitFor(() => (room.state as any).players?.get(room.sessionId), 'the player');
  assert.equal((room.state as any).players.get(room.sessionId).daoAnh, '');
  await room.leave();
});
