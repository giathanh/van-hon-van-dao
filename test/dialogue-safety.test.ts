import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const server = await boot();
after(server.close);

test('validated conversation protects one reader until closed, without renewing on repeated greetings', async () => {
  const connect = async (x: number, y = 560) => {
    const { token } = await server.player({ map: 'sect', x, y });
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
  const world = matchMaker.getLocalRoomById(reader.room.roomId) as any;
  const mob = [...world.state.monsters.values()].find((m: any) => m.map === 'sect') as any;
  Object.assign(mob, { x: 680, y: 560, spawnX: 680, spawnY: 560, returning: false });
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
  const { token } = await server.player({ map: 'sect', x: 620, y: 560 });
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
    Object.assign(boss, { map: 'sect', x: 720, y: 560, spawnX: 720, spawnY: 560, returning: false });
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

async function joinReader(token: string) {
  const room = await new Client(server.ws).joinOrCreate('world', { token });
  const world = matchMaker.getLocalRoomById(room.roomId) as any;
  const talks: any[] = [];
  room.onMessage('npcTalk', value => talks.push(value));
  room.onMessage('*', () => {});
  const player = await waitFor(() => world.state.players.get(room.sessionId), 'reader');
  const greet = () => room.send('npcTalk', { npcId: 'npc-tudo', protect: true });
  return { room, world, player, greet, talks };
}

test('the character keeps the dialogue cooldown through session replacement and a fresh login', async () => {
  const { token } = await server.player({ map: 'sect', x: 620, y: 360 });
  const first = await joinReader(token);
  first.greet();
  await waitFor(() => first.talks[0]?.protectionUntil, 'initial protection');
  const replacement = await joinReader(token);
  replacement.greet();
  assert.equal((await waitFor(() => replacement.talks[0], 'after replacement')).remainingMs, 0);
  await replacement.room.leave();
  await waitFor(() => !replacement.world.state.players.has(replacement.room.sessionId), 'saved on leave');
  const fresh = await joinReader(token);
  try {
    fresh.greet();
    assert.equal((await waitFor(() => fresh.talks[0], 'after login')).remainingMs, 0);
  } finally {
    await fresh.room.leave();
  }
});

for (const cancel of [false, true]) {
  test(`a pending hit settles before protection, cancel=${cancel}`, async () => {
    const { token } = await server.player({ map: 'sect', x: 620, y: 560 });
    const { room, world, player, greet, talks } = await joinReader(token);
    const gate = await server.pool.connect();
    try {
      await gate.query('begin');
      await gate.query('lock table damage_checkpoints in share mode');
      const hp = player.hp;
      const hit = world.damage(room.sessionId, player, 12);
      greet();
      if (cancel) room.send('npcTalkEnd');
      // A reply to a later request confirms the room processed both messages.
      const replied = new Promise<void>(resolve => room.onMessage('destinations', () => resolve()));
      room.send('destinations');
      await replied;
      assert.equal(talks.length, 0);
      await gate.query('rollback');
      await hit;
      assert.equal(player.hp, hp - 12);
      if (cancel) {
        assert.equal(player.dialogue, undefined);
        assert.equal(talks.length, 0);
      } else {
        assert.ok((await waitFor(() => talks[0], 'protection after hit')).remainingMs > 0);
        await world.damage(room.sessionId, player, 12);
        assert.equal(player.hp, hp - 12);
      }
    } finally {
      await gate.query('rollback');
      gate.release();
      await room.leave();
    }
  });
}

test('NPC safe zone protects peaceful players without dialogue open, and chasing monsters return home', async () => {
  const { token } = await server.player({ map: 'sect', x: 620, y: 360 });
  const { room, world, player } = await joinReader(token);
  const hp = player.hp;
  const mob = [...world.state.monsters.values()].find((m: any) => m.map === 'sect') as any;
  for (const other of world.state.monsters.values()) if (other !== mob) other.alive = false;
  // Place a monster that already chased right next to the NPC, within leash range of its spawn.
  Object.assign(mob, { x: 660, y: 360, spawnX: 400, spawnY: 360, returning: false });
  try {
    await sleep(1400);
    assert.equal(player.hp, hp, 'standing near an NPC without attacking stays safe even after dialogue closes');
    assert.ok(Math.hypot(mob.x - mob.spawnX, mob.y - mob.spawnY) < Math.hypot(660 - 400, 360 - 360) - 40,
      'idle monster walks back toward its spawn instead of camping on the NPC');
  } finally {
    await room.leave();
  }
});

test('attacking a monster disables NPC safe zone protection even across relogin', async () => {
  const { token } = await server.player({ map: 'sect', x: 620, y: 360 });
  const first = await joinReader(token);
  const mob = [...first.world.state.monsters.values()].find((m: any) => m.map === 'sect') as any;
  for (const other of first.world.state.monsters.values()) if (other !== mob) other.alive = false;
  Object.assign(mob, { x: 670, y: 360, spawnX: 670, spawnY: 360, returning: false });
  const mobHp = mob.hp;
  first.room.send('skill', 'normal');
  await waitFor(() => mob.hp < mobHp, 'player hit monster');
  const hpAfterHit = first.player.hp;
  await waitFor(() => first.player.hp < hpAfterHit, 'monster retaliates inside NPC radius after player attacks');
  await first.room.leave();
  await waitFor(() => !first.world.state.players.has(first.room.sessionId), 'saved combat lockout');

  const second = await joinReader(token);
  try {
    const mob2 = [...second.world.state.monsters.values()].find((m: any) => m.map === 'sect') as any;
    Object.assign(mob2, { alive: true, hp: mob2.maxHp, x: 670, y: 360, spawnX: 670, spawnY: 360, returning: false });
    const hpBefore = second.player.hp;
    await waitFor(() => second.player.hp < hpBefore, 'NPC safe zone lockout persists across fresh login');
  } finally {
    await second.room.leave();
  }
});

test('portal arrival gives brief grace protection until the player attacks', async () => {
  const { token } = await server.player({ map: 'village', x: 2200, y: 110 });
  const { room, world, player } = await joinReader(token);
  try {
    const mob = [...world.state.monsters.values()].find((m: any) => m.map === 'sect') as any;
    for (const other of world.state.monsters.values()) if (other !== mob) other.alive = false;
    // Camp a monster directly on the sect portal arrival point (800, 900).
    Object.assign(mob, { x: 820, y: 900, spawnX: 820, spawnY: 900, returning: false });
    room.send('travel');
    await waitFor(() => player.map === 'sect', 'arrived on sect');
    const hp = player.hp;
    await sleep(1300);
    assert.equal(player.hp, hp, 'brief grace period protects immediately after portal arrival');
    room.send('skill', 'normal');
    await waitFor(() => player.hp < hp, 'attacking cancels portal grace immediately');
  } finally {
    await room.leave();
  }
});
