// dist holds only the loose sprites of src/client/loose-art.ts. A sprite the game asks for that is in no atlas it may use,
// not in git and not on that list would be missing on the map, so everything drawn is looked up here the way texture-store.ts does.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { FASHION } from '../dist-server/fashion-rules.js';
import { SCENERY } from '../dist-server/scenery.js';
import { NEIGHBOURS, VILLAGERS } from '../dist-server/village-life.js';
import { DUNGEON, MONSTERS, NPCS } from '../dist-server/world.js';
import { STORM_BEAST } from '../dist-server/world-events.js';
import { BOSS_FX, HIT_FX, flightArt } from '../src/client/fx.ts';
import { LOOSE_ART, LOOSE_FOLDERS } from '../src/client/loose-art.ts';
import { MOUNT_ART, npcArt } from '../src/client/looks.ts';
import { monsterTexKey } from '../src/client/monster-tex.ts';
import { REGIONS, atlasOfMap, regionArt } from '../src/client/region.ts';
import { HELD } from '../src/client/wardrobe.ts';

const client = new URL('../src/client/', import.meta.url), read = (f: string) => fs.readFileSync(new URL(f, client), 'utf8');
const atlases: Record<string, { frames: object }> = JSON.parse(read('atlas/atlas.json'));
const maps = new Set(['village', 'nongtrai', 'bicanh', ...Object.keys(REGIONS)]);
const inGit = new Set(['son-thon', 'quai', 'nen', 'chieu', 'lop', 'trang-suc'].flatMap((dir) => fs.readdirSync(new URL(dir, client), { recursive: true, encoding: 'utf8' })
  .map((f) => `${dir}/${f.replaceAll('\\', '/')}`.replace(/^(son-thon|quai)\/|\.\w+$/g, ''))));
const drawnByCode = new Set([...read('main.ts').match(/PROCEDURAL_ONLY = new Set\(\[(.*?)\]/)![1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
const holds = (group: string, key: string) => Object.hasOwn(atlases[group].frames, key);
const shared = (key: string) => Object.keys(atlases).some((g) => !maps.has(g) && holds(g, key));

const asked = new Map<string, string>(); // loose sprite -> who asks for it
/** `map`: where it is drawn. None: on a page, which has no atlas. */
function need(key: string, who: string, map?: string) {
  if (key.startsWith('farm/') || drawnByCode.has(key) || inGit.has(key) || map && (shared(key) || holds(atlasOfMap(map), key))) return;
  asked.set(key, who);
}
for (const m of [...MONSTERS, STORM_BEAST]) need(monsterTexKey(m), m.name, m.map);
for (const m of [...DUNGEON.monsters, { name: 'Tháp Linh tầng 1', boss: true }]) need(monsterTexKey(m), m.name, 'bicanh:1');
for (const n of NPCS) need(npcArt(n), n.name, n.map);
for (const p of [...NEIGHBOURS, ...VILLAGERS]) need(p.art, p.id, 'village');
for (const [map, things] of Object.entries(SCENERY)) for (const [key] of things) need(map === 'village' && !key.includes('/') ? `village/${key}` : key, `scenery of ${map}`, map);
for (const theme of Object.keys(REGIONS)) for (const key of regionArt(theme)) need(key, theme, theme);
for (const map of maps) for (const key of [BOSS_FX, ...Object.keys(HIT_FX).map(flightArt), ...Object.values(HIT_FX).flatMap((x) => Object.values(x)), ...Object.values(MOUNT_ART)]) need(key, 'a fight', map);
for (const art of [...Object.values(FASHION).map((x) => x.art), ...Object.values(HELD).map((x) => x.art), ...Object.values(MOUNT_ART)]) if (art) need(art, 'the wardrobe');
// Names written into the code. A tile or another thing of one region is asked for only there.
const code = fs.readdirSync(client).filter((f) => f.endsWith('.ts')).map(read).join('\n');
const written = [...code.matchAll(/(?:(?:lazyImg|applyTexture)\([^'`\n]*, |ensureTexture\()'([a-z][\w/-]*)'/g)].map((m) => m[1]);
for (const key of written) if (![...maps].some((map) => holds(map, key))) need(key, 'the code', 'village');
for (let i = 3; i < 7; i++) need(`critfx-${i}`, 'rageMode()', 'village');
for (let i = 0; i < 4; i++) need(`rage-face-${i}`, 'rageMode()', 'village');
const pages = ['index.html', 'admin.html', 'donate.html', 'src/client/hud.css', 'src/client/admin/admin.css', 'src/client/donate/donate.css'].map((f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n') + code;
const linked = [...pages.matchAll(/assets\/([\w-]+)([\w/-]*)\.(png|webp|jpg)/g)];
for (const [, name, rest] of linked) if (!rest) need(name, 'a page');

test('the list names every loose sprite the game asks for, and no other', () => {
  assert.ok(written.length > 20 && linked.length > 5, 'the patterns no longer find the names in the code');
  assert.deepEqual([...asked].filter(([key]) => !LOOSE_ART.has(key)), [], 'would be missing in dist: add it to src/client/loose-art.ts');
  assert.deepEqual([...LOOSE_ART].filter((key) => !asked.has(key)), [], 'nothing asks for it any more');
});

test('every sprite on the list is in the asset release, and pages link only to folders that are served', () => {
  for (const key of LOOSE_ART) assert.ok(fs.existsSync(new URL(`../public/assets/${key}.png`, import.meta.url)), key);
  for (const [link, folder, rest] of linked) if (rest) assert.ok(LOOSE_FOLDERS.has(folder), link);
});
