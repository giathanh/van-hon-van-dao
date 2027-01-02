import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYS, KEY_ACTIONS, skillKey, weaponDescription } from '../src/client/keys.ts';
import { WEAPON_RULES } from '../src/server/weapon-rules.ts';

test('weapon descriptions refer to the bound shortcuts or touch skill names', () => {
  const names: Record<string, string> = { q: 'Một', w: 'Hai', e: 'Ba', r: 'Bốn' };
  for (const { role } of Object.values(WEAPON_RULES)) {
    const keyboard = weaponDescription(role, names, false), touch = weaponDescription(role, names, true);
    for (const text of [keyboard, touch]) assert.doesNotMatch(text, /(?<!\p{L})[QWER](?!\p{L})|[{}]|undefined/u);
    assert.doesNotMatch(touch, /Chiêu \d|phím/);
    for (const [, slot] of role.matchAll(/\{([qwer])\}/g)) {
      assert.ok(keyboard.includes('Chiêu ' + skillKey(slot)));
      assert.ok(touch.includes(names[slot]));
    }
  }
});

const NAMES: Record<string, string> = { SPACE: 'Space', ONE: '1', TWO: '2', THREE: '3', FOUR: '4', FIVE: '5', SIX: '6', SEVEN: '7', ESC: 'Esc' };

test('the key list names every bound key with the action it really runs', () => {
  const listed = Object.fromEntries(KEYS.filter((r) => r.action).map((r) => [r.key, r.action]));
  const bound = Object.fromEntries(Object.entries(KEY_ACTIONS).map(([key, action]) => [NAMES[key] ?? key, action]));
  assert.deepEqual(listed, bound);
  assert.ok(KEYS.some((r) => r.key === 'W A S D'));
  assert.ok(KEYS.some((r) => r.key === 'Chuột trái' && !r.touch)); // listed for the mouse, not in the touch guide
});

test('the touch guide offers each action once and never mentions a key', () => {
  const guide = KEYS.filter((r) => r.touch);
  assert.deepEqual(guide.map((r) => r.action), ['domain', 'soul1', 'soul2', 'interact', 'outfit', 'meditate', 'farm', 'char', 'bag', 'cultivate', 'quest', 'map', 'music', 'effects']);
  for (const { touch } of guide) assert.doesNotMatch(touch!, /phím|\((?:[A-Z]|Space|Esc)\)/);
});
