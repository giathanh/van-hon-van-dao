import { chapterReward } from '../dist-server/daily-quests.js';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, waitFor } from './helpers.ts';
import { CHAPTERS } from '../dist-server/story.js';

const { player, pool, close, ws } = await boot();
after(close);
const story = '/api/progression/story';
type Hero = Awaited<ReturnType<typeof player>>;

async function enter(hero: Hero, roomId?: string) {
  const client = new Client(ws), options = { token: hero.token };
  const room = roomId ? await client.joinById(roomId, options) : await client.create('world', options);
  room.onMessage('*', () => {});
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  return room;
}

test('a six-chapter save keeps its forms and receives each remaining reward once across logins', async () => {
  const admin = await player();
  await pool.query('update users set is_admin=true where id=$1', [(await admin.me()).user_id]);
  const chapters = async () => (await admin.get('/api/moderation/admin/retention')).data.funnel
    .filter((row: { name: string }) => row.name.startsWith('Xong chương'));
  const before = await chapters();
  assert.deepEqual(before.map((row: { name: string }) => row.name), CHAPTERS.map((c, i) => `Xong chương ${i + 1}: ${c.name}`));
  const daoAnh = ['Lâm Nghịch', 'Uyển Nhi', 'Nam Cung Liệt', 'Thanh Lôi', 'Thiên Cơ Tử', 'Điệp Vũ'];
  const h = await player({ spirit_stones: 1234, cultivation: 17 }, { story: { chapter: 7 }, daoAnh, activeDaoAnh: 'Thanh Lôi' });
  const claim = () => h.post(story + '/claim');
  for (let chapter = 7; chapter <= 11; chapter++) {
    const room = await enter(h);
    const { data } = await h.get(story);
    assert.equal(data.chapter, chapter);
    assert.deepEqual(data.daoAnh, daoAnh);
    assert.equal(data.activeDaoAnh, 'Thanh Lôi');
    assert.equal((await claim()).status, 400);
    await room.leave();
    const saved = await h.me(), reward = (chapter - 7) * 400;
    assert.deepEqual([saved.spirit_stones, saved.cultivation], [1234 + reward, 17 + CHAPTERS.slice(6, chapter - 1).reduce((sum, ch) => sum + chapterReward(ch).cultivationGain, 0)]);
    const report = await chapters();
    for (const [i, row] of before.entries()) assert.equal(report[i].total, row.total + Number(i + 1 < chapter), row.name);
    if (chapter === 11) break;
    const ch = CHAPTERS[chapter - 1];
    await pool.query(`update characters set state=jsonb_set(jsonb_set(state,'{story,kills}',$2),'{npcTalked}',$3) where name=$1`,
      [h.name, JSON.stringify(ch.kills), JSON.stringify([ch.giver])]);
    const claims = await Promise.all([claim(), claim()]);
    assert.deepEqual(claims.map(r => r.status).sort(), [200, 400]);
    assert.equal(claims.find(r => r.status === 200)!.data.completed, ch.name);
    assert.deepEqual((await h.me()).state.story, { chapter: chapter + 1, kills: 0 });
  }
});

test('only contributors advance the village hunt, even across midnight and session takeover', async () => {
  const make = () => player({}, { story: { chapter: 2 }, npcTalked: ['npc-tudo'], sect: 'Thiên Phong Kiếm Các' });
  const a = await make(), b = await make(), idle = await make();
  const { data } = await a.post('/api/social/party/create');
  for (const h of [b, idle]) {
    assert.equal((await a.post('/api/social/party/invite', { name: h.name })).status, 200);
    assert.equal((await h.post('/api/social/party/join', { id: data.party.id })).status, 200);
  }
  const one = await enter(a), two = await enter(b, one.roomId), three = await enter(idle, one.roomId);
  const world: any = matchMaker.getLocalRoomById(one.roomId);
  const kill = (sid: string) => world.payKill(world.state.monsters.get('mob-0'), sid, new Map([[sid, 54], [two.sessionId, 1]]));
  kill(one.sessionId);
  for (const sid of [one.sessionId, two.sessionId]) world.state.players.get(sid).pendingDaily.at(-1).stamp = '2000-01-01';
  const replacement = await enter(a, one.roomId);
  for (const h of [a, b]) assert.match((await h.get(story)).data.lack, /1\/2/);
  kill(replacement.sessionId);
  for (const h of [a, b]) {
    assert.equal((await h.post(story + '/claim')).status, 200);
    assert.deepEqual((await h.me()).state.story, { chapter: 3, kills: 0 });
  }
  assert.match((await idle.get(story)).data.lack, /0\/2/);
  await Promise.all([replacement.leave(), two.leave(), three.leave()]);
});
