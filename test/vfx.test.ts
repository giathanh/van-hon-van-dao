import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, test } from 'node:test';
import { boot, waitFor } from './helpers.ts';
import { isOwnVfx, vfxMonster, vfxPlayer } from '../src/client/vfx-lookup.ts';
import type { VfxMessage } from '../src/server/vfx.ts';

const { player, ws, close } = await boot();
after(close);

test('vfx: mã người đánh và mục tiêu trên server + tra cứu phía client', async (t) => {
  const { Client } = await import('@colyseus/sdk');
  const client = new Client(ws);

  await t.test('hai quái cùng tên đứng sát nhau, đòn đánh vào con nào thì tin mang mã con đó', async () => {
    // mob-32 (Linh Thỏ) ở (396, 778), mob-34 (Linh Thỏ) ở (385, 921)
    const p1 = await player({ x: 396, y: 845 }); // cách mob-32 67px, cách mob-34 ~77px
    const p2 = await player({ x: 385, y: 860 }); // cách mob-34 61px, cách mob-32 ~83px
    const r1 = await client.joinOrCreate('world', { token: p1.token });
    const r2 = await client.joinOrCreate('world', { token: p2.token });
    const vfx1: VfxMessage[] = [];
    const vfx2: VfxMessage[] = [];
    for (const type of ['toast', 'result', 'chat', 'syncState', 'gain']) {
      r1.onMessage(type, () => {});
      r2.onMessage(type, () => {});
    }
    r1.onMessage('vfx', (v: VfxMessage) => vfx1.push(v));
    r2.onMessage('vfx', (v: VfxMessage) => vfx2.push(v));

    await waitFor(() => r1.state?.monsters?.size > 0 && r2.state?.monsters?.size > 0, 'state sync');

    r1.send('skill', 'normal');
    await waitFor(() => vfx1.some((v) => v.fromId === r1.sessionId && v.skill === 'normal'), 'vfx p1');
    const hit1 = vfx1.find((v) => v.fromId === r1.sessionId && v.skill === 'normal')!;
    assert.equal(hit1.fromKind, 'player');
    assert.equal(hit1.target, 'Linh Thỏ');
    assert.equal(hit1.targetKind, 'monster');
    assert.equal(hit1.targetId, 'mob-32');

    r2.send('skill', 'normal');
    await waitFor(() => vfx2.some((v) => v.fromId === r2.sessionId && v.skill === 'normal'), 'vfx p2');
    const hit2 = vfx2.find((v) => v.fromId === r2.sessionId && v.skill === 'normal')!;
    assert.equal(hit2.fromKind, 'player');
    assert.equal(hit2.target, 'Linh Thỏ');
    assert.equal(hit2.targetKind, 'monster');
    assert.equal(hit2.targetId, 'mob-34');

    await r1.leave();
    await r2.leave();
  });

  await t.test('người chơi trùng tên với quái đứng cạnh thì vẫn được nhận là người', async () => {
    // mob-0 (Linh Thỏ) ở (619, 817)
    const sameName = await player({ name: 'Linh Thỏ', x: 619, y: 817 });
    const room = await client.joinOrCreate('world', { token: sameName.token });
    const vfx: VfxMessage[] = [];
    for (const type of ['toast', 'result', 'chat', 'syncState', 'gain']) room.onMessage(type, () => {});
    room.onMessage('vfx', (v: VfxMessage) => vfx.push(v));

    await waitFor(() => room.state?.players?.get(room.sessionId) && room.state?.monsters?.size > 0, 'state sync');

    room.send('skill', 'normal');
    await waitFor(() => vfx.some((v) => v.fromKind === 'player' && v.fromId === room.sessionId), 'player vfx');
    await waitFor(() => vfx.some((v) => v.fromKind === 'monster' && v.fromId === 'mob-0'), 'monster vfx');

    const byPlayer = vfx.find((v) => v.fromKind === 'player' && v.fromId === room.sessionId)!;
    const byMonster = vfx.find((v) => v.fromKind === 'monster' && v.fromId === 'mob-0')!;

    assert.equal(byPlayer.from, 'Linh Thỏ');
    assert.equal(byPlayer.target, 'Linh Thỏ');
    assert.equal(byPlayer.targetKind, 'monster');
    assert.equal(byPlayer.targetId, 'mob-0');

    assert.equal(byMonster.from, 'Linh Thỏ');
    assert.equal(byMonster.target, 'Linh Thỏ');
    assert.equal(byMonster.targetKind, 'player');
    assert.equal(byMonster.targetId, room.sessionId);

    const playerSprite = { kind: 'player-sprite' };
    const mobView = { kind: 'mob-view' };
    const players = new Map([[room.sessionId, playerSprite]]);
    const monsters = new Map([['mob-0', mobView]]);

    assert.equal(isOwnVfx(byPlayer, room.sessionId), true);
    assert.equal(isOwnVfx(byMonster, room.sessionId), false);
    assert.equal(vfxPlayer(players, byPlayer.fromKind, byPlayer.fromId), playerSprite);
    assert.equal(vfxMonster(monsters, byPlayer.targetKind, byPlayer.targetId), mobView);
    assert.equal(vfxMonster(monsters, byMonster.fromKind, byMonster.fromId), mobView);
    assert.equal(vfxPlayer(players, byMonster.targetKind, byMonster.targetId), playerSprite);
    assert.equal(vfxPlayer(players, byMonster.fromKind, byMonster.fromId), undefined);

    await room.leave();
  });

  await t.test('mã không có trên client thì không lỗi', () => {
    const players = new Map([['p-1', { id: 'p-1' }]]);
    const monsters = new Map([['mob-1', { id: 'mob-1' }]]);
    const missing: VfxMessage = {
      map: 'village',
      skillName: 'Chém',
      skill: 'normal',
      weapon: 'Kiếm',
      from: 'Linh Thỏ',
      fromId: 'unknown-player',
      fromKind: 'player',
      target: 'Linh Thỏ',
      targetId: 'mob-missing',
      targetKind: 'monster',
      x: 100,
      y: 200,
      tx: 140,
      ty: 200,
    };

    assert.equal(isOwnVfx(missing, 'p-1'), false);
    assert.equal(vfxPlayer(players, missing.fromKind, missing.fromId), undefined);
    assert.equal(vfxMonster(monsters, missing.targetKind, missing.targetId), undefined);
    assert.equal(vfxMonster(monsters, undefined, undefined), undefined);
    assert.equal(vfxPlayer(players, undefined, undefined), undefined);
  });

  await t.test('client không còn tìm quái hay người theo tên cho tin vfx', () => {
    const main = fs.readFileSync(new URL('../src/client/main.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(main, /\bmonsterAt\s*\(/);
    assert.doesNotMatch(main, /\bmyName\b/);
    assert.doesNotMatch(main, /v\.target\s*===\s*WORLD_BOSS\.name/);
    assert.doesNotMatch(main, /v\.from\s*===\s*this\.myName|v\.from\s*!==\s*this\.myName/);
    assert.doesNotMatch(main, /m\.name\s*===\s*v\.target|m\.name\s*===\s*v\.from|p\.name\s*===\s*v\.target|p\.name\s*!==\s*v\.from/);
  });
});
