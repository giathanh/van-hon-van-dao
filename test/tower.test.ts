// Trial tower (issue #242): the rules, the climb in the room, and what a record unlocks.
import assert from 'node:assert';
import { after, test } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';
import { FASHION, notForSale } from '../dist-server/fashion-rules.js';
import { derivedStats } from '../dist-server/stats.js';
import { TOWER_TOP, floorFor, guardian, towerTitle } from '../dist-server/tower-rules.js';

const { pool, player, ws, close } = await boot();
after(close);

test('every floor is harder, titles come at milestones, only the next floor or the record can be asked for', () => {
  for (let floor = 2; floor <= TOWER_TOP; floor++) {
    assert.ok(guardian(floor).hp > guardian(floor - 1).hp, `hp ${floor}`);
    assert.ok(guardian(floor).hit > guardian(floor - 1).hit, `hit ${floor}`);
  }
  // Floor 1 is won standing still: the weakest Chí Tôn (1808 health) takes about 40 blows and needs no healing.
  assert.ok(guardian(1).hit * 40 < derivedStats('Chí Tôn', 9, {}).maxHp);
  assert.equal(towerTitle(4), '');
  assert.equal(towerTitle(5), 'Đăng Tháp Giả');
  assert.equal(towerTitle(TOWER_TOP), 'Tháp Đỉnh Tôn Giả');
  assert.equal(floorFor('next', 3), 4);
  assert.equal(floorFor('best', 3), 3);
  assert.equal(floorFor('best', 0), 0);
  assert.equal(floorFor('next', TOWER_TOP), 0);
  assert.equal(floorFor('99', 3), 0);
});

test('tower: climb, rewards, ranking and season prize', async (t) => {
  const hero = await player({ realm: 'Chí Tôn', layer: 9, x: 300, y: 900 });
  const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
  const results: any[] = [], toasts: string[] = [], gains: any[] = [];
  room.onMessage('result', (m) => results.push(m));
  room.onMessage('toast', (m) => toasts.push(m));
  room.onMessage('gain', (m) => gains.push(m));
  for (const type of ['vfx', 'chat', 'syncState', 'chatContacts']) room.onMessage(type, () => {});
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  const world = matchMaker.getLocalRoomById(room.roomId) as any, me = world.state.players.get(room.sessionId);
  const guardianMob = () => [...world.state.monsters.values()].find((m: any) => m.map === me.map) as any;
  const climb = async (ask = 'next') => {
    const from = results.length;
    room.send('tower', ask);
    return waitFor(() => results.slice(from).find((r) => r.action === 'tower'), 'tower answer');
  };
  /** Leaves the guardian on its last health and strikes it once. */
  const finish = async () => {
    const mob = guardianMob(), from = toasts.length;
    mob.hp = 1; me.x = mob.x; me.y = mob.y + 60;
    await sleep(500);
    room.send('skill', 'normal');
    return waitFor(() => toasts.slice(from).find((text) => text.startsWith('Qua tầng')), 'floor cleared');
  };

  await t.test('a floor pays nothing, and the secret realm chest stays shut in it', async () => {
    me.hp = 500;
    const stones = me.spiritStones, cultivation = me.cultivation;
    assert.equal((await climb()).ok, true);
    assert.match(me.map, /^bicanh:thap-/);
    assert.equal(me.hp, me.maxHp);
    assert.equal(guardianMob().hp, guardian(1).hp);
    assert.match(await finish(), /tầng 1, kỷ lục mới/);
    assert.equal(gains.length, 0);
    const from = results.length;
    room.send('dungeon', 'chest');
    assert.equal((await waitFor(() => results.slice(from).find((r) => r.action === 'dungeon'), 'chest')).ok, false);
    assert.equal(me.spiritStones, stones);
    assert.equal(me.cultivation, cultivation);
    assert.equal((await climb('leave')).ok, true);
    assert.equal(me.map, 'village');
    assert.equal(me.hp, 500); // no free healing
  });

  await t.test('defeat sends the player back unhurt and records nothing', async () => {
    assert.equal((await climb()).ok, true);
    me.hp = 1;
    const mob = guardianMob(); me.x = mob.x; me.y = mob.y + 30;
    await waitFor(() => me.map === 'village', 'thrown out');
    assert.equal(me.hp, 500);
    assert.equal(Number((await pool.query('select max(floor) f from tower_records')).rows[0].f), 1);
  });

  await t.test('floor 5 unlocks its footprint and title, which the shop does not sell', async () => {
    for (let floor = 2; floor <= 5; floor++) { await climb(); await finish(); }
    const c = await hero.me();
    assert.ok(c.state.fashion.owned.includes('dau-thap'));
    assert.ok(!c.state.fashion.owned.includes('quang-thap'));
    await climb('leave');
    const buy = await hero.post('/api/extras/fashion/buy', { id: 'quang-thap' });
    assert.equal(buy.status, 400);
    assert.equal(buy.data.error, notForSale(FASHION['quang-thap']));
    const { data } = await hero.get('/api/tower');
    assert.equal(data.best, 5);
    assert.equal(data.seasonBest, 5);
    assert.deepEqual(data.boards.all, [{ name: hero.name, floor: 5, title: 'Đăng Tháp Giả' }]);
    assert.deepEqual(data.boards.season, data.boards.all);
  });

  await room.leave();
});

test('boards rank the higher floor, then the earlier; only a finished season pays its first three places', async () => {
  const climbers: Awaited<ReturnType<typeof player>>[] = [];
  for (let i = 0; i < 4; i++) climbers.push(await player({ realm: 'Chí Tôn', layer: 9 }));
  const record = (name: string, season: string, floor: number, at: string) => pool.query(
    'insert into tower_records(character_id,season,floor,reached_at) select id,$2,$3,$4 from characters where name=$1', [name, season, floor, at]);
  const floors = [30, 40, 30, 20];
  for (const [i, c] of climbers.entries()) await record(c.name, '2000-01', floors[i], `2000-01-0${i + 1}`);
  const { data } = await climbers[0].get('/api/tower');
  assert.deepEqual(data.boards.all.slice(0, 4).map((r: any) => r.name), [1, 0, 2, 3].map((i) => climbers[i].name));
  assert.deepEqual(data.won, ['tháng 01/2000']);
  assert.equal(data.seasonBest, 0);

  assert.equal((await climbers[3].post('/api/tower/claim')).status, 400); // fourth place
  assert.equal((await climbers[0].post('/api/tower/claim')).status, 200);
  assert.ok((await climbers[0].me()).state.fashion.owned.includes('quang-thapchu'));
  assert.equal((await climbers[0].post('/api/tower/claim')).status, 400);
});

test('below Chí Tôn layer 9 the tower is shut', async () => {
  const young = await player({ realm: 'Chí Tôn' });
  const room = await new Client(ws).joinOrCreate('world', { token: young.token });
  const results: any[] = [];
  room.onMessage('result', (m) => results.push(m));
  for (const type of ['toast', 'vfx', 'chat', 'syncState', 'chatContacts']) room.onMessage(type, () => {});
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  room.send('tower', 'next');
  const answer = await waitFor(() => results.find((r) => r.action === 'tower'), 'refusal');
  assert.equal(answer.ok, false);
  assert.match(answer.text, /Chí Tôn/);
  await room.leave();
});
