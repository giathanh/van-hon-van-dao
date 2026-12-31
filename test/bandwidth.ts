// How many bytes per second one client receives while others walk about on another map, and on its own map.
// Then the same people spread evenly over the whole village (SPREAD=60, 0 to skip), with the time the server takes for each patch.
// Run: pnpm run build:server && node test/bandwidth.ts        (WALKERS=20,60 changes the crowds)
// To compare with another commit, build that one elsewhere inside the repo and point TEST_DIST at its folder.
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';

const CROWDS = (process.env.WALKERS || '0,20,60').split(',').map(Number);
const SPREAD = Number(process.env.SPREAD ?? 60); // the walkers are used again: one address may sign up 100 guests only
const SECONDS = Number(process.env.SECONDS || 8);
const { player, ws, close } = await boot();

async function join(options: object) {
  const room: any = await new Client(ws).joinOrCreate('world', options);
  room.onMessage('*', () => {});
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  return room;
}
/** Times every patch of the room: the filter alone (onBeforePatch), and all of it with the encoding for each client. */
function patchTimer(roomId: string) {
  const world = matchMaker.getLocalRoomById(roomId) as any, filter: number[] = [], whole: number[] = [];
  const timed = (name: string, into: number[]) => {
    const run = world[name].bind(world);
    world[name] = (...args: unknown[]) => { const t0 = performance.now(); try { return run(...args); } finally { into.push(performance.now() - t0); } };
  };
  timed('onBeforePatch', filter); timed('broadcastPatch', whole);
  const sum = (list: number[]) => {
    const sorted = list.splice(0).sort((a, b) => a - b); if (!sorted.length) return 'no patches';
    return `${(sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(2)} / ${sorted[Math.floor(sorted.length * 0.95)].toFixed(2)}`;
  };
  return () => ({ filter: sum(filter), whole: sum(whole) });
}
/** Counts every frame on the socket, before the SDK decodes it. */
function meter(room: any) {
  let bytes = 0;
  room.connection.transport.ws.addEventListener('message', (e: { data: ArrayBuffer }) => { bytes += e.data.byteLength; });
  return () => { const n = bytes; bytes = 0; return n; };
}

try {
  const away = await join({ token: (await player({ map: 'cave', x: 800, y: 620 })).token }); // Hang động
  const near = await join({ token: (await player()).token }); // Sương Khẩu, among the walkers
  const awayBytes = meter(away), nearBytes = meter(near);
  const walkers: any[] = [];
  let tick = 0;
  const walk = setInterval(() => { // back and forth, never faster than the server allows
    tick++;
    walkers.forEach((r, i) => r.send('move', { x: 2200 + Math.abs(tick % 40 - 20) * 10 + i % 5, y: 986 + (i % 7) * 10 }));
  }, 100);
  console.log('walkers | other map | same map (KB/s per client)');
  for (const n of CROWDS) {
    while (walkers.length < n) walkers.push(await join({ token: (await player()).token }));
    await sleep(1500);
    awayBytes(); nearBytes();
    await sleep(SECONDS * 1000);
    const rate = (b: number) => (b / SECONDS / 1000).toFixed(2);
    console.log(`${n} | ${rate(awayBytes())} | ${rate(nearBytes())}`);
  }
  clearInterval(walk);
  if (SPREAD) {
    while (walkers.length < SPREAD) walkers.push(await join({ token: (await player()).token }));
    const world = matchMaker.getLocalRoomById(near.roomId) as any, columns = Math.ceil(Math.sqrt(SPREAD * 4400 / 2500)), rows = Math.ceil(SPREAD / columns);
    const crowd = walkers.slice(0, SPREAD), homes = crowd.map((r, i) => {
      const home = { x: Math.round(4400 * (i % columns + 0.5) / columns), y: Math.round(2500 * (Math.floor(i / columns) + 0.5) / rows) }, p = world.state.players.get(r.sessionId);
      Object.assign(p, { map: 'village', ...home, maxHp: 1e6, hp: 1e6 }); // nobody falls and wakes up in the square
      return home;
    });
    const meters = crowd.map(meter), patches = patchTimer(near.roomId);
    let step = 0;
    // Set on the server, so that no house or river stops anybody and every build is given the same steps.
    const stroll = setInterval(() => {
      step++;
      crowd.forEach((r, i) => { const p = world.state.players.get(r.sessionId); if (p) p.x = homes[i].x + Math.abs((step + i) % 20 - 10) * 20 - 100; });
    }, 100);
    await sleep(1500);
    for (const read of meters) read();
    nearBytes(); patches();
    await sleep(SECONDS * 1000);
    const got = meters.map(read => read() / SECONDS / 1000).sort((a, b) => a - b), time = patches();
    clearInterval(stroll);
    console.log(`\n${SPREAD} people spread over the village (KB/s per client)`);
    console.log('average | least | most | in the square');
    console.log(`${(got.reduce((a, b) => a + b, 0) / got.length).toFixed(2)} | ${got[0].toFixed(2)} | ${got[got.length - 1].toFixed(2)} | ${(nearBytes() / SECONDS / 1000).toFixed(2)}`);
    console.log(`server ms per patch (average / 95%): filter ${time.filter}, filter and encoding ${time.whole}`);
  }
  await close(); process.exit(0);
} catch (e) { console.error(e); await close(); process.exit(1); }
