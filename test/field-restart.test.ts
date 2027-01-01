import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { FIELD } from '../dist-server/battlefield.js';
import { boot, waitFor } from './helpers.ts';

test('a Huyết Sa crash restores pre-match positions and vitals on a fresh server', async t => {
  const { player, close } = await boot();
  let child: ReturnType<typeof fork> | undefined;
  async function crash() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill('SIGKILL');
    await exited;
  }
  t.after(async () => { await crash(); await close(); });
  async function start(time: string) {
    child = fork(new URL('field-process.ts', import.meta.url), [], {
      execArgv: [], env: { ...process.env, WORLD_CLOCK: '2027-01-01T' + time, WORLD_CLOCK_SPEED: '1' },
    });
    const [port] = await Promise.race([
      once(child, 'message', { signal: AbortSignal.timeout(15000) }),
      once(child, 'exit').then(() => { throw new Error('field server stopped early'); }),
    ]);
    return new Client('ws://127.0.0.1:' + port);
  }
  async function join(client: Client, token: string) {
    const room = await client.joinOrCreate('world', { token });
    room.reconnection.enabled = false;
    room.onMessage('*', () => {});
    const self = () => room.state?.players?.get(room.sessionId);
    await waitFor(self, 'joined');
    return { room, self };
  }

  const client = await start('20:59');
  const roster: Awaited<ReturnType<typeof signup>>[] = [];
  async function signup(i: number) {
    const hp = 45 + i;
    // Keep passive HP regeneration out of the assertions, including on slow CI workers.
    const hero = await player({ map: 'sect', x: 800, y: 180 }, {
      vitals: { hp, lastCombatAt: Date.now() + 60_000 },
    });
    const { room, self } = await join(client, hero.token);
    let count = 0;
    room.onMessage('battlefield', m => { if (m?.joined) count = m.count; });
    const x = 810 + i;
    await waitFor(() => {
      room.send('move', { x, y: 180 });
      return self().x === x;
    }, 'move before signup');
    room.send('battlefield', true);
    return { hero, self, count: () => count, before: ['sect', x, 180, hp, self().maxMp] };
  }
  for (let i = 0; i < 10; i++) roster.push(await signup(i));
  await waitFor(() => roster.every(h => h.count() === 10), 'all signed up', 15000);
  child!.send('start');
  await waitFor(() => roster.every(({ self }) => self().map === FIELD && self().hp === 8000 && self().mp === 400), 'in combat');
  // The changed coordinate proves that the entry save committed before SIGKILL.
  await waitFor(async () => (await Promise.all(roster.map(h => h.hero.me()))).every((row, i) => row.x === roster[i].before[1]), 'entry saves');
  await crash();
  const restarted = await start('21:01');
  for (const { hero, before } of roster) {
    const row = await hero.me();
    assert.deepEqual([row.map, row.x, row.y, row.state.vitals.hp, row.state.vitals.mp], before);
    const { self } = await join(restarted, hero.token);
    const p = self();
    assert.deepEqual([p.map, p.x, p.y, p.hp, p.mp], before);
    assert.equal(p.banner, '');
  }
});
