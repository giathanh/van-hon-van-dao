// Which monster drops which grade of gear, and how often (issue #217). Rolled on the server only; GET /extras/equipment/drops shows the players the same table.
import { DUNGEON, MAPS, MONSTERS } from './world.js';
import { DROP_GEAR, GRADES } from './shop-rules.js';
import { REALMS, realmOfLevel } from './stats.js';
import { WORLD_BOSS } from './world-boss.js';

/** Sơn Thôn and the sect are for beginners, whose gear the shop sells. */
const MAP_GRADE: Record<string, string> = {
  battlefield: 'Thiên phẩm', sea: 'Thiên phẩm', chutuoc: 'Bảo Khí', tuyetvuc: 'Bảo Khí', thienvan: 'Linh Bảo',
  lathien: 'Thánh Khí', dongphugioi: 'Thần Khí', tiencuong: 'Thần Khí', dapthien: 'Đạo Khí',
};
/** Percent for one kill. Common monsters come back five times as fast as bosses, so they drop less. `chief` is the strongest monster of a map;
 *  the secret realm opens once in ten minutes, the world boss comes three times a day and always leaves a piece. */
const CHANCE = { common: 0.5, boss: 2, chief: 5, dungeon: 20, world: 100 };

/** `levels` (first and last) only for a monster whose level changes: the guard of the secret realm has one row for each grade. */
export type DropSource = { monster: string; place: string; grade: string; chance: number; levels?: [number, number] };
const chiefLevel = (map: string) => Math.max(...MONSTERS.filter((m) => m.map === map).map((m) => m.level));
const species = new Map(MONSTERS.filter((m) => Object.hasOwn(MAP_GRADE, m.map)).map((m) => [m.name, m]));
/** The secret realm never drops better than a map with monsters of the same level: where two maps share a level, the lower grade counts.
 *  Otherwise a strong player could take a weak one along to get strong gear from easy monsters. */
const dungeonGrades = () => {
  const guard = DUNGEON.monsters.find((m) => m.boss)!.name, rows: (DropSource & { levels: [number, number] })[] = [];
  for (let level = 1; level <= REALMS.length; level++) {
    const ranks = MONSTERS.filter((m) => m.level === level).map((m) => GRADES.indexOf(MAP_GRADE[m.map]));
    const grade = GRADES[Math.min(...ranks)], last = rows.at(-1); // undefined on a level without monsters or on the maps for beginners
    if (!grade) continue;
    if (last?.grade === grade) last.levels[1] = level;
    else rows.push({ monster: guard, place: '', grade, chance: CHANCE.dungeon, levels: [level, level] });
  }
  return rows.map((r) => ({ ...r, place: `Bí cảnh cấp ${r.levels.join('–')}` }));
};
export const DROP_SOURCES: DropSource[] = [
  ...Array.from(species.values(), (m) => ({
    monster: m.name, place: MAPS[m.map as keyof typeof MAPS].name, grade: MAP_GRADE[m.map],
    chance: m.level === chiefLevel(m.map) ? CHANCE.chief : m.boss ? CHANCE.boss : CHANCE.common })),
  ...dungeonGrades(),
  { monster: WORLD_BOSS.name, place: `Boss thế giới, ${MAPS.sea.name}`, grade: 'Thần Khí', chance: CHANCE.world },
];
const sourceOf = (monster: { name: string; level: number }) =>
  DROP_SOURCES.find((s) => s.monster === monster.name && (!s.levels || (monster.level >= s.levels[0] && monster.level <= s.levels[1])));

/** What waits in a secret realm of this level, told before anybody enters. */
export function dungeonNote(level: number): string {
  const drop = DROP_SOURCES.find((s) => s.levels && level >= s.levels[0] && level <= s.levels[1]);
  return `quái cấp ${level} (${realmOfLevel(level)}), ${drop ? `${drop.monster} có ${drop.chance}% rơi đồ ${drop.grade}` : 'chưa rơi trang bị'}`;
}

/** Percent for one kill, 0 for a monster that drops nothing. */
export const dropChance = (monster: { name: string; level: number }) => sourceOf(monster)?.chance ?? 0;

/** The piece one dead monster leaves, or undefined. One roll per monster however many fought it.
 *  `crowd` is how many people a secret realm was opened for: the health and the reward grow with it, so the chance does too. */
export function rollDrop(monster: { name: string; level: number }, crowd = 1, random: () => number = Math.random): string | undefined {
  const source = sourceOf(monster);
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
