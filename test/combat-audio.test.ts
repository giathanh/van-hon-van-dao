import assert from 'node:assert/strict';
import test from 'node:test';
import { combatCue } from '../src/client/combat-audio.ts';
import { isOwnVfx } from '../src/client/vfx-lookup.ts';
import type { VfxMessage } from '../src/server/vfx.ts';

const attack: VfxMessage = {
  map: 'forest', skill: 'normal', skillName: 'Strike', weapon: 'Kiếm',
  from: 'Hero', fromId: 'me', fromKind: 'player', x: 0, y: 0, tx: 50, ty: 0,
  target: 'Wolf', targetId: 'wolf-1', targetKind: 'monster', dmg: 42,
};

function cues(change: Partial<VfxMessage>, session = 'me', map = 'forest') {
  const v = { ...attack, ...change }, mine = isOwnVfx(v, session);
  return [combatCue(v, 'release', mine, map), combatCue(v, 'contact', mine, map)];
}

test('ordinary releases match the weapon and only the ultimate has a heavy impact', () => {
  for (const [weapon, cue] of Object.entries({
    Kiếm: 'blade', Đao: 'blade', Thương: 'blade', Cung: 'bow', Quyền: 'fist',
    Trượng: 'cast', Quạt: 'cast', Bút: 'cast',
  })) assert.deepEqual(cues({ weapon }), [cue, 'impact'], weapon);
  for (const skill of ['q', 'w', 'r'] as const)
    assert.deepEqual(cues({ skill }), ['cast', skill === 'r' ? 'heavy' : 'impact']);
});

test('only confirmed positive damage to an identified monster produces contact', () => {
  for (const dmg of [0, -1, undefined]) assert.deepEqual(cues({ dmg }), ['blade', undefined]);
  assert.deepEqual(cues({ targetKind: 'player' }), ['blade', undefined]);
  assert.deepEqual(cues({ targetId: undefined }), ['blade', undefined]);
  assert.deepEqual(cues({ targetKind: undefined }), ['blade', undefined]);
  assert.deepEqual(cues({ skill: 'r', weapon: 'Trượng', dmg: undefined, heals: [{ x: 10, y: 20, amount: 35 }] }), ['heal', undefined]);
  for (const skill of ['e', 'artifact'] as const)
    assert.deepEqual(cues({ skill, dmg: -30, targetKind: undefined, targetId: undefined }), ['heal', undefined]);
});

test('other casters and blows from a previous map or session stay silent', () => {
  const silent = [undefined, undefined];
  assert.deepEqual(cues({ fromId: 'other' }), silent);
  assert.deepEqual(cues({ skill: 'e', fromId: 'other' }), silent);
  for (const skill of ['normal', 'shot', 'telegraph', 'r'] as const)
    assert.deepEqual(cues({ fromKind: 'monster', skill }), silent);
  assert.deepEqual(cues({}, 'new-session'), silent);
  assert.deepEqual(cues({}, 'me', 'village'), silent);
  assert.deepEqual(cues({}, ''), silent);
});
