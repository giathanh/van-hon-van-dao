// The secret realm follows the realm of its visitors, in a party that of the lowest one (issue #433).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';
import { DROP_SOURCES, dungeonNote, rollDrop } from '../dist-server/drops.js';
import { dungeonChest, dungeonHp, dungeonLevel } from '../dist-server/rules.js';
import { DROP_GEAR, GEAR, GRADES, gearRefusal } from '../dist-server/shop-rules.js';
import { LEGACY_REALMS } from '../dist-server/realms.js';
import { DUNGEON, BASE_MONSTERS } from '../dist-server/world.js';

const { player, ws, close } = await boot();
after(close);
const GUARD = DUNGEON.monsters.find(m => m.boss)!.name;
const gradeAt = (level: number) => { const name = rollDrop({ name: GUARD, level }, 1, () => 0); return name && DROP_GEAR[name].grade; };

/** The best set the realm may wear, not enhanced; undefined leaves what a new character starts with. */
function fitting(realm: string, layer: number) {
  const all = [...Object.values(GEAR), ...Object.values(DROP_GEAR)].filter(x => !gearRefusal(x, realm, undefined, layer));
  const best = GRADES[Math.max(...all.map(x => GRADES.indexOf(x.grade)))];
  return { equipment: Object.fromEntries(all.filter(x => x.grade === best).map(x => [x.slot, { ...x, plus: 0 }])) };
}
async function enter(hero: Awaited<ReturnType<typeof player>>, roomId?: string) {
  const room: any = roomId ? await new Client(ws).joinById(roomId, { token: hero.token }) : await new Client(ws).create('world', { token: hero.token });
  const said: string[] = [], calls: any[] = [];
  room.onMessage('*', () => {}); room.onMessage('result', (m: any) => said.push(m.text));
  room.onMessage('dungeonCall', (m: any) => calls.push(m));
  const world = matchMaker.getLocalRoomById(room.roomId) as any, self = () => world.state.players.get(room.sessionId);
  await waitFor(self, 'join');
  const mobs = () => [...world.state.monsters.values()].filter((m: any) => m.map === self().map) as any[];
  return { room, world, said, calls, self, mobs, inside: () => self().map.startsWith('bicanh:') };
}

test('base health stays close to the monsters of the maps, the drop never beats a map of the same level', () => {
  assert.equal(dungeonLevel(['Chí Tôn', { realm: 'Ngưng Hồn', layer: 5 }, 'Luyện Phách']), 3);
  assert.equal(dungeonLevel(['no such realm']), 1);
  for (let level = 1; level <= LEGACY_REALMS.length; level++) {
    const same = BASE_MONSTERS.filter(m => m.level === level), hp = dungeonHp(level, false);
    for (const m of same.filter(m => !m.boss)) assert.ok(Math.abs(hp / m.maxHp - 1) < .25, `${m.name} ${m.maxHp}, here ${hp}`);
    const grade = gradeAt(level);
    for (const m of same) {
      const there = DROP_SOURCES.find(s => s.monster === m.name)?.grade;
      assert.ok(!grade || (there && GRADES.indexOf(grade) <= GRADES.indexOf(there)), `level ${level}: ${grade}, but ${there} from ${m.name}`);
    }
    assert.ok(dungeonNote(level).includes(grade ?? 'chưa rơi trang bị'), 'the players are told what the roll does');
  }
  assert.deepEqual([1, 5, 6, 12, 15, 17, 20].map(gradeAt), [undefined, undefined, 'Thiên phẩm', 'Bảo Khí', 'Linh Bảo', 'Thánh Khí', 'Thần Khí']);
});

