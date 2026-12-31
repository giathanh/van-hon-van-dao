// How many bytes per second one client receives while others walk about on another map, and on its own map.
// Run: pnpm run build:server && node test/bandwidth.ts        (WALKERS=20,60 changes the crowds)
// To compare with another commit, build that one elsewhere inside the repo and point TEST_DIST at its folder.
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const CROWDS = (process.env.WALKERS || '0,20,60').split(',').map(Number);
const SECONDS = Number(process.env.SECONDS || 8);
const { player, ws, close } = await boot();

async function join(options: object) {
  const room: any = await new Client(ws).joinOrCreate('world', options);
  room.onMessage('*', () => {});
  await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
  return room;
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
  await close(); process.exit(0);
} catch (e) { console.error(e); await close(); process.exit(1); }
