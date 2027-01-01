// pnpm run build:server && node design/v4-missing.ts [--check] [--extras]
import { readFileSync, existsSync } from 'node:fs';
import { SCENERY } from '../src/server/scenery.ts';
import { NPCS, MONSTERS } from '../src/server/world.ts';
import { NEIGHBOURS, VILLAGERS } from '../dist-server/village-life.js';
import { APPEARANCE } from '../src/server/appearance.ts';
import { BOAT, CRANES } from '../src/client/village-art.ts';
import { MOUNT_ART, MOUNT_MOTION, npcArt } from '../src/client/looks.ts';
import { monsterTexKey } from '../src/client/monster-tex.ts';
import { filesOf, mapFile } from '../src/client/v4-preview.ts';
import { requiredFrames } from './v4-frames.ts';

const dir = new URL('../public/assets/v4/', import.meta.url);
const listed = new Set<string>(JSON.parse(readFileSync(new URL('files.json', dir), 'utf8')));
const present = (file: string) => listed.has(file) && existsSync(new URL(file, dir));
function report(label: string, keys: string[]) {
  const files = new Set(keys.map(key => key + '.webp'));
  const missing = [...files].filter(f => !present(f)).sort();
  console.log('### ' + label + ' (' + missing.length + '/' + files.size + ' còn thiếu)\n');
  if (missing.length) {
    console.log(missing.map(f => '- ' + f).join('\n') + '\n');
    if (process.argv.includes('--check')) process.exitCode = 1;
  }
}
for (const map of ['village', 'sect']) {
  const keys = ['portal', ...SCENERY[map].map(([key]) => key),
    ...NPCS.filter(n => n.map === map).map(npcArt)];
  if (map === 'village') keys.push(BOAT, ...CRANES, ...[...NEIGHBOURS, ...VILLAGERS].map(p => p.art));
  else keys.push('nen/sect');
  const files = keys.map(mapFile).filter((s): s is string => !!s);
  for (const mob of MONSTERS.filter(m => m.map === map)) {
    // v4File picks a numbered clip before the single pose, including for idle.
    for (const pose of filesOf(monsterTexKey(mob))) files.push(...requiredFrames(pose, listed, 0));
  }
  report(map, files);
}
// Count both default players once across maps. Optional cosmetics have their own release checks.
const players = ['char', 'charf'];
report('Nhân vật mặc định', players.flatMap(filesOf));
if (process.argv.includes('--extras')) {
  report('Thú cưỡi', Object.values(MOUNT_ART).map(art => mapFile(art)!));
  const motion = Object.values(MOUNT_ART).flatMap(art => {
    const flying = MOUNT_MOTION[art].hover > 0;
    return requiredFrames('map/' + art + (flying ? '-fly' : '-run'), listed, 2);
  });
  report('Chuyển động thú cưỡi', motion);
  const cast = (set: string) => Array.from({ length: 4 }, (_, i) => set + '/cast-' + i);
  report('Thi pháp', players.flatMap(cast));
  const variants: string[] = [];
  for (const base of players) for (const hair of APPEARANCE.hair) for (const face of APPEARANCE.face) for (const robe of APPEARANCE.robe) {
    if (hair === APPEARANCE.hair[0] && face === APPEARANCE.face[0] && robe === APPEARANCE.robe[0]) continue;
    const set = 'appearance/' + base + '/' + [hair, face, robe].join('-');
    variants.push(...filesOf(set), ...cast(set));
  }
  report('Diện mạo khác', variants);
}
