import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const server = await boot();
after(server.close);

test('validated conversation protects one reader until closed, without renewing on repeated greetings', async () => {
  const connect = async (x: number) => {
    const { token } = await server.player({ map: 'sect', x, y: 360 });
    const room = await new Client(server.ws).joinOrCreate('world', { token });
    const talks: any[] = [];
    room.onMessage('npcTalk', value => talks.push(value));
    for (const type of ['vfx', 'toast', 'chat', 'chatContacts', 'result', 'syncState']) room.onMessage(type, () => {});
    const me = () => room.state?.players?.get(room.sessionId);
    await waitFor(me, 'player');
    return { room, me, talks };
  };
  const reader = await connect(620);
  const hunter = await connect(640);
  try {
    const hp = reader.me().hp, hunterHp = hunter.me().hp;
    const talk = (npcId: string) => reader.room.send('npcTalk', { npcId, protect: true });
    talk('npc-truong');
    await waitFor(() => reader.talks[0]?.error, 'wrong map');
    talk('npc-tudo');
    const first = await waitFor(() => reader.talks[1], 'accepted conversation');
    await waitFor(() => hunter.me().hp < hunterHp, 'nearby player takes damage');
    await sleep(1200);
    assert.equal(reader.me().hp, hp);
    assert.ok(first.protectionUntil > Date.now());
    talk('npc-tudo');
    const repeat = await waitFor(() => reader.talks[2], 'repeat conversation');
    assert.equal(repeat.firstTime, false);
    assert.equal(repeat.protectionUntil, first.protectionUntil);
    reader.room.send('npcTalkEnd');
    talk('npc-tudo');
    const reopened = await waitFor(() => reader.talks[3], 'reopened conversation');
    assert.equal(reopened.protectionUntil, 0);
    await hunter.room.leave();
    await waitFor(() => reader.me().hp < hp, 'combat resumes');
  } finally {
    await reader.room.leave();
  }
});


test('a reader is protected from a boss projectile already in flight and a warned blast', async () => {
  const { token } = await server.player({ map: 'sect', x: 620, y: 360 });
  const room = await new Client(server.ws).joinOrCreate('world', { token });
  const world = matchMaker.getLocalRoomById(room.roomId) as any;
  const self = () => world.state.players.get(room.sessionId);
  const talks: any[] = [], effects: any[] = [];
  room.onMessage('npcTalk', value => talks.push(value));
  room.onMessage('vfx', value => effects.push(value));
  for (const type of ['toast', 'chat', 'chatContacts', 'result', 'syncState']) room.onMessage(type, () => {});
  try {
    const player = await waitFor(self, 'player');
    const hp = player.hp;
    const boss = [...world.state.monsters.values()].find((mob: any) => mob.boss) as any;
    for (const mob of world.state.monsters.values()) if (mob !== boss) mob.alive = false;
    Object.assign(boss, { map: 'sect', x: 720, y: 360, spawnX: 720, spawnY: 360, returning: false });
    // Keep the NPC and player still while a real boss warning resolves.
    const moveMonsters = world.moveMonsters;
    world.moveMonsters = () => {};
    try {
      await waitFor(() => effects.some(effect => effect.skill === 'telegraph'), 'boss warning');
      world.shoot(boss, room.sessionId, player);
      room.send('npcTalk', { npcId: 'npc-tudo', protect: true });
      await waitFor(() => talks[0]?.protectionUntil, 'protected conversation');
      await waitFor(() => effects.some(effect => effect.skill === 'r'), 'boss blast');
      await sleep(100);
      assert.equal(player.hp, hp);
      assert.ok(effects.some(effect => effect.skill === 'shot' && effect.target === player.name));

      player.dialogue.until = Date.now() + 9000;
      const renewal = new Promise<any>(resolve => room.onMessage('npcTalkProtection', resolve));
      room.send('npcTalkRenew', 'npc-tudo');
      assert.ok((await renewal).remainingMs > 40_000);
      room.send('skill', 'normal');
      await waitFor(() => effects.some(effect => effect.skill === 'normal' && effect.from === player.name), 'attack');
      assert.equal(player.dialogue, undefined);
      room.send('npcTalk', { npcId: 'npc-tudo', protect: true });
      assert.equal((await waitFor(() => talks[1], 'combat reentry')).protectionUntil, 0);
    } finally {
      world.moveMonsters = moveMonsters;
    }
  } finally {
    await room.leave();
  }
});
