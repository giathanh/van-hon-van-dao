import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

const { player, pool, ws, close } = await boot();
after(close);
type Player = Awaited<ReturnType<typeof player>>;
const path = '/api/extras/friends';
const act = (actor: Player, action: string, target: Player) => actor.post(path + '/' + action, { name: target.name });
async function list(who: Player) {
  const { status, data } = await who.get(path);
  assert.equal(status, 200);
  return data;
}
const empty = { friends: [], incoming: [], outgoing: [], saved: [] };
const offline = (who: Player) => ({ name: who.name, online: false });

test('friends', async (t) => {
  await t.test('only the sender may withdraw and only the recipient may answer', async () => {
    const [a, b, outsider] = await Promise.all([player(), player(), player()]);
    assert.equal((await act(a, 'add', a)).status, 400);
    assert.equal((await a.post(path + '/add', { name: 'Không tồn tại' })).status, 404);
    assert.equal((await act(a, 'add', b)).status, 200);
    assert.equal((await act(a, 'add', b)).status, 409);
    const denied = await Promise.all([act(a, 'accept', b), act(a, 'decline', b), act(b, 'cancel', a),
      act(a, 'remove', b), act(outsider, 'accept', a), act(outsider, 'cancel', b)]);
    for (const reply of denied) assert.equal(reply.status, 409);
    assert.deepEqual(await list(a), { ...empty, outgoing: [b.name] });
    assert.deepEqual(await list(b), { ...empty, incoming: [a.name] });
    assert.equal((await act(b, 'decline', a)).status, 200);
    assert.deepEqual(await list(a), empty);
    assert.deepEqual(await list(b), empty);
    assert.equal((await act(a, 'add', b)).status, 200);
    assert.equal((await act(a, 'cancel', b)).status, 200);
    assert.deepEqual(await list(a), empty);
    assert.deepEqual(await list(b), empty);
  });

  await t.test('crossed requests create one invitation and never grant implicit consent', async () => {
    const [a, b] = await Promise.all([player(), player()]);
    const replies = await Promise.all([act(a, 'add', b), act(b, 'add', a)]);
    assert.deepEqual(replies.map(r => r.status), [200, 200]);
    assert.equal(replies.filter(r => r.data.incoming === true).length, 1);
    const [sender, recipient] = replies[0].data.incoming ? [b, a] : [a, b];
    assert.deepEqual(await list(sender), { ...empty, outgoing: [recipient.name] });
    assert.deepEqual(await list(recipient), { ...empty, incoming: [sender.name] });
    assert.equal((await act(recipient, 'accept', sender)).status, 200);
    assert.equal((await act(sender, 'add', recipient)).status, 409);
    assert.deepEqual(await list(a), { ...empty, friends: [offline(b)] });
    assert.deepEqual(await list(b), { ...empty, friends: [offline(a)] });

    const c = await player();
    assert.equal((await act(c, 'add', a)).status, 200);
    assert.equal((await act(a, 'accept', c)).status, 200);
    const room = await new Client(ws).joinOrCreate('world', { token: c.token });
    room.onMessage('*', () => {});
    try {
      await waitFor(async () => (await list(a)).friends[0].online === true, 'friend joins');
      assert.deepEqual((await list(a)).friends, [{ name: c.name, online: true }, offline(b)]);
    } finally {
      await room.leave();
    }
    await waitFor(async () => (await list(a)).friends.every((friend: { online: boolean }) => !friend.online), 'friend leaves');
  });

  await t.test('legacy names stay private and removed relationships never reappear on restart', async () => {
    const { ensureSchema } = await import('../dist-server/db.js');
    const [a, b, c] = await Promise.all([player(), player(), player()]);
    const save = (who: Player, names: string[]) => pool.query(
      "update characters set state=jsonb_set(state, '{friends}', $1::jsonb) where name=$2", [JSON.stringify(names), who.name]);
    await save(a, [b.name, c.name]);
    await save(b, [a.name]);
    await ensureSchema();
    assert.deepEqual(await list(a), { ...empty, saved: [b.name, c.name] });
    assert.deepEqual(await list(b), { ...empty, saved: [a.name] });
    assert.deepEqual(await list(c), empty);
    assert.equal((await act(a, 'forget', c)).status, 200);
    assert.deepEqual((await list(a)).saved, [b.name]);
    assert.equal((await act(a, 'add', b)).status, 200);
    assert.equal((await act(b, 'accept', a)).status, 200);
    assert.deepEqual(await list(a), { ...empty, friends: [offline(b)] });
    assert.deepEqual(await list(b), { ...empty, friends: [offline(a)] });
    assert.equal((await act(a, 'remove', b)).status, 200);
    await ensureSchema();
    assert.deepEqual(await list(a), empty);
    assert.deepEqual(await list(b), empty);
    assert.equal((await act(b, 'add', a)).status, 200);
  });

  await t.test('only one concurrent acceptance can take the last slot and the other stays pending', async () => {
    const [a, b, c, d] = await Promise.all([player(), player(), player(), player()]);
    const peers = await Promise.all(Array.from({ length: 49 }, () => player()));
    await pool.query(`insert into friendships(sender_id, receiver_id, accepted)
      select id, $1, true from characters where name = any($2)`, [(await a.me()).id, peers.map(p => p.name)]);
    assert.equal((await list(a)).friends.length, 49);
    for (const sender of [b, c]) assert.equal((await act(sender, 'add', a)).status, 200);
    assert.equal((await act(a, 'add', d)).status, 200);
    const replies = await Promise.all([act(a, 'accept', b), act(a, 'accept', c)]);
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
    const [winner, waiting] = replies[0].status === 200 ? [b, c] : [c, b];
    const result = await list(a);
    assert.equal(result.friends.length, 50);
    assert.deepEqual(result.incoming, [waiting.name]);
    assert.deepEqual(await list(waiting), { ...empty, outgoing: [a.name] });
    assert.deepEqual(await list(winner), { ...empty, friends: [offline(a)] });
    assert.equal((await act(d, 'accept', a)).status, 409);
    assert.deepEqual((await list(d)).incoming, [a.name]);
    const other = await player();
    assert.equal((await act(other, 'add', a)).status, 409);
    assert.equal((await act(a, 'add', other)).status, 409);
    assert.equal((await act(winner, 'remove', a)).status, 200);
    assert.equal((await act(a, 'accept', waiting)).status, 200);
    assert.equal((await list(a)).friends.length, 50);
  });
});
