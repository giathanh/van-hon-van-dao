import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

const { player, ws, close, pool } = await boot();
after(close);

interface Message { channel: string; from: string; text: string; to?: string; guildId?: string }

function listen(room: Room) {
  const inbox: Message[] = [], errors: string[] = [];
  room.onMessage('*', () => {});
  room.onMessage('chat', (m: Message) => inbox.push(m));
  room.onMessage('toast', (m: string) => errors.push(m));
  return {
    room,
    texts: () => inbox.map(m => m.text),
    receive: (text: string) => waitFor(() => inbox.find(m => m.text === text), 'chat: ' + text),
    reject: async (payload: object) => {
      const start = errors.length;
      room.send('chat', payload);
      return waitFor(() => errors[start], 'chat rejection: ' + JSON.stringify(payload));
    },
  };
}

test('chat routes across rooms, follows live membership and never broadcasts rejected messages', async () => {
  const a = await player(), b = await player(), c = await player();
  const alice = listen(await new Client(ws).create('world', { token: a.token }));
  const bob = listen(await new Client(ws).create('world', { token: b.token }));
  const carol = listen(await new Client(ws).joinById(alice.room.roomId, { token: c.token }));
  assert.notEqual(alice.room.roomId, bob.room.roomId);

  const { data: { guild } } = await a.post('/api/social/guild/create', { name: 'Bang Thử' });
  assert.equal((await b.post('/api/social/guild/join', { id: guild.id })).status, 200);
  assert.equal((await a.post('/api/social/guild/approve', { id: guild.id, name: b.name })).status, 200);
  for (const [sender, target] of [[a, b], [b, a], [c, a]]) {
    assert.equal((await sender.post('/api/extras/friends/add', { name: target.name })).status, 200);
  }

  assert.equal((await b.post('/api/extras/friends/accept', { name: a.name })).status, 200);
  alice.room.send('chat', 'hello');
  for (const recipient of [alice, bob, carol]) assert.equal((await recipient.receive('hello')).channel, 'world');

  alice.room.send('chat', { channel: 'guild', guildId: guild.id, text: 'guild one' });
  const guildMessage = await bob.receive('guild one');
  assert.deepEqual([guildMessage.channel, guildMessage.guildId], ['guild', guild.id]);
  alice.room.send('chat', { channel: 'friend', to: b.name, from: c.name, text: 'private one' });
  const first = await bob.receive('private one');
  assert.deepEqual([first.channel, first.from, first.to], ['friend', a.name, b.name]);

  assert.match(await carol.reject({ channel: 'friend', to: a.name, text: 'one way' }), /thêm nhau/i);
  await carol.reject({ channel: 'friend', text: 'missing recipient' });
  await carol.reject({ channel: 'unknown', text: 'invalid' });
  await carol.reject({ channel: 'guild', guildId: guild.id, text: 'forged' });
  assert.equal((await c.post('/api/social/guild/join', { id: guild.id })).status, 200);
  assert.equal((await a.post('/api/social/guild/approve', { id: guild.id, name: c.name })).status, 200);
  alice.room.send('chat', { channel: 'friend', to: b.name, text: 'private two' });
  await bob.receive('private two');
  alice.room.send('chat', { channel: 'guild', guildId: guild.id, text: 'guild two' });
  await Promise.all([alice, bob, carol].map(peer => peer.receive('guild two')));
  assert.match(await alice.reject({ channel: 'world', text: 'sixth' }), /quá nhanh/i);

  assert.equal((await b.post('/api/social/guild/leave')).status, 200);
  assert.equal((await b.post('/api/social/guild/join', { id: guild.id })).status, 200);
  assert.equal((await a.post('/api/social/guild/approve', { id: guild.id, name: b.name })).status, 200);
  assert.equal((await a.post('/api/social/guild/kick', { id: guild.id, name: b.name })).status, 200);
  carol.room.send('chat', { channel: 'guild', guildId: guild.id, text: 'after leave' });
  await alice.receive('after leave');
  // A world message acts as a delivery barrier on every socket before checking for leaks.
  bob.room.send('chat', { channel: 'world', text: 'ready' });
  await Promise.all([alice, bob, carol].map(peer => peer.receive('ready')));
  const shared = ['hello', 'guild one', 'private one', 'private two', 'guild two'];
  assert.deepEqual(alice.texts(), [...shared, 'after leave', 'ready']);
  assert.deepEqual(bob.texts(), [...shared, 'ready']);
  assert.deepEqual(carol.texts(), ['hello', 'guild two', 'after leave', 'ready']);

  const token = bob.room.reconnectionToken;
  bob.room.reconnection.enabled = false;
  await bob.room.leave(false);
  const back = listen(await new Client(ws).reconnect(token));
  await back.reject({ channel: 'guild', guildId: guild.id, text: 'former member' });
  carol.room.send('chat', { channel: 'guild', guildId: guild.id, text: 'after reconnect' });
  await alice.receive('after reconnect');
  back.room.send('chat', { channel: 'friend', to: a.name, text: 'reply' });
  await Promise.all([back.receive('reply'), alice.receive('reply')]);
  await alice.room.leave();
  assert.match(await back.reject({ channel: 'friend', to: a.name, text: 'offline' }), /thư/i);
  back.room.send('chat', { channel: 'world', text: 'done' });
  await Promise.all([back.receive('done'), carol.receive('done')]);
  assert.deepEqual(back.texts(), ['reply', 'done']);
  assert.deepEqual(carol.texts(), ['hello', 'guild two', 'after leave', 'ready', 'after reconnect', 'done']);
  await Promise.all([back.room.leave(), carol.room.leave()]);
});

