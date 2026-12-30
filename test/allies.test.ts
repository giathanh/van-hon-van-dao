// Strikes land on monsters only: players may stand side by side on any map without hurting each other.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { MONSTERS } from '../dist-server/world.js';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);

async function enter(hero: Awaited<ReturnType<typeof player>>) {
  const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
  const hits: { skill: string; target: string }[] = [], answers: string[] = []; let left = false;
  room.onMessage('*', () => {});
  room.onMessage('vfx', (v) => { if (v.from === hero.name && v.dmg > 0) hits.push(v); });
  room.onMessage('result', (m) => answers.push(m.text));
  room.onLeave(() => { left = true; });
  const world: any = matchMaker.getLocalRoomById(room.roomId), self = () => world.state.players.get(room.sessionId);
  await waitFor(self, 'join');
  return { room, world, self, hits, answers, gone: () => left };
}

for (const id of ['mob-8', 'mob-9'] as const) {
  const { map, x, y } = MONSTERS.find((m) => m.id === id)!;
  test(`${map}: every strike passes a stranger who stands nearer and hits the monster`, async () => {
    const [a, b] = [await player({ map, x: x + (x < 300 ? 80 : -80), y }), await player({ map, x: x + (x < 300 ? 90 : -90), y })];
    const one = await enter(a), two = await enter(b), { world } = one;
    const mob = world.state.monsters.get(id), damage = world.damage;
    mob.hp = mob.maxHp = 1e6;
    world.damage = async () => {}; // monsters do not bite, so any lost health would come from the other player
    try {
      for (const hero of [one, two]) hero.room.send('pvp'); // a page from before PvP was removed
      for (const skill of ['normal', 'q', 'w', 'r']) {
        one.room.send('skill', skill);
        await waitFor(() => one.hits.some((h) => h.skill === skill), skill);
      }
      assert.deepEqual(one.hits.map((h) => h.target), Array(4).fill(mob.name));
      assert.equal(two.self().hp, two.self().maxHp);
      assert.equal(one.gone() || two.gone(), false, 'the old message throws nobody out');
    } finally { world.damage = damage; }
    await one.room.leave(); await two.room.leave();
  });
}

test('with only a player in reach a strike finds nothing and costs nothing', async () => {
  const at = { map: 'battlefield', x: 200, y: 550 }; // near the west arrival, away from the hunting camps
  const one = await enter(await player(at)), two = await enter(await player({ ...at, x: 230 }));
  for (const skill of ['normal', 'q', 'w', 'r']) one.room.send('skill', skill);
  await waitFor(() => one.answers.length === 4, 'four refusals');
  await sleep(100);
  assert.ok(one.answers.every((text) => text.includes('không có quái trong tầm')));
  assert.deepEqual([one.hits.length, one.self().mp, two.self().hp], [0, one.self().maxMp, two.self().maxHp]);
  assert.equal([...one.world.cooldowns.keys()].some((key: string) => key.startsWith(one.room.sessionId)), false, 'no cooldown started');
  await one.room.leave(); await two.room.leave();
});
