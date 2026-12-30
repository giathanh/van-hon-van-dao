import test from 'node:test';
import assert from 'node:assert/strict';
import { FAR, NEAR, shift, slide } from '../src/client/parallax.ts';

test('a far layer crosses the screen slower than the ground, a near one faster', () => {
  const onScreen = (pace: number, centre: number) => shift(pace, centre, 400) - centre; // of something painted at 0
  const moved = (pace: number) => onScreen(pace, 400) - onScreen(pace, 500);
  assert.equal(moved(1), 100);
  assert.equal(moved(FAR), 75);
  assert.equal(moved(NEAR), 125);
  assert.equal(shift(FAR, 400, 400), 0, 'in place at home');
});

test('only layers move, and reduced motion puts them back in place', () => {
  const thing = (data?: object) => { const o: any = { at: [7, 7], getData: () => data, setPosition: (x: number, y: number) => { o.at = [x, y]; } }; return o; };
  const ground = thing(), far = thing({ pace: FAR, home: { x: 800, y: 400 } });
  slide([ground, far], { x: 800, y: 700 }, false);
  assert.deepEqual([ground.at, far.at], [[7, 7], [0, 75]]);
  slide([ground, far], { x: 800, y: 700 }, true);
  assert.deepEqual(far.at, [0, 0]);
});
