import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);

test('online choices stack with school and gear, update the API and never refill HP or MP', async () => {
  const hero = await player({}, {
    sect: 'Vạn Linh Ngự Thú Cốc', sectContribution: 40,
    equipment: { weapon: { atk: 12 }, armor: { hp: 30 } },
  });
  const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
  room.onMessage('*', () => {});
  try {
    const world: any = matchMaker.getLocalRoomById(room.roomId);
    const p = await waitFor(() => world.state.players.get(room.sessionId), 'entered');
    world.clock.clear(); // isolate reload from periodic regeneration in this private room
    p.hp = 60;
    p.mp = 40;
    const stats = () => [p.bonus, p.maxHp, p.maxMp, p.hp, p.mp];
    assert.deepEqual(stats(), [13, 174, 84, 60, 40]);
    const choose = (group: string, name: string) => hero.post('/api/extras/cultivation/' + group, { name });
    assert.equal((await choose('yijing', 'constructor')).status, 400);
    assert.equal((await choose('origin', '__proto__')).status, 400);
    assert.equal((await choose('yijing', 'Nhân Quả')).data.skillDamageBonus, 4);
    assert.deepEqual(stats(), [17, 194, 94, 60, 40]);
    assert.equal((await choose('origin', 'Mộc')).data.skillDamageBonus, 0);
    assert.equal((await choose('origin', 'Thủy')).data.skillDamageBonus, 0);
    assert.equal((await choose('origin', 'Kim')).data.skillDamageBonus, 5);
    assert.equal((await choose('origin', 'Hỏa')).status, 400);
    assert.deepEqual(stats(), [22, 264, 124, 60, 40]);
    p.hp = p.maxHp;
    p.mp = p.maxMp;
    assert.equal((await choose('yijing', 'Sinh Tử')).data.skillDamageBonus, 8);
    assert.deepEqual(stats(), [26, 244, 114, 244, 114]);
    assert.equal((await choose('origin', 'Kim')).data.skillDamageBonus, 0);
    assert.deepEqual(stats(), [21, 234, 114, 234, 114]);
  } finally { await room.leave(); }
});

test('all four mounts give exactly 50% extra speed in the room', async () => {
  const hero = await player({ spirit_stones: 2150 });
  const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
  room.onMessage('*', () => {});
  try {
    const world: any = matchMaker.getLocalRoomById(room.roomId);
    const p = await waitFor(() => world.state.players.get(room.sessionId), 'entered');
    const base = p.speed;
    const { data: { mounts } } = await hero.get('/api/extras/mounts');
    assert.equal(Object.keys(mounts).length, 4);
    for (const name of Object.keys(mounts)) {
      const { data } = await hero.post('/api/extras/mounts/buy', { name });
      assert.equal(data.speedBonus, 50, name);
      assert.equal(p.mount, name);
      assert.equal(p.speed, base * 1.5, name);
    }
    assert.equal((await hero.me()).spirit_stones, 0);
  } finally { await room.leave(); }
});
