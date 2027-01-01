import { defendedHp } from './defense-rules.js';
// Rules of the trial tower (issue #242), shared by server and client: no imports besides other pure modules.
import { REALMS } from './stats.js';

export const TOWER_REALM = REALMS[REALMS.length - 1];
export const TOWER_TOP = 100;
export const TOWER_TIME_MS = 90_000; // per floor, so that every floor asks for damage and not only for patience
export const TOWER_PRIZE_RANKS = 3; // places of a finished season that earn the season reward
export const TOWER_PRIZE_ITEM = 'quang-thapchu';

/** The one guardian of a floor. Health sets how far a build can climb in TOWER_TIME_MS, `hit` how much it must dodge and heal. */
export const guardian = (floor: number) => ({ hp: defendedHp(Math.round(40_000 * 1.08 ** (floor - 1)), { name: '', level: floor, boss: true }), hit: 30 + 12 * floor });
export const isTower = (map: string) => map.startsWith('bicanh:thap-');
/** A season is one month of Vietnam time; `day` is periodStamps().daily. */
export const seasonOf = (day: string) => day.slice(0, 7);
export const seasonName = (season: string) => `tháng ${season.slice(5)}/${season.slice(0, 4)}`;

const TITLES: [floor: number, title: string][] = [[30, 'Tháp Đỉnh Tôn Giả'], [20, 'Trấn Tháp Chân Nhân'], [10, 'Phá Tháp Tu Sĩ'], [5, 'Đăng Tháp Giả']];
/** The tower title of a record, '' below the first milestone. Shown on the tower boards only: it replaces no worn title and gives no stats. */
export const towerTitle = (floor: number) => TITLES.find(([at]) => floor >= at)?.[1] ?? '';

/** Which floor a request means: `next` is a new record, `best` the record again. 0 when there is no such floor. */
export function floorFor(ask: unknown, best: number): number {
  if (ask === 'next') return best < TOWER_TOP ? best + 1 : 0;
  return ask === 'best' ? best : 0;
}