for (const [realm, layer, gear] of [['Khai Hồn', 1, false], ['Ngưng Hồn', 5, true], ['Thông Mạch', 1, true], ['Quy Nguyên', 4, true], ['Chí Tôn', 9, true]] as const) {
  test(`${realm} alone${gear ? ' in fitting gear' : ', layer 1 with the gear of a new character,'} clears it without pills`, async () => {
    const h = await enter(await player({ map: 'village', x: 2200, y: 986, realm, layer, spirit_stones: 0, cultivation: 0 }, gear ? fitting(realm, layer) : {}));
    h.room.send('dungeon', 'enter');
    await waitFor(h.inside, 'inside');
    const level = dungeonLevel([{ realm, layer }]);
    assert.deepEqual(h.mobs().map(m => [m.level, m.maxHp, m.boss]), DUNGEON.monsters.map(m => [level, dungeonHp(level, m.boss), m.boss]));
    assert.ok(h.said.some(m => m.includes(dungeonNote(level))));
    const start = Date.now(), full = h.self().maxHp;
    let least = full;
    // Walks up to each monster and stands there: the plain strike, the heal and the red zone taken in full.
    for (let mob; (mob = h.mobs().find(m => m.alive));) {
      assert.ok(h.inside() && h.self().hp > 0, `beaten after ${Date.now() - start} ms`);
      assert.ok(Date.now() - start < 60_000, 'too slow');
      if (Math.hypot(mob.x - h.self().x, mob.y - h.self().y) > 100) h.room.send('move', { x: mob.x, y: mob.y });
      else h.room.send('skill', 'normal');
      if (h.self().hp < full * .6) h.room.send('skill', 'e');
      least = Math.min(least, h.self().hp);
      await sleep(40);
    }
    console.log(`${realm}: ${((Date.now() - start) / 1000).toFixed(1)} s, lowest health ${least}/${full}`);
    const { spiritStones } = h.self(), chest = dungeonChest(level);
    h.room.send('dungeon', 'chest');
    await waitFor(() => h.said.some(m => m.startsWith(`Mở rương bí cảnh: +${chest.stones} Linh Thạch, +${chest.cultivation} tu vi, +${chest.pills} `)), 'the chest of this level');
    assert.equal(h.self().spiritStones, spiritStones + chest.stones);
    await h.room.leave();
  });
}

test('a party of different realms gets the level and the drop of the lowest one who comes', async () => {
  const realms = ['Chí Tôn', 'Thông Mạch', 'Khai Hồn'], heroes: Awaited<ReturnType<typeof player>>[] = [];
  for (const realm of realms) heroes.push(await player({ map: 'sea', x: 500, y: 500, realm }));
  const { data } = await heroes[0].post('/api/social/party/create');
  for (const h of heroes.slice(1)) {
    assert.equal((await heroes[0].post('/api/social/party/invite', { name: h.name })).status, 200);
    assert.equal((await h.post('/api/social/party/join', { id: data.party.id })).status, 200);
  }
  const a = await enter(heroes[0]), b = await enter(heroes[1], a.room.roomId), c = await enter(heroes[2], a.room.roomId);
  const all = [a, b, c];
  const together = async (answer: string) => {
    a.world.dungeonReadyAt.clear(); a.world.sessions.setCooldown(a.room.sessionId, 'dungeonCall', 0);
    for (const h of all) h.calls.length = 0;
    a.room.send('dungeon', 'party');
    await waitFor(() => b.calls.length && c.calls.length, 'call');
    assert.deepEqual([b.calls[0].level, c.calls[0].level], [1, 1], 'told before they answer');
    b.room.send('dungeon', 'accept'); c.room.send('dungeon', answer);
    await waitFor(() => a.inside() && b.inside(), 'inside');
  };
  await together('accept');
  assert.ok(c.inside());
  assert.deepEqual(a.mobs().map(m => [m.level, m.maxHp]), DUNGEON.monsters.map(m => [1, dungeonHp(1, m.boss) * 3]));
  assert.equal(rollDrop(a.mobs().find(m => m.boss), 3, () => 0), undefined);
  for (const h of all) h.room.send('dungeon', 'leave');
  await waitFor(() => all.every(h => !h.inside()), 'outside');
  await together('refuse');
  assert.ok(!c.inside());
  assert.deepEqual(a.mobs().map(m => m.level), [6, 6, 6], 'who stays outside does not count');
  assert.equal(DROP_GEAR[rollDrop(a.mobs().find(m => m.boss), 2, () => 0)!].grade, 'Thiên phẩm');
  await Promise.all(all.map(h => h.room.leave()));
});

test('a new character does the daily quest and is still standing', async () => {
  const hero = await player({ map: 'village', x: 2200, y: 986 }), h = await enter(hero);
  h.room.send('dungeon', 'enter');
  await waitFor(h.inside, 'inside');
  await sleep(5000);
  assert.ok(h.inside() && h.self().hp > 0);
  h.room.send('dungeon', 'leave');
  await waitFor(() => h.said.some(m => m.includes('Đã rời')), 'left');
  await h.room.leave();
  const count = async () => (await hero.me()).state;
  await waitFor(async () => JSON.stringify(await count()).includes('"dungeon"'), 'the visit is saved');
});
