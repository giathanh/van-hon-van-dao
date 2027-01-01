import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { healAmount } from '../dist-server/rules.js';
import { boot, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);
for (const [name, health, mana, cap] of [
  ['Phong Tiên Ấn', 24, 12, false], ['Phong Tiên Ấn', 24, 12, true],
  ['Phá Hồn Tiên', 32, 0, false], ['Nghịch Mệnh Châu', 22, 0, false],
] as const) {
  test(name + (cap ? ' caps both resources' : ' restores its stated percentages'), async () => {
    const hero = await player();
    const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
    try {
      const world: any = matchMaker.getLocalRoomById(room.roomId);
      const p = await waitFor(() => world.state.players.get(room.sessionId), 'entered');
      const replies: boolean[] = [];
      room.onMessage('*', () => {});
      room.onMessage('result', m => replies.push(m.ok));
      async function ask(action: string, arg?: string) {
        room.send(action, arg);
        await waitFor(() => replies.length, action);
        return replies.shift();
      }
      assert.equal(await ask('equipArtifact', name), true);
      p.lastCombatAt = Date.now();
      const hp = p.hp = cap ? p.maxHp - 1 : 20;
      const mp = p.mp = cap ? p.maxMp - 1 : 0;
      assert.equal(await ask('artifact'), true);
      assert.equal(p.hp, Math.min(p.maxHp, hp + healAmount(p.maxHp, health)));
      assert.equal(p.mp, Math.min(p.maxMp, mp + (mana ? healAmount(p.maxMp, mana) : 0)));
      assert.equal(await ask('equipArtifact', name === 'Phong Tiên Ấn' ? 'Phá Hồn Tiên' : 'Phong Tiên Ấn'), true);
      assert.equal(await ask('artifact'), false, 'switching does not reset cooldown');
    } finally { await room.leave(); }
  });
}
