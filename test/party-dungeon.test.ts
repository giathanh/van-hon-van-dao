// The secret realm with a party: consent, own cooldowns, and a realm that outlives whoever leaves it (issue #215).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);
const { DUNGEON } = await import('../dist-server/world.js'), { dungeonChest, dungeonHp } = await import('../dist-server/rules.js');
const LEVEL = 16, CHEST = dungeonChest(LEVEL); // everybody here is Thiên Tượng
const health = (crowd: number) => DUNGEON.monsters.map(m => dungeonHp(LEVEL, m.boss) * crowd);
type Hero = Awaited<ReturnType<typeof player>>;

/** `size` heroes of one party in a room of their own; `world` is its server side. */
async function party(size: number) {
  const heroes: Hero[] = [];
  for (let i = 0; i < size; i++) heroes.push(await player({ map: 'sea', x: 500 + i * 10, y: 500, realm: 'Thiên Tượng', layer: 7, spirit_stones: 0, cultivation: 0 }));
  if (size > 1) {
    const { data } = await heroes[0].post('/api/social/party/create');
    for (const h of heroes.slice(1)) {
      assert.equal((await heroes[0].post('/api/social/party/invite', { name: h.name })).status, 200);
      assert.equal((await h.post('/api/social/party/join', { id: data.party.id })).status, 200);
    }
  }
  const members: any[] = [];
  let roomId = '';
  const join = async (h: Hero) => {
    const room: any = roomId ? await new Client(ws).joinById(roomId, { token: h.token }) : await new Client(ws).create('world', { token: h.token });
    roomId = room.roomId;
    const world = matchMaker.getLocalRoomById(roomId) as any, said: string[] = [], calls: any[] = [];
    room.onMessage('*', () => {});
    room.onMessage('toast', (m: string) => said.push(m)); room.onMessage('result', (m: any) => said.push(m.text));
    room.onMessage('dungeonCall', (m: any) => calls.push(m));
    const self = () => world.state.players.get(room.sessionId);
    await waitFor(self, 'join');
    return { room, self, said, calls, hero: h, do: (action: string) => room.send('dungeon', action),
      heard: (text: string) => waitFor(() => said.some(m => m.includes(text)), text), inside: () => self()?.map.startsWith('bicanh:') };
  };
  for (const h of heroes) members.push(await join(h));
  const world = matchMaker.getLocalRoomById(roomId) as any;
  const mobs = (map?: string) => [...world.state.monsters.values()].filter((m: any) => map ? m.map === map : m.map.startsWith('bicanh:')) as any[];
  const enter = async () => {
    members[0].do('party');
    for (const m of members.slice(1)) { await waitFor(() => m.calls.length, 'call'); m.do('accept'); }
    await waitFor(() => members.every(m => m.inside()), 'all inside');
    return members[0].self().map as string;
  };
  return { members, world, mobs, enter, join, leave: () => Promise.all(members.map(m => m.room.leave().catch(() => {}))) };
}

test('only members who agree are taken along, and everybody pays their own cooldown', async () => {
  const { members: [a, b, c], mobs, leave } = await party(3);
  a.do('party');
  await waitFor(() => b.calls[0] && c.calls[0], 'both are asked');
  assert.equal(b.calls[0].from, a.hero.name);
  b.do('accept'); await b.heard('Đã nhận lời');
  assert.deepEqual([a.inside(), b.inside(), c.inside()], [false, false, false], 'nobody moves while one answer is due');
  c.do('refuse');
  await waitFor(() => a.inside() && b.inside(), 'the two who agreed');
  assert.equal(c.self().map, 'sea');
  assert.equal(a.self().map, b.self().map);
  assert.deepEqual(mobs().map(m => m.maxHp), health(2), 'health for the two inside, not the three asked');
  for (const m of [a, b]) { m.do('leave'); await m.heard('Đã rời'); m.do('enter'); await m.heard('đang hồi phục'); }
  assert.equal(mobs().length, 0);
  c.do('accept'); await c.heard('đã hết hạn');
  c.do('enter'); await waitFor(c.inside, 'the one who refused paid nothing');
  assert.deepEqual(mobs().map(m => m.maxHp), health(1), 'alone it is as before');
  await leave();
});

test('members who are cooling down are not asked, and without anybody to ask nothing starts', async () => {
  const { members: [a, b], leave } = await party(2);
  b.do('enter'); await waitFor(b.inside, 'b alone');
  b.do('leave'); await b.heard('Đã rời');
  a.do('party'); await a.heard('Không có đồng đội nào');
  assert.equal(b.calls.length, 0);
  a.do('enter'); await waitFor(a.inside, 'a kept the turn');
  await leave();
  const { members: [alone], leave: end } = await party(1);
  alone.do('party'); await alone.heard('chưa có tổ đội');
  await end();
});

test('a member somebody blocked gets no call', async () => {
  const { members: [a, b], leave } = await party(2);
  a.self().blocked.add((await b.hero.me()).id);
  a.do('party'); await a.heard('Không có đồng đội nào');
  assert.equal(b.calls.length, 0);
  await leave();
});