test('a queued message cannot follow its sender to another guild', async () => {
  const a = await player();
  const peer = listen(await new Client(ws).create('world', { token: a.token }));
  const { data: { guild } } = await a.post('/api/social/guild/create', { name: 'Bang Cũ' });
  await a.post('/api/social/guild/leave');
  const other = await player();
  const next = await other.post('/api/social/guild/create', { name: 'Bang Mới' });
  assert.equal((await a.post('/api/social/guild/join', { id: next.data.guild.id })).status, 200);
  assert.equal((await other.post('/api/social/guild/approve', { id: next.data.guild.id, name: a.name })).status, 200);
  assert.match(await peer.reject({ channel: 'guild', guildId: guild.id, text: 'old' }), /thay đổi/);
  assert.deepEqual(peer.texts(), []);
  await peer.room.leave();
});

test('guild and private contacts precede the first message even when the REST reload is delayed', async () => {
  const { onlineCharacters } = await import('../dist-server/character.js');
  const a = await player(), b = await player();
  const { data: { guild } } = await a.post('/api/social/guild/create', { name: 'Bang Mây' });
  await a.post('/api/extras/friends/add', { name: b.name });
  const alice = listen(await new Client(ws).create('world', { token: a.token }));
  const bob = await new Client(ws).create('world', { token: b.token });
  let contacts: { guildId?: string; friends: string[] } | undefined;
  const deliveries: (typeof contacts)[] = [];
  bob.onMessage('*', () => {});
  bob.onMessage('chatContacts', snapshot => { contacts = snapshot; });
  bob.onMessage('chat', () => { deliveries.push(contacts); });
  await waitFor(() => contacts, 'initial contacts');

  const session = onlineCharacters.get((await b.me()).id)!;
  const reload = session.reload;
  async function duringReload(change: () => Promise<{ status: number }>, payload: Omit<Message, 'from'>, sender = alice.room) {
    const ready = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>();
    session.reload = async () => {
      session.reload = reload;
      ready.resolve();
      await resume.promise;
      await reload();
    };
    const pending = change();
    try {
      await Promise.race([ready.promise, pending.then(() => assert.fail('missing REST reload'))]);
      const count = deliveries.length;
      sender.send('chat', payload);
      await waitFor(() => deliveries.length > count, 'message during reload');
      return deliveries[count];
    } finally {
      resume.resolve();
      assert.equal((await pending).status, 200);
    }
  }
  await b.post('/api/social/guild/join', { id: guild.id });
  const joined = await duringReload(() => a.post('/api/social/guild/approve', { id: guild.id, name: b.name }),
    { channel: 'guild', guildId: guild.id, text: 'welcome' });
  assert.equal(joined?.guildId, guild.id);
  const added = await duringReload(() => b.post('/api/extras/friends/accept', { name: a.name }),
    { channel: 'friend', to: b.name, text: 'hello friend' });
  assert.deepEqual(added?.friends, [a.name]);
  const c = await player();
  await c.post('/api/extras/friends/add', { name: b.name });
  const carol = listen(await new Client(ws).create('world', { token: c.token }));
  const echoed = await duringReload(() => b.post('/api/extras/friends/accept', { name: c.name }),
    { channel: 'friend', to: c.name, text: 'first outgoing' }, bob);
  await carol.receive('first outgoing');
  assert.deepEqual(echoed?.friends, [a.name, c.name]);
  assert.equal(deliveries.length, 3);
  await Promise.all([alice.room.leave(), bob.leave(), carol.room.leave()]);
});

test('saved names do not grant private chat and removing a friend revokes it', async () => {
  const a = await player(), b = await player();
  for (const [owner, peer] of [[a, b], [b, a]]) {
    await pool.query("update characters set state=jsonb_set(state,'{friends}',$1::jsonb) where name=$2",
      [JSON.stringify([peer.name]), owner.name]);
  }
  const alice = listen(await new Client(ws).create('world', { token: a.token }));
  const bob = listen(await new Client(ws).create('world', { token: b.token }));
  const message = { channel: 'friend', to: b.name };
  try {
    assert.match(await alice.reject({ ...message, text: 'saved only' }), /thêm nhau/i);
    assert.equal((await a.post('/api/extras/friends/add', { name: b.name })).status, 200);
    assert.equal((await b.post('/api/extras/friends/accept', { name: a.name })).status, 200);
    alice.room.send('chat', { ...message, text: 'accepted' });
    await bob.receive('accepted');
    assert.equal((await b.post('/api/extras/friends/remove', { name: a.name })).status, 200);
    assert.match(await alice.reject({ ...message, text: 'removed' }), /thêm nhau/i);
    assert.deepEqual(bob.texts(), ['accepted']);
  } finally {
    await Promise.all([alice.room.leave(), bob.room.leave()]);
  }
});
