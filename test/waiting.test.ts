// The numbers on the menu bar, and the chapters still to come on the Chính tuyến tab.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { boot } from './helpers.ts';

const game = await boot();
after(() => game.close());

test('the menu bar counts invitations, letters with Linh Thạch and finished quests', async () => {
  const a = await game.player({ spirit_stones: 500 }), b = await game.player();
  const waiting = async (who = b) => (await who.get('/api/extras/waiting')).data;
  assert.deepEqual(await waiting(), { friends: 0, mail: 0, quests: 0 });

  assert.equal((await a.post('/api/extras/friends/add', { name: b.name })).status, 200);
  assert.equal((await a.post('/api/extras/mail/send', { to: b.name, body: 'no stones, nothing to take' })).status, 201);
  assert.equal((await a.post('/api/extras/mail/send', { to: b.name, body: 'a gift', stones: 20 })).status, 201);
  assert.deepEqual(await waiting(), { friends: 1, mail: 1, quests: 0 });
  assert.deepEqual(await waiting(a), { friends: 0, mail: 0, quests: 0 }, 'what one sent does not wait for oneself');

  const { data: q } = await b.get('/api/extras/quests');
  const state = (await b.me()).state;
  state.quests.daily.tasks[0].done = state.quests.daily.tasks[0].goal;
  await game.pool.query('update characters set state=$2 where name=$1', [b.name, JSON.stringify(state)]);
  assert.equal((await waiting()).quests, 1);
  assert.equal((await b.post('/api/extras/quests/claim', { kind: 'daily', id: q.daily[0].id, stamp: q.stamp })).status, 200);
  assert.equal((await b.post('/api/extras/friends/accept', { name: a.name })).status, 200);
  const letter = (await b.get('/api/extras/mail')).data.mails.find((m: any) => m.spirit_stones);
  assert.equal((await b.post('/api/extras/mail/claim', { id: letter.id })).status, 200);
  assert.deepEqual(await waiting(), { friends: 0, mail: 0, quests: 0 });
});

test('the story tells the chapters after the one being played', async () => {
  const hero = await game.player(), { data } = await hero.get('/api/progression/story');
  assert.equal(data.upcoming.length, data.total - data.chapter);
  assert.equal(data.upcoming[0].name, 'Tiền Triệu');
  assert.notEqual(data.upcoming[0].name, data.current);
  assert.ok(data.upcoming[0].unlock && data.upcoming[0].reward > 0 && data.upcoming[0].realm);
});
