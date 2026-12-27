// A guild with members always has a leader, and its level counts for every member at once.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

const { pool, player, ws, close } = await boot();
after(close);
type Hero = Awaited<ReturnType<typeof player>>;
const found = async (name: string, members: Hero[]) => {
  const { data: { guild } } = await members[0].post('/api/social/guild/create', { name });
  for (const m of members.slice(1)) assert.equal((await m.post('/api/social/guild/join', { id: guild.id })).status, 200);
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
  const [a, b] = [await player({ spirit_stones: 1000 }), await player({ realm: 'Không Kiếp', x: 569, y: 817 })];
  const id = await found('Bang Lên Cấp', [a, b]);
  await pool.query('update guilds set fund=980 where id=$1', [id]);
  const room = await new Client(ws).joinOrCreate('world', { token: b.token });
  const gains: { stones: number }[] = [];
  room.onMessage('*', () => {}); room.onMessage('gain', (m) => gains.push(m));
  await waitFor(() => [...((room.state as any)?.monsters ?? [])].find((m) => m.id === 'mob-0')?.alive, 'join');
  const { data } = await a.post('/api/social/guild/contribute');
  assert.equal(data.guild.level, 6);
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
