// Every card of the Đạo Ảnh and mount tabs shows a picture (issue #139): a new name without one fails here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DAO_ANH_NAMES } from '../dist-server/dao-anh.js';
import { LOOKS, MOUNT_ART, WING_ICONS, daoAnhFace } from '../src/client/looks.ts';

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const has = (path: string) => existsSync(new URL(`../src/client/${path}`, import.meta.url));

test('all 12 Đạo Ảnh have the portrait of the same person', () => {
  const ids = Object.keys(DAO_ANH_NAMES);
  assert.equal(ids.length, 12);
  for (const id of ids) assert.ok(has(`chan-dung/${daoAnhFace(id)}-lanh.webp`), id);
  // An NPC drawn with the walking frames of a Đạo Ảnh is that person, so both must have one face.
  const forms = Object.fromEntries([...read('client/main.ts').matchAll(/name:'([^']+)', anim:'(\w+)'/g)].map(([, name, anim]) => [`anim-${anim}-down-1`, name]));
  assert.equal(Object.keys(forms).length, 12);
  const both = Object.values(LOOKS).filter(({ art }) => forms[art]);
  assert.ok(both.length >= 10);
  for (const { art, face } of both) assert.equal(daoAnhFace(forms[art]), face, art);
});

test('every mount and pair of wings on sale has a picture', () => {
  const extras = read('server/extras.ts');
  const sold = (table: string) => [...extras.match(new RegExp(`const ${table}: [^{]*\\{([^}]*)\\}`))![1].matchAll(/'([^']+)':/g)].map(m => m[1]);
  assert.deepEqual(sold('MOUNTS'), Object.keys(MOUNT_ART));
  assert.deepEqual(sold('WINGS'), Object.keys(WING_ICONS));
  for (const art of Object.values(MOUNT_ART)) assert.ok(has(`quai/${art}.png`), art);
  for (const icon of Object.values(WING_ICONS)) assert.ok(has(`icon/${icon}.webp`), icon);
});
