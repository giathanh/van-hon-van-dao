// Which monster drops which grade of gear, and how often (issue #217). Rolled on the server only; GET /extras/equipment/drops shows the players the same table.
import { DUNGEON, MAPS, MONSTERS } from './world.js';
import { DROP_GEAR } from './shop-rules.js';
import { WORLD_BOSS } from './world-boss.js';

/** Sơn Thôn and the sect are for beginners, whose gear the shop sells. */
const MAP_GRADE: Record<string, string> = {
  battlefield: 'Thiên phẩm', sea: 'Thiên phẩm', chutuoc: 'Bảo Khí', tuyetvuc: 'Bảo Khí', thienvan: 'Linh Bảo',
  lathien: 'Thánh Khí', dongphugioi: 'Thần Khí', tiencuong: 'Thần Khí', dapthien: 'Đạo Khí',
};
/** Percent for one kill. Common monsters come back five times as fast as bosses, so they drop less. `chief` is the strongest monster of a map;
 *  the secret realm opens once in ten minutes, the world boss comes three times a day and always leaves a piece. */
const CHANCE = { common: 0.5, boss: 2, chief: 5, dungeon: 20, world: 100 };

export type DropSource = { monster: string; place: string; grade: string; chance: number };
const chiefLevel = (map: string) => Math.max(...MONSTERS.filter((m) => m.map === map).map((m) => m.level));
const species = new Map(MONSTERS.filter((m) => Object.hasOwn(MAP_GRADE, m.map)).map((m) => [m.name, m]));
export const DROP_SOURCES: DropSource[] = [
  ...Array.from(species.values(), (m) => ({
    monster: m.name, place: MAPS[m.map as keyof typeof MAPS].name, grade: MAP_GRADE[m.map],
    chance: m.level === chiefLevel(m.map) ? CHANCE.chief : m.boss ? CHANCE.boss : CHANCE.common })),
  { monster: DUNGEON.monsters.reduce((a, b) => (b.level > a.level ? b : a)).name, place: 'Bí cảnh', grade: 'Linh Bảo', chance: CHANCE.dungeon },
  { monster: WORLD_BOSS.name, place: `Boss thế giới, ${MAPS.sea.name}`, grade: 'Thần Khí', chance: CHANCE.world },
];
const BY_MONSTER = new Map(DROP_SOURCES.map((s) => [s.monster, s]));

/** The piece one dead monster leaves, or undefined. One roll per monster however many fought it.
 *  `crowd` is how many people a secret realm was opened for: the health and the reward grow with it, so the chance does too. */
export function rollDrop(monster: string, crowd = 1, random: () => number = Math.random): string | undefined {
  const source = BY_MONSTER.get(monster);
  if (!source || random() * 100 >= source.chance * crowd) return undefined;
  const pieces = Object.values(DROP_GEAR).filter((x) => x.grade === source.grade);
  return pieces[Math.floor(random() * pieces.length)].name;
}
/** Index of the one who gets it: the chance is the share of the damage. */
export function pickByWeight(weights: number[], random: () => number = Math.random): number {
  let at = random() * weights.reduce((a, b) => a + b, 0);
  const i = weights.findIndex((w) => (at -= w) < 0);
  return i < 0 ? weights.length - 1 : i;
}
