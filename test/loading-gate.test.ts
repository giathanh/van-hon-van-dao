// The loading screen: its bar, when it shows and when it must close (issue #358).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ENTRY_MAX_MS, FileShares, LOAD_TIMEOUT_MS, LoadingGate, SHOW_DELAY_MS } from '../src/client/loading-gate.ts';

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

test('entering the game stays covered while files still move', () => {
  const g = new LoadingGate(); g.begin(0, 0, true);
  assert.equal(g.step(LOAD_TIMEOUT_MS - 1, [0.3]).shown, true);
  assert.equal(g.step(LOAD_TIMEOUT_MS + 5000, [0.4]).shown, true);
  assert.equal(g.step(LOAD_TIMEOUT_MS * 2 + 4999, [0.4]).shown, true);
  assert.equal(g.step(LOAD_TIMEOUT_MS * 2 + 5000, [0.4]).shown, false); // silent for the whole limit
});

test('entering the game has a ceiling even when files keep moving', () => {
  const g = new LoadingGate(); g.begin(0, 0, true);
  for (let t = 0; t < ENTRY_MAX_MS; t += 5000) assert.equal(g.step(t, [t / ENTRY_MAX_MS / 2]).shown, true);
  assert.equal(g.step(ENTRY_MAX_MS, [0.9]).shown, false);
});

test('a file fetched a second time starts from nothing', () => {
  const files = new FileShares();
  files.note('atlas/village-0', 1);
  assert.equal(files.of('atlas/village-0', false), 0.99);
  files.settle('atlas/village-0'); // arrived, and later released with its map
  assert.equal(files.of('atlas/village-0', false), 0);
  assert.equal(files.of('atlas/village-0', true), 1);
});
