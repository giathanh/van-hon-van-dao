// node design/v4-missing.ts after fetching the pinned public/assets.
// Static placements only. Seasonal visitors and effects need an in-game pass.
import { readFileSync, existsSync } from 'node:fs';
import { SCENERY } from '../src/server/scenery.ts';
import { NPCS, MONSTERS } from '../src/server/world.ts';
import { npcArt } from '../src/client/looks.ts';
import { monsterTexKey } from '../src/client/monster-tex.ts';
import { filesOf, mapFile } from '../src/client/v4-preview.ts';

const dir = new URL('../public/assets/v4/', import.meta.url);
const listed = new Set<string>(JSON.parse(readFileSync(new URL('files.json', dir), 'utf8')));
for (const map of ['village', 'sect']) {
  const keys = ['portal', ...SCENERY[map].map(([key]) => key),
    ...NPCS.filter(n => n.map === map).map(npcArt)];
  const files = new Set(keys.map(mapFile).filter((s): s is string => !!s));
  for (const mob of MONSTERS.filter(m => m.map === map)) {
    for (const file of filesOf(monsterTexKey(mob))) files.add(file);
  }
  const missing = [...files].filter(f => !listed.has(f + '.webp') || !existsSync(new URL(f + '.webp', dir))).sort();
  console.log('### ' + map + ' (' + missing.length + '/' + files.size + ' còn thiếu)\n');
  console.log(missing.map(f => '- ' + f + '.webp').join('\n') + '\n');
}