test('no answer in time counts as no, and those who agreed still go', async () => {
  const { members: [a, b, c], leave } = await party(3);
  a.do('party'); await waitFor(() => b.calls.length, 'call');
  b.do('accept');
  await waitFor(() => a.inside() && b.inside(), 'time is up', 25_000);
  assert.equal(c.self().map, 'sea');
  await waitFor(() => c.calls.at(-1) === null, 'the question is taken back'); // a message of its own, it may arrive after the others are inside
  await leave();
});

test('somebody who left the party after agreeing is not taken along', async () => {
  const { members: [a, b, c], leave } = await party(3);
  a.do('party'); await waitFor(() => b.calls.length && c.calls.length, 'call');
  b.do('accept'); await b.heard('Đã nhận lời');
  assert.equal((await b.hero.post('/api/social/party/leave')).status, 200);
  await waitFor(() => !b.self().partyId, 'out of the party');
  c.do('accept'); await waitFor(() => a.inside() && c.inside(), 'the others');
  assert.equal(b.self().map, 'sea');
  await leave();
});

test('death, leaving the party and losing the connection keep the realm for the others', async () => {
  const { members, world, mobs, enter, join, leave } = await party(5);
  const [a, b, c, d, e] = members;
  const map = await enter();
  assert.deepEqual(mobs(map).map(m => m.maxHp), health(5));
  const still = (who: string) => assert.equal(mobs(map).length, 3, `the realm stays after ${who}`);
  const defeats: string[] = [], overheard: string[] = [];
  a.room.onMessage('defeat', (text: string) => defeats.push(text));
  b.room.onMessage('defeat', (text: string) => overheard.push(text));
  const guardian = mobs(map).find(m => m.boss);
  world.monsterHit(guardian, a.room.sessionId, a.self(), undefined, undefined, 1e9);
  await waitFor(() => a.self().map === 'village', 'the one who opened it died', 15_000); still('a death');
  await waitFor(() => defeats[0], 'private revival notice');
  assert.ok(defeats[0].includes(guardian.name));
  assert.match(defeats[0], /Sương Khẩu.*1 khí huyết/);
  assert.deepEqual(overheard, []);
  assert.ok(!b.said.some((text: string) => text.includes('trọng thương')));
  assert.equal((await b.hero.post('/api/social/party/leave')).status, 200);
  await waitFor(() => !b.self().partyId, 'b left the party');
  assert.equal(b.self().map, map); still('leaving the party');
  await c.room.leave(); await waitFor(() => !world.state.players.has(c.room.sessionId), 'c is gone'); still('a lost player');
  members[3] = await join(d.hero);
  assert.equal(members[3].self().map, map, 'a second login is still inside');
  // The first one opens another realm once the wait is over: the old one is not touched.
  world.dungeonReadyAt.clear();
  a.do('enter'); await waitFor(a.inside, 'a second realm');
  assert.notEqual(a.self().map, map); still('another one opened');
  for (const m of [b, members[3], e]) { m.do('leave'); await m.heard('Đã rời'); }
  assert.equal(mobs(map).length, 0, 'the last one out clears it');
  assert.equal(mobs(a.self().map).length, 3);
  await leave();
});

test('everybody opens the chest once for the full reward, kills pay for as many as came in', async () => {
  const { members, world, mobs, enter, leave } = await party(2);
  const [a, b] = members, map = await enter();
  for (const m of members) {
    m.do('chest'); await m.heard('Còn 3 quái');
    const own = () => m.room.state.players.get(m.room.sessionId);
    await waitFor(() => own()?.dungeonChestState === 'guarded', 'guardian status visible to owner');
    assert.equal(own().dungeonMinions, 2);
    assert.ok(own().dungeonSeconds > 0 && own().dungeonSeconds <= 600);
  }
  const total = DUNGEON.monsters.length * Math.round(LEVEL * 8 * 1.1); // rounded for each monster
  for (const mob of mobs(map)) { // both deal half of every monster
    world.monsterDamage.set(mob.id, new Map(members.map(m => [m.room.sessionId, mob.maxHp / 2])));
    world.killMonster(mob, a.room.sessionId, Date.now());
  }
  assert.deepEqual(members.map(m => m.self().dungeonChestState), ['ready', 'ready']);
  assert.deepEqual(members.map(m => m.self().spiritStones), [total, total], 'what one alone gets, and 10% for the party');
  for (const m of members) {
    const before = m.self().spiritStones;
    m.do('chest'); await m.heard('Mở rương bí cảnh'); assert.equal(m.self().spiritStones, before + CHEST.stones);
    assert.equal(m.self().dungeonChestState, 'claimed');
    if (m === a) assert.equal(b.self().dungeonChestState, 'ready');
    m.do('chest'); await m.heard('Rương đã mở'); assert.equal(m.self().spiritStones, before + CHEST.stones);
  }
  await sleep(100); b.do('leave'); await b.heard('Đã rời');
  assert.equal(b.self().dungeonChestState, '');
  b.do('chest'); await sleep(200);
  await leave();
  for (const m of members) assert.equal((await m.hero.me()).state.inventory['Ngưng Khí Đan'], CHEST.pills, 'saved once');
});
