import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);

function listen(room: Room) {
  const texts: string[] = [];
  room.onMessage('*', () => {});
  room.onMessage('chat', ({ text }: { text: string }) => texts.push(text));
  return (text: string) => waitFor(() => texts.includes(text), text);
}

test('concurrent joins in different rooms keep one chat owner, including after same-room takeover', async () => {
  const { token } = await player();
  const peer = await new Client(ws).create('world', { token: (await player()).token });
  const peerReceived = listen(peer);
  const attempts = await Promise.allSettled([
    new Client(ws).create('world', { token }),
    new Client(ws).create('world', { token }),
  ]);
  const owners = attempts.filter(result => result.status === 'fulfilled');
  assert.equal(owners.length, 1);
  const rejected = attempts.find(result => result.status === 'rejected');
  assert.match(rejected?.reason.message, /phòng khác/);
  const owner = owners[0].value;
  const ownerReceived = listen(owner);
  await assert.rejects(new Client(ws).joinById(peer.roomId, { token }), /phòng khác/);
  owner.send('chat', 'still online');
  await peerReceived('still online');
  peer.send('chat', 'reply');
  await ownerReceived('reply');

  const next = await new Client(ws).joinById(owner.roomId, { token });
  const nextReceived = listen(next);
  next.send('chat', 'after takeover');
  await peerReceived('after takeover');
  peer.send('chat', 'next reply');
  await nextReceived('next reply');
  await Promise.all([next.leave(), peer.leave()]);
});
