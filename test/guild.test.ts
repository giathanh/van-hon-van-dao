// A guild with members always has a leader, and its level counts for every member at once.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test, type TestContext } from 'node:test';
import { Client } from '@colyseus/sdk';
import { FASHION } from '../dist-server/fashion-rules.js';
import { boot, waitFor } from './helpers.ts';

const { pool, player, ws, close } = await boot();
after(close);
type Hero = Awaited<ReturnType<typeof player>>;
const found = async (name: string, members: Hero[]) => {
  const { data: { guild } } = await members[0].post('/api/social/guild/create', { name });
  for (const m of members.slice(1)) {
    assert.equal((await m.post('/api/social/guild/join', { id: guild.id })).status, 200);
    assert.equal((await members[0].post('/api/social/guild/approve', { id: guild.id, name: m.name })).status, 200);
  }
  return guild.id as string;
};
const leaderOf = async (id: string) => (await pool.query('select leader_character_id as leader from guilds where id=$1', [id])).rows[0]?.leader;
const leave = (hero: Hero) => hero.post('/api/social/guild/leave');

test('the leader hands over to the longest standing member, the last one out closes the guild', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const id = await found('Bang Nối Tiếp', [a, c, b]);
  assert.equal((await leave(a)).status, 200);
  assert.equal(await leaderOf(id), (await b.me()).id, 'b was made before c');
  assert.equal((await leave(c)).status, 200);
  assert.equal(await leaderOf(id), (await b.me()).id, 'a member leaving changes nothing');
  assert.equal((await leave(b)).status, 200);
  assert.equal(await leaderOf(id), undefined);
  assert.equal((await b.me()).state.guildId, null);
});

test('members leaving at the same moment neither fail nor leave the guild without a leader', async () => {
  for (let round = 0; round < 8; round++) {
    const team = await Promise.all([1, 2, 3, 4].map(() => player()));
    const id = await found(`Bang Cùng Đi ${round}`, team);
    const going = round % 2 ? team : team.slice(0, 3);
    const rs = await Promise.all(going.map(leave));
    assert.deepEqual(rs.map((r) => r.status), going.map(() => 200));
    assert.equal(await leaderOf(id), round % 2 ? undefined : (await team[3].me()).id);
  }
});

test('a new guild level counts at once for a member who is online', async () => {
  const [a, b] = [await player({ spirit_stones: 1000 }), await player({ realm: 'Thiên Tượng', layer: 7, x: 569, y: 817 })];
  const id = await found('Bang Lên Cấp', [a, b]);
  await pool.query('update guilds set fund=980 where id=$1', [id]);
  const room = await new Client(ws).joinOrCreate('world', { token: b.token });
  const gains: { stones: number }[] = [];
  room.onMessage('*', () => {}); room.onMessage('gain', (m) => gains.push(m));
  await waitFor(() => [...((room.state as any)?.monsters?.values() ?? [])].find((m) => m.id === 'mob-0')?.alive, 'join');
  const { data } = await a.post('/api/social/guild/contribute');
  assert.equal(data.guild.level, 6);
  assert.ok(!('old_level' in data.guild), 'the level before is for the server only');
  room.send('skill', 'normal'); // kills mob-0, worth 8
  await waitFor(() => gains.length, 'the kill');
  assert.equal(gains[0].stones, 10, 'level 6 adds 25%');
  await room.leave();
});

