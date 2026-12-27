import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);

async function join(token: string) {
  const room = await new Client(ws).joinOrCreate('world', { token });
  const self = () => room.state?.players?.get(room.sessionId);
  const results: { action: string; ok: boolean }[] = [];
  room.onMessage('result', msg => results.push(msg));
  room.onMessage('*', () => {});
  await waitFor(self, 'joined world');
  const send = async (action: string, value?: string) => {
    room.send(action, value);
    return (await waitFor(() => results.shift(), action)).ok;
  };
  return { room, self, send };
}

test('only discovered destinations survive logout and fast travel costs no stones', async () => {
  const account = await player({ x: 2200, y: 110 });
  const first = await join(account.token);
  assert.equal(await first.send('teleport', 'sect'), false);
  assert.equal(await first.send('travel'), true);
  await waitFor(() => first.self().map === 'sect', 'portal arrival');
  assert.equal(await first.send('teleport', 'village'), true);
  await first.room.leave();
  await waitFor(async () => (await account.me()).state.visitedMaps?.includes('sect'), 'saved unlock');
  const { room, self, send } = await join(account.token);
  for (const id of ['village', 'sea', 'constructor', 'nongtrai:other', 'bicanh:other']) {
    assert.equal(await send('teleport', id), false);
  }
  assert.equal(await send('teleport', 'sect'), true);
  await waitFor(() => self().map === 'sect', 'fast travel');
  assert.equal(self().spiritStones, 50);
  assert.equal(await send('dungeon', 'enter'), true);
  assert.equal(await send('teleport', 'village'), false);
  await room.leave();
});

test('a downed character cannot teleport even to an unlocked destination', async () => {
  const account = await player({ map: 'sect' }, { vitals: { hp: 0, mp: 0, lastCombatAt: Date.now() } });
  const { room, self, send } = await join(account.token);
  assert.equal(self().hp, 0);
  assert.equal(await send('teleport', 'village'), false);
  await room.leave();
});
