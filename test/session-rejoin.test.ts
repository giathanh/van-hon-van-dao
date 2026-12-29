// A reloading tab only auto-rejoins if no newer session entered since its own (issue #331).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const { ws, player, close } = await boot();
after(close);
const { STALE_SESSION_CODE } = await import('../dist-server/WorldRoom.js');

async function enter(token: string, expectedSession?: number) {
  const options: Record<string, unknown> = { token };
  if (expectedSession !== undefined) options.expectedSession = expectedSession;
  const room = await new Client(ws).joinOrCreate<any>('world', options);
  for (const type of ['vfx', 'chat', 'syncState', 'toast', 'result', 'chatContacts', 'gain', 'npcTalk', 'destinations', 'economyNotices', 'dungeonCall']) {
    room.onMessage(type, () => {});
  }
  const left: { code?: number; reason?: string } = {};
  room.onLeave((code, reason) => { left.code = code; left.reason = reason; });
  const self = await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  return { room, self, left };
}

test('normal F5 refresh auto-rejoins while a disconnected tab cannot reclaim from a newer session', async () => {
  const a = await player();
  assert.equal((await a.get('/api/auth/character')).data.character.session_seq, 0);

  // Tab A enters the world: server assigns session_seq = 1.
  const tabA1 = await enter(a.token);
  assert.equal(tabA1.self.sessionSeq, 1);
  assert.equal((await a.get('/api/auth/character')).data.character.session_seq, 1);

  // Normal F5 reload on Tab A: expectedSession matches 1 -> auto-rejoins and advances to 2.
  const tabA2 = await enter(a.token, 1);
  assert.equal(tabA2.self.sessionSeq, 2);
  assert.equal((await a.get('/api/auth/character')).data.character.session_seq, 2);
  await waitFor(() => tabA1.left.code === 4000, 'old tab A socket replaced by reload');

  // Colyseus grace-period reconnect on Tab A keeps session_seq = 2 so a later F5 still works.
  const ticket = tabA2.room.reconnectionToken;
  tabA2.room.reconnection.enabled = false;
  await tabA2.room.leave(false);
  const reconnected = await new Client(ws).reconnect<any>(ticket);
  reconnected.onMessage('*', () => {});
  await waitFor(() => reconnected.state?.players?.get(reconnected.sessionId), 'reconnected');
  assert.equal((await a.get('/api/auth/character')).data.character.session_seq, 2);

  // Another F5 reload on Tab A with expectedSession = 2 -> succeeds and advances to 3.
  const tabA3 = await enter(a.token, 2);
  assert.equal(tabA3.self.sessionSeq, 3);
  assert.equal((await a.get('/api/auth/character')).data.character.session_seq, 3);

  // Tab A loses network without ever receiving close code 4000.
  tabA3.room.reconnection.enabled = false;
  tabA3.room.connection.close(4010);
  await sleep(150);

  // Meanwhile the player opens desktop (Tab B) and signs in: session_seq advances to 4.
  const tabB = await enter(a.token);
  assert.equal(tabB.self.sessionSeq, 4);
  assert.equal((await a.get('/api/auth/character')).data.character.session_seq, 4);

  // Old Tab A reloads and tries to auto-rejoin with its stale session number (3):
  // rejected with STALE_SESSION_CODE, session_seq stays 4, and Tab B is untouched.
  await assert.rejects(
    enter(a.token, 3),
    (e: { code?: number }) => e.code === STALE_SESSION_CODE,
  );
  // Malformed expectedSession values are also refused without disturbing Tab B.
  for (const bad of [-1, 1.5, 2_147_483_648, '4' as unknown as number]) {
    await assert.rejects(
      enter(a.token, bad),
      (e: { code?: number }) => e.code === STALE_SESSION_CODE,
    );
  }
  await sleep(200);
  assert.equal(tabB.left.code, undefined, 'desktop session stays connected');
  assert.equal((await a.get('/api/auth/character')).data.character.session_seq, 4);

  // Explicit "Tiếp tục" / "Kết nối lại" sends no expectedSession and takes the character back.
  const takeover = await enter(a.token);
  assert.equal(takeover.self.sessionSeq, 5);
  await waitFor(() => tabB.left.code === 4000, 'desktop session kicked on explicit takeover');
  await takeover.room.leave();
});
