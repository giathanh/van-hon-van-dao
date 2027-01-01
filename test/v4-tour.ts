// WORLD_CLOCK=2026-12-24T12:00 node test/ui-shots.ts pc phone --rich --scene test/v4-tour.ts
// Repeat at 23:00 with another --out directory. Use the server's positions to cover both maps.
import type { Stage } from './ui-shots.ts';
import { sleep, waitFor } from './helpers.ts';
import { NPCS } from '../dist-server/world.js';

export default async function tour({ me, run, shot }: Stage) {
  for (const map of ['village', 'sect']) {
    const places = NPCS.filter(n => n.map === map && n.id !== 'npc-laonong');
    for (const [i, npc] of places.entries()) {
      Object.assign(me, { map, x: npc.x, y: npc.y + 50 });
      await sleep(i === 0 ? 2500 : 650);
      await waitFor(() => run("document.getElementById('loading')?.hidden"), map, 15000);
      await shot(map + '-' + npc.id);
    }
  }
}
