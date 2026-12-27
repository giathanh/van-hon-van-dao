// Going full screen is a comfort: whatever the browser answers, the player must still get into the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enterFullscreen } from '../src/client/fullscreen.ts';

const page = (over: Record<string, unknown> = {}): any => {
  const calls: any[] = [];
  return { calls, fullscreenEnabled: true, fullscreenElement: null, documentElement: { requestFullscreen: async (o: unknown) => { calls.push(o); } }, ...over };
};
const turn = (calls: unknown[]) => ({ lock: async (to: string) => { calls.push(to); } });

test('hides the browser bars and holds the screen sideways', async () => {
  const p = page();
  assert.equal(await enterFullscreen(p, turn(p.calls)), true);
  assert.deepEqual(p.calls, [{ navigationUI: 'hide' }, 'landscape']);
});

test('a page that is already full screen is not asked again', async () => {
  const p = page({ fullscreenElement: {} });
  assert.equal(await enterFullscreen(p, turn(p.calls)), true);
  assert.deepEqual(p.calls, ['landscape']);
});

test('a refusal or a missing feature is an answer, not an error', async () => {
  const refuse = async () => { throw new TypeError('Permissions check failed'); };
  assert.equal(await enterFullscreen(page({ fullscreenEnabled: false }), undefined), false);
  assert.equal(await enterFullscreen(page({ documentElement: { requestFullscreen: refuse } }), undefined), false);
  assert.equal(await enterFullscreen(page(), { lock: refuse }), true);
  assert.equal(await enterFullscreen(page(), undefined), true);
});
