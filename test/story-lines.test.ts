// Conversations and travel between chapter givers in the shared world.
import { NpcNavigator, nextNpcFor } from '../src/client/npc-nav.ts';
import { VILLAGE_SPAWN } from '../dist-server/map-size.js';
import { canTake } from '../dist-server/passages.js';
import { headFor, walk } from '../dist-server/terrain.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MOODS, SCENES, TALKS, linesFor, sceneOf } from '../src/client/story-lines.ts';
import { LOOKS, lookOfSpeaker } from '../src/client/looks.ts';
import { CHAPTERS, DAO_ANH } from '../dist-server/progression.js';
import { DAO_ANH_NAMES, daoAnhName } from '../dist-server/dao-anh.js';
import { MAPS, NPCS, PORTALS } from '../dist-server/world.js';

const portrait = (face: any, mood: string) => fs.existsSync(new URL(`../src/client/chan-dung/${face}-${mood}.webp`, import.meta.url));
const npc = (id: string) => NPCS.find((n) => n.id === id);

test('every NPC has a sprite and a portrait of the same person', () => {
  for (const { id } of NPCS) {
    assert.ok(LOOKS[id], id);
    assert.ok(portrait(LOOKS[id].face, 'lanh'), LOOKS[id].face);
    const drawnFrom = fs.readFileSync(new URL('../design/chan-dung.py', import.meta.url), 'utf8');
    assert.match(drawnFrom, new RegExp(`'${LOOKS[id].face}':\\s*(dict\\(art=|\\()?'${LOOKS[id].art}'`), `${id}: the portrait is cut from another sprite`);
  }
  assert.equal(new Set(Object.values(LOOKS).map((l) => l.face)).size, NPCS.length, 'two people share a face');
});

test('all 12 Đạo Ảnh and the village cast have six expressions', () => {
  // The person each Đạo Ảnh copies. Two of them are dead by the time of the shared world, so the NPC with that figure has another name.
  const model = { 'Lâm Nghịch': 'npc-vuonglam-end', 'Uyển Nhi': 'uyen-nhi', 'Nam Cung Liệt': 'npc-tudo', 'Điệp Vũ': 'npc-hongdiep', 'Thanh Lôi': 'npc-thanhthuy',
    'Thiên Cơ Tử': 'npc-thienvan', 'Tử Mị Nhi': 'npc-liumi', 'Bạch Kiếm Sinh': 'npc-chudat', 'Tuyết Vũ Dao': 'npc-dieutichtuyet', 'Ảnh Vô Tung': 'npc-dontien',
    'Cự Nham': 'npc-thacsam', 'Kim Giáp Hầu': 'npc-langthienhau' };
  assert.deepEqual(Object.keys(model).sort(), Object.keys(DAO_ANH).sort());
  for (const who of Object.values(model)) assert.match(lookOfSpeaker(who)!.art, /^anim-\w+-down-1$/, `${who} wears the walking figure of the Đạo Ảnh`);
  for (const [id, who] of Object.entries(model)) if (!['uyen-nhi', 'npc-chudat', 'npc-dontien'].includes(who)) assert.equal(npc(who)!.name, daoAnhName(id));
  const faces = Object.values(model).map((who) => lookOfSpeaker(who)?.face);
  assert.equal(faces.length, 12);
  for (const face of [...faces, ...Object.keys(TALKS).map((id) => LOOKS[id].face)])
    for (const mood of MOODS) assert.ok(portrait(face, mood), `${face}-${mood}`);
});

test('each of the 10 chapters has a scene whose speakers exist and whose moods change', () => {
  assert.equal(SCENES.length, 10);
  assert.equal(CHAPTERS.length, SCENES.length);
  for (const [i, scene] of SCENES.entries()) {
    assert.equal(scene.giver, CHAPTERS[i].giver);
    assert.deepEqual(linesFor(scene.giver, 'Chào', i + 1).slice(1), scene.lines);
    assert.ok(npc(scene.giver), scene.giver);
    assert.ok(new Set(scene.lines.map((l) => l.mood)).size >= 3, scene.where);
    for (const l of scene.lines) {
      assert.ok(MOODS.includes(l.mood) && l.text);
      assert.ok(portrait(lookOfSpeaker(l.by ?? scene.giver)!.face, l.mood), `${l.by} ${l.mood}`);
    }
  }
});

