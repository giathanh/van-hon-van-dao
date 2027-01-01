import assert from 'node:assert/strict';
import test from 'node:test';
import { StoryReader } from '../src/client/story-reader.ts';

test('a late poll cannot undo a claim or repopulate the tracker after a session reset', async t => {
  const delayed = Promise.withResolvers<Response>();
  const departed = Promise.withResolvers<Response>();
  const responses = [delayed.promise, Promise.resolve(Response.json({ chapter: 8 })), departed.promise];
  t.mock.method(globalThis, 'fetch', () => responses.shift());
  const reader = new StoryReader(), shown: number[] = [];
  const refresh = () => reader.read('same-token', info => shown.push(info.chapter));
  const poll = refresh();
  await refresh();
  delayed.resolve(Response.json({ chapter: 7 }));
  await poll;
  assert.deepEqual(shown, [8]);
  const previousSession = refresh();
  reader.reset();
  departed.resolve(Response.json({ chapter: 9 }));
  await previousSession;
  assert.deepEqual(shown, [8]);
});