test('the schema gives leaderless guilds of the past a leader and closes the empty ones', async () => {
  const [a, b] = [await player(), await player()];
  const id = await found('Bang Mất Chủ', [a, b]);
  await pool.query('update guilds set leader_character_id=null where id=$1', [id]);
  const empty = (await pool.query("insert into guilds(name) values('Bang Bỏ Hoang') returning id")).rows[0].id;
  await pool.query(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  assert.equal(await leaderOf(id), (await a.me()).id);
  assert.equal(await leaderOf(empty), undefined);
});

test('only the current leader manages applications, membership and succession', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const id = await found('Bang Phân Quyền', [a, b]);
  const act = (who: Hero, action: string, target: Hero) => who.post('/api/social/guild/' + action, { id, name: target.name });
  await c.post('/api/social/guild/join', { id });
  assert.equal((await c.me()).state.guildId ?? null, null);
  assert.deepEqual((await b.get('/api/social/guilds')).data.applications, []);
  assert.deepEqual((await a.get('/api/social/guilds')).data.applications, [{ name: c.name, online: false }]);
  for (const action of ['approve', 'reject', 'kick', 'transfer']) {
    assert.equal((await act(b, action, c)).status, 403);
  }
  assert.equal((await act(a, 'transfer', c)).status, 400);
  assert.equal((await act(a, 'kick', a)).status, 400);
  assert.equal((await act(a, 'transfer', b)).status, 200);
  assert.equal((await act(a, 'approve', c)).status, 403);
  const results = await Promise.all([act(b, 'approve', c), act(b, 'approve', c)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal((await act(b, 'kick', c)).status, 200);
  assert.equal((await c.me()).state.guildId, null);
  assert.equal((await act(b, 'approve', c)).status, 409);
});

test('two approvals competing for the last guild seat admit one applicant', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const id = await found('Bang Năm Mươi', [a]);
  await pool.query(`insert into characters(user_id,name,gender,weapon,state)
    select user_id,'Seat '||n,gender,weapon,state from characters cross join generate_series(1,48) n where name=$1`, [a.name]);
  for (const hero of [b, c]) assert.equal((await hero.post('/api/social/guild/join', { id })).status, 200);
  const results = await Promise.all([b, c].map(hero => a.post('/api/social/guild/approve', { id, name: hero.name })));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
  assert.equal((await a.get('/api/social/guilds')).data.members.length, 50);
});

test('kicking an online member revokes the guild bonus on the next kill', async () => {
  const a = await player(), b = await player({ realm: 'Thiên Tượng', layer: 7, x: 569, y: 817 });
  const id = await found('Bang Thu Hồi', [a, b]);
  await pool.query('update guilds set level=6 where id=$1', [id]);
  const room = await new Client(ws).create('world', { token: b.token });
  const gains: { stones: number }[] = [];
  room.onMessage('*', () => {});
  room.onMessage('gain', m => gains.push(m));
  await waitFor(() => (room.state as any)?.players?.get(room.sessionId)?.guildId === id, 'guild loaded');
  const { members } = (await a.get('/api/social/guilds')).data;
  assert.equal(members.find((m: MemberStatus) => m.name === b.name).online, true);
  assert.equal((await a.post('/api/social/guild/kick', { id, name: b.name })).status, 200);
  room.send('skill', 'normal');
  await waitFor(() => gains.length, 'kill after kick');
  assert.equal(gains[0].stones, 8);
  await room.leave();
});

type MemberStatus = { name: string; online: boolean };
test('party invitations are personal, single use and controlled by the leader', async () => {
  const [a, b, c] = [await player(), await player(), await player()];
  const { party: { id } } = (await a.post('/api/social/party/create')).data;
  const invite = (who: Hero, target: Hero) => who.post('/api/social/party/invite', { name: target.name });
  const join = (who: Hero) => who.post('/api/social/party/join', { id });
  assert.equal((await invite(a, b)).status, 200);
  assert.equal((await join(c)).status, 403);
  assert.equal((await join(b)).status, 200);
  assert.equal((await invite(b, c)).status, 403);
  assert.equal((await b.post('/api/social/party/kick', { name: a.name })).status, 403);
  assert.equal((await a.post('/api/social/party/kick', { name: b.name })).status, 200);
  assert.equal((await join(b)).status, 403);
  await invite(a, c);
  await c.post('/api/moderation/block', { name: a.name });
  assert.deepEqual((await c.get('/api/social/parties')).data.invites, []);
  assert.equal((await invite(a, c)).status, 403);
  assert.equal((await join(c)).status, 403);
  assert.equal((await invite(a, b)).status, 200);
  assert.equal((await join(b)).status, 200);
  const room = await new Client(ws).create('world', { token: a.token });
  room.onMessage('*', () => {});
  await waitFor(() => (room.state as any)?.players?.get(room.sessionId)?.partyId === id, 'party loaded');
  await room.leave();
  await waitFor(async () => (await b.get('/api/social/parties')).data.leader, 'successor');
  assert.equal((await b.get('/api/social/parties')).data.members.length, 1);
});

test('a shared ritual requires personal contribution and pays once per week even under simultaneous claims', async () => {
  const a = await player({ spirit_stones: 2000 }), b = await player(), c = await player();
  const id = await found('Tụ Linh', [a, b, c]);
  const claim = (h: Hero) => h.post('/api/social/guild/ritual');
  for (const h of [a, b, a, b]) assert.equal((await h.post('/api/social/guild/contribute')).status, 200);
  assert.ok((await claim(a)).status >= 400);
  assert.equal((await a.post('/api/social/guild/contribute')).status, 200);
  assert.ok((await claim(c)).status >= 400);
  const results = await Promise.all([claim(a), claim(a)]);
  assert.equal(results.filter(r => r.status === 200).length, 1);
  assert.equal((await claim(b)).data.received, 'Hồi Xuân Đan');
  await pool.query("update guilds set ritual_week='old' where id=$1", [id]);
  const next = await c.post('/api/social/guild/contribute');
  assert.equal(next.data.guild.ritual_count, 1);
  assert.ok((await claim(c)).status >= 400);
});

function enableHonorOutfits(t: TestContext) {
  // Simulate adding map art, preserving coverage for the eventual reopening.
  for (const id of ['dau-hoa', 'quang-hoa']) {
    const original = FASHION[id];
    t.after(() => { FASHION[id] = original; });
    FASHION[id] = { ...original, visibleOnMap: true };
  }
}

test('honor purchases preserve lifetime rank and reject duplicate charges', async t => {
  const h = await player({}, { honor: 100 });
  const buy = (id: string) => h.post('/api/extras/fashion/honor', { id });
  assert.ok((await buy('constructor')).status >= 400);
  const denied = await buy('dau-hoa');
  assert.equal(denied.status, 400);
  assert.match(denied.data.error, /Tạm ngừng bán/);
  assert.equal((await h.me()).state.honorSpent ?? 0, 0);
  enableHonorOutfits(t);
  const results = await Promise.all([buy('dau-hoa'), buy('dau-hoa')]);
  assert.equal(results.filter(r => r.status === 200).length, 1);
  assert.equal((await buy('quang-hoa')).data.left, 10);
  const { state } = await h.me();
  assert.deepEqual([state.honor, state.honorSpent], [100, 90]);
});

test('leaving for another guild cannot pay a second ritual in the same Vietnam week', async () => {
  const { periodStamps } = await import('../dist-server/character.js');
  const monday = Date.parse('2027-01-04T00:00+07:00');
  assert.notEqual(periodStamps(monday - 1).weekly, periodStamps(monday).weekly);
  const a = await player({ spirit_stones: 2000 });
  for (const name of ['Linh Sơn', 'Thanh Sơn']) {
    await found(name, [a]);
    for (let i = 1; i <= 5; i++) {
      const { data: { guild } } = await a.post('/api/social/guild/contribute');
      assert.deepEqual([Number(guild.fund), guild.level, guild.ritual_count], [20 * i, 1, i]);
    }
    const claim = await a.post('/api/social/guild/ritual');
    assert.equal(claim.status, name === 'Linh Sơn' ? 200 : 400, JSON.stringify(claim.data));
    assert.equal((await leave(a)).status, 200);
  }
});

test('an online buyer cannot spend honor on previously bought items or overdraw the balance', async t => {
  enableHonorOutfits(t);
  const h = await player({ spirit_stones: 2000 }, { honor: 100, honorSpent: 41, story: { chapter: 6 } });
  const room = await new Client(ws).joinOrCreate('world', { token: h.token });
  room.onMessage('*', () => {});
  try {
    const me = () => room.state?.players?.get(room.sessionId);
    await waitFor(() => me()?.honor === 100, 'initial honor');
    assert.equal((await h.post('/api/extras/fashion/buy', { id: 'dau-hoa' })).status, 200);
    for (const id of ['dau-hoa', 'quang-hoa']) assert.equal((await h.post('/api/extras/fashion/honor', { id })).status, 400);
    assert.equal(me().honor, 100);
  } finally { await room.leave(); }
  const { state } = await h.me();
  assert.deepEqual([state.honor, state.honorSpent, state.story.chapter], [100, 41, 6]);
});
