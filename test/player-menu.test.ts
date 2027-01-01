import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerPress, figuresAt, menuFor, placeMenu } from '../src/client/player-menu.ts';

const touch = (pointerId: number, clientX: number, clientY: number) => ({ pointerId, clientX, clientY });

test('a press finds everyone under it, the one in front first, and nobody on open ground', () => {
  const crowd = [{ id: 'back', x: 100, y: 100 }, { id: 'front', x: 110, y: 120 }, { id: 'far', x: 300, y: 100 }];
  assert.deepEqual(figuresAt({ x: 105, y: 110 }, crowd, 1), ['front', 'back']);
  assert.deepEqual(figuresAt({ x: 200, y: 110 }, crowd, 1), []);
  assert.deepEqual(figuresAt({ x: 100, y: 180 }, crowd, 1), []); // just below the feet
  assert.deepEqual(figuresAt({ x: 5, y: -10 }, [{ id: 'rider', x: 0, y: 60, lift: 30 }], 1), ['rider']);
});

test('a finger gets a wider target where the map is drawn small, a mouse does not', () => {
  const one = [{ id: 'a', x: 100, y: 100 }];
  assert.deepEqual(figuresAt({ x: 135, y: 100 }, one, 0.47, true), ['a']);
  assert.deepEqual(figuresAt({ x: 135, y: 100 }, one, 0.47), []);
});

test('a tap opens the menu of those it began on; a drag steers and a long hold stops waiting', () => {
  const p = new PlayerPress();
  p.down(touch(1, 50, 50), ['a', 'b'], 0); p.move(touch(1, 55, 50));
  assert.equal(p.waits(400), true);
  assert.equal(p.waits(500), false);
  assert.equal(p.up({ pointerId: 2 }), undefined); // another finger
  assert.deepEqual(p.up({ pointerId: 1 }), ['a', 'b']);
  assert.equal(p.up({ pointerId: 1 }), undefined);
  p.down(touch(1, 50, 50), ['a'], 0); p.move(touch(1, 70, 50));
  assert.equal(p.waits(10), false);
  assert.equal(p.up({ pointerId: 1 }), undefined);
  p.down(touch(1, 50, 50), [], 0); // the ground
  assert.equal(p.waits(10), false);
  assert.equal(p.up({ pointerId: 1 }), undefined);
});

test('a guest on either side leaves only the entry that needs no character', () => {
  const real = { guest: false, partyId: '' }, guest = { guest: true, partyId: '' };
  for (const [me, other] of [[guest, real], [real, guest], [guest, guest]]) {
    const { items, note } = menuFor(me, other, false);
    assert.deepEqual(items.map(x => x.action), ['info']);
    assert.ok(note);
  }
  assert.deepEqual(menuFor(real, real, false).items.map(x => x.action), ['info', 'friend', 'party', 'duel', 'trade', 'mail', 'report']);
});

test('the entries follow friendship and parties', () => {
  const at = (mine: string, theirs: string, friend = false) => Object.fromEntries(
    menuFor({ guest: false, partyId: mine }, { guest: false, partyId: theirs }, friend).items.map(x => [x.action, x.off ? x.label + ' (off)' : x.label]));
  assert.equal(at('', '').party, 'Lập đội và mời');
  assert.equal(at('p', '').party, 'Mời vào đội');
  assert.equal(at('p', 'p').party, 'Cùng đội (off)');
  assert.equal(at('p', 'q').party, 'Đã có đội (off)');
  assert.equal(at('', '', true).friend, 'Đã là bạn (off)');
  assert.equal(at('', '', true).chat, 'Nhắn tin');
});

test('the menu stays in the window and above the skills', () => {
  const size = { width: 236, height: 180 }, view = { width: 812, floor: 320 };
  for (const x of [0, 100, 406, 700, 812]) for (const y of [0, 180, 319, 375]) {
    const { left, top } = placeMenu({ x, y }, size, view);
    assert.ok(left >= 8 && left + size.width <= view.width - 8 && top >= 8 && top + size.height <= view.floor - 8, `${x},${y}: ${left},${top}`);
  }
  assert.equal(placeMenu({ x: 700, y: 180 }, size, view).left, 700 - 18 - 236); // no room on the right
});
