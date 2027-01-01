import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { format } from 'node:util';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

// Exercise room admission independently of the production database identity check.
delete process.env.CLUSTER_ID;
delete process.env.CLUSTER_ORIGINS;
const { ws, port, player, pool, close } = await boot();
after(close);
const worlds = () => matchMaker.query({ name: 'world' });
const join = (token: string) => new Client(ws).joinOrCreate('world', { token });

async function status(expected: 'online' | 'full' | 'maintenance') {
  const res = await fetch(`http://127.0.0.1:${port}/api/cluster/status`, {
    headers: { Origin: 'https://other.example.test' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(await res.json(), { status: expected });
}

test('standalone worlds can still be created independently', async () => {
  const a = await join((await player()).token), b = await new Client(ws).create('world', { token: (await player()).token });
  assert.notEqual(a.roomId, b.roomId);
  await status('online');
  await Promise.all([a.leave(), b.leave()]);
  await waitFor(async () => !(await worlds()).length, 'standalone worlds disposed');
});

test('standalone overflow returns 409 instead of quietly creating a second room', async t => {
  const first = await join((await player()).token);
  const world = matchMaker.getLocalRoomById(first.roomId)!;
  await world.setMatchmaking({ maxClients: 2 });
  const second = await join((await player()).token);
  try {
    t.mock.method(console, 'error', () => {});
    await assert.rejects(join((await player()).token), { code: 409, message: /Máy chủ đã đầy/ });
    assert.deepEqual((await worlds()).map(w => w.roomId), [first.roomId]);
  } finally {
    await Promise.all([first.leave(), second.leave()]);
    await waitFor(async () => !(await worlds()).length, 'standalone room disposed');
  }
});

test('one cluster seat survives concurrent joins, a lost connection and reconnection', async t => {
  process.env.CLUSTER_ID = 's1';
  await status('online');
  const [a, b, c, d] = [await player(), await player(), await player(), await player()];
  const first = await join(a.token);
  const world = matchMaker.getLocalRoomById(first.roomId)!;
  await world.setMatchmaking({ maxClients: 2 });
  const errors = t.mock.method(console, 'error', () => {});
  await assert.rejects(new Client(ws).create('world', { token: b.token }), /đã có thế giới/);
  errors.mock.restore();
  assert.ok(!errors.mock.calls.some(call => format(...call.arguments).includes(b.token)), 'creation errors must redact tokens');
  await status('online');

  const results = await Promise.allSettled([join(b.token), join(c.token)]);
  const winner = results.find(r => r.status === 'fulfilled');
  const loser = results.find(r => r.status === 'rejected');
  assert.ok(winner && loser);
  assert.equal(loser.reason.code, 409);
  assert.match(loser.reason.message, /đã đầy/);
  const second = winner.value;
  assert.equal(second.roomId, first.roomId);
  assert.deepEqual((await worlds()).map(w => w.roomId), [first.roomId]);
  await status('full');

  const ticket = second.reconnectionToken;
  second.reconnection.enabled = false;
  await second.leave(false);
  await waitFor(() => world.clients.length === 1, 'socket dropped');
  await status('full');
  await assert.rejects(join(d.token), /đã đầy/);
  const back = await new Client(ws).reconnect(ticket);
  assert.equal(back.roomId, first.roomId);
  assert.equal(back.sessionId, second.sessionId);
  await status('full');

  await back.leave();
  await waitFor(() => !world.locked, 'seat released');
  await status('online');
  const next = await join(d.token);
  assert.equal(next.roomId, first.roomId);
  await status('full');
  await Promise.all([first.leave(), next.leave()]);
  await waitFor(async () => !(await worlds()).length, 'cluster world disposed');
  await status('online');
  const fresh = await join(a.token);
  assert.notEqual(fresh.roomId, first.roomId);
  await fresh.leave();
  await waitFor(async () => !(await worlds()).length, 'replacement disposed before testing outages');
});

test('database failures report maintenance without error details', async t => {
  t.mock.method(pool, 'query', async () => { throw new Error('database unavailable'); });
  await status('maintenance');
});
