// The loading screen: its bar, when it shows and when it must close (issue #358).
import test from 'node:test';
import assert from 'node:assert/strict';
import { LOAD_TIMEOUT_MS, LoadingGate, SHOW_DELAY_MS } from '../src/client/loading-gate.ts';

const gate = (delay = 0) => { const g = new LoadingGate(); g.begin(1000, delay); return g; };

test('the bar follows the files and the screen closes when all are here', () => {
  const g = gate();
  assert.deepEqual(g.step(1000, [0, 0]), { shown: true, percent: 0, done: false });
  assert.equal(g.step(1100, [1, 0.5]).percent, 75);
  assert.deepEqual(g.step(1200, [1, 1]), { shown: false, percent: 100, done: true });
  assert.equal(g.active, false);
});

test('the bar never steps back when more files are added to the list', () => {
  const g = gate();
  assert.equal(g.step(1000, [1, 0]).percent, 50);
  assert.equal(g.step(1100, [1, 0, 0, 0]).percent, 50);
});

test('files already in memory never show the screen', () => {
  const g = gate(SHOW_DELAY_MS);
  assert.deepEqual(g.step(1000, [1, 1]), { shown: false, percent: 100, done: true });
  assert.equal(g.active, false);
});

test('a map change waits a moment before it covers the world', () => {
  const g = gate(SHOW_DELAY_MS);
  assert.equal(g.step(1000 + SHOW_DELAY_MS - 1, [0]).shown, false);
  assert.equal(g.step(1000 + SHOW_DELAY_MS, [0]).shown, true);
});

test('a file that never answers cannot hold the screen', () => {
  const g = gate();
  assert.equal(g.step(1000 + LOAD_TIMEOUT_MS - 1, [1, 0]).shown, true);
  assert.deepEqual(g.step(1000 + LOAD_TIMEOUT_MS, [1, 0]), { shown: false, percent: 50, done: false });
  assert.equal(g.active, false);
});

test('a new cover starts its own time limit and bar', () => {
  const g = gate();
  g.step(1000, [1, 0]);
  g.begin(50_000);
  assert.deepEqual(g.step(50_000, [0]), { shown: true, percent: 0, done: false });
});