test('the chapter scene is told by its giver only, others keep their own words', () => {
  assert.deepEqual(linesFor('npc-truong', 'Chào', 1).slice(1), sceneOf(1)!.lines);
  assert.deepEqual(linesFor('npc-truong', 'Chào', 2).slice(1), TALKS['npc-truong'].more);
  assert.deepEqual(linesFor('npc-tontai', 'Chào', 1), [{ mood: 'lanh', text: 'Chào' }]);
  assert.equal(linesFor('constructor', 'Chào', 7).length, 1);
  assert.equal(linesFor('npc-truong', 'Chào', 1)[0].text, 'Chào');
});

test('no conversation, person or place still carries a name of the old world', () => {
  const places = [...Object.values(MAPS).map((m) => m.name), ...PORTALS.map((p) => p.label)];
  const text = JSON.stringify([SCENES, TALKS, places, NPCS.map((n) => [n.name, n.role, n.dialogue])]).replace(/npc-[\w-]+/g, '');
  const old = [...Object.keys(DAO_ANH_NAMES), 'Sơn Thôn', 'Cửu Tiêu', 'Vực Ngoại', 'Huyết Hải', 'Hỏa Phượng', 'Tuyết Vực', 'Luyện Hồn Tông', 'Thiên Cơ Tinh', 'Tinh Hà',
    'Nhiễm Vân', 'Động Phủ Giới', 'Thượng Giới', 'Đạp Thiên', 'Vương', 'Trương Hổ', 'Chu Như'];
  for (const name of old) assert.ok(!text.includes(name), name);
});

test('the people who died in the main story do not stand in the shared world', () => {
  const dead = ['Khâu Bá', 'Thạch Trấn Nhạc', 'Lạc Kinh Hồng', 'Ách', 'Diêu Quang', 'Hạ Hầu Tranh', 'Tiêu Hoằng', 'Vô Tướng', 'Mặc Thanh Hằng', 'Xích Vẫn'];
  for (const n of NPCS) assert.ok(!dead.includes(n.name), n.name);
});

test('a scene names the map its teller stands on, and the client uses the names of the server', () => {
  const names = fs.readFileSync(new URL('../src/client/main.ts', import.meta.url), 'utf8').match(/const MAP_NAMES[^{]*\{([^}]*)\}/)![1];
  for (const [id, { name }] of Object.entries(MAPS)) if (id !== 'cave') assert.ok(names.includes(`${id}:'${name}'`), id);
  for (const scene of SCENES) assert.equal(scene.where, MAPS[npc(scene.giver)!.map as keyof typeof MAPS].name);
});

test('renaming a Đạo Ảnh changes the screen only: every save key is kept and has one name', () => {
  assert.deepEqual(Object.keys(DAO_ANH_NAMES).sort(), Object.keys(DAO_ANH).sort());
  assert.equal(new Set(Object.values(DAO_ANH_NAMES)).size, 12);
  assert.equal(daoAnhName('constructor'), 'constructor');
});

test('the ten chapter givers are reachable in order through real portals and walkable terrain', () => {
  let map = 'village', pos = { ...VILLAGE_SPAWN };
  const nav = new NpcNavigator();
  for (const [i, chapter] of CHAPTERS.entries()) {
    const target = nextNpcFor({ chapter: i + 1, scenes: SCENES, npcs: NPCS });
    assert.equal(target?.npcId, chapter.giver);
    assert.ok(target && nav.start(target, map, PORTALS).ok, chapter.name);
    for (let tick = 0; ; tick++) {
      assert.ok(tick < 2000, `${chapter.name} stuck at ${map} (${pos.x}, ${pos.y})`);
      const step = nav.step({ map, pos, serverPos: pos, now: tick * 100, npcs: NPCS,
        portals: nav.needsPortals(map) ? PORTALS : [], canTakePortal: canTake });
      if (step.kind === 'arrive') {
        assert.equal(step.npc.id, chapter.giver);
        assert.equal(map, step.npc.map);
        break;
      }
      if (step.kind === 'portal') {
        assert.equal(step.portal.map, map);
        map = step.portal.to;
        pos = { x: step.portal.tx, y: step.portal.ty };
      } else {
        assert.equal(step.kind, 'walk', chapter.name);
        pos = walk(map, pos, headFor(map, pos, step.to), 24);
      }
    }
  }
});
