// Who is where in Sương Khẩu at any moment: a pure function of the world clock. The server uses it to place the people players can
// talk to, the client to walk them smoothly and to add the nameless villagers. All coordinates are feet on the map (4400x2500).
import { HOUR_MS, hourAt, midnightOf } from './world-clock.js';

/** A figure is drawn 42 px above its feet; Npc.x/y in the room is that middle point. */
const FEET = 42;
const WALK = 46; // px per second
type P = readonly [x: number, y: number];

/** Crossings and doorsteps. People walk along these, not through houses. */
export const PLACES = {
  // North street and shrine
  nhaDanSu: [1407, 528], gieng: [1485, 567], ngaTay: [1530, 586], nhaTruongThon: [1915, 526], ngoNha: [1915, 586],
  ngaBac: [2200, 586], duongMieu: [2886, 586], mieu: [2720, 527],
  // Market street, inn and main square
  congTay: [1145, 1028], choTrai: [1370, 1028], sapTrai: [1460, 984], choGiua: [1615, 1028], tapHoa: [1654, 872],
  quayThuoc: [1525, 1070], sapPhai: [1730, 991], choPhai: [1855, 1028], bangGo: [2080, 1035], dauQuang: [2200, 870], quangTruong: [2200, 1028],
  dongQuang: [2410, 1028], nhaTro: [2410, 952], banDa: [2605, 980], ngoDong: [2886, 1028],
  // Workshops and southern avenue
  loRen: [1423, 1415], phoRen: [1423, 1464], ngaRen: [1855, 1464], namQuang: [2200, 1464],
  ngoDa: [2792, 1464], gocDa: [2792, 1334], banTra: [2700, 1390],
  // The bridge is the only way to the southern bank
  congNam: [2200, 1760], bo: [2270, 1760], boAo: [2355, 1760], cau: [2200, 1940], doRuong: [2200, 2230],
  bienRuong: [2020, 2230], ruongTren: [1620, 2180], ruongGiua: [1700, 2265], ruongDuoi: [1930, 2290],
} satisfies Record<string, P>;
export type Place = keyof typeof PLACES;
const STREETS: Place[][] = [
  ['nhaDanSu', 'gieng', 'ngaTay', 'ngoNha', 'ngaBac', 'duongMieu', 'mieu'], ['ngoNha', 'nhaTruongThon'],
  ['congTay', 'choTrai', 'choGiua', 'choPhai', 'bangGo', 'quangTruong', 'dongQuang', 'ngoDong'],
  ['choTrai', 'sapTrai', 'choGiua', 'sapPhai', 'choPhai'], ['choGiua', 'tapHoa'], ['choGiua', 'quayThuoc'],
  ['nhaTro', 'dongQuang', 'banDa'], ['duongMieu', 'ngoDong'],
  ['loRen', 'phoRen', 'ngaRen', 'namQuang', 'ngoDa', 'gocDa'], ['choPhai', 'ngaRen'], ['ngoDa', 'banTra'],
  ['ngaBac', 'dauQuang', 'quangTruong', 'namQuang', 'congNam', 'cau', 'doRuong'],
  ['congNam', 'bo', 'boAo'], ['doRuong', 'bienRuong', 'ruongDuoi', 'ruongGiua', 'ruongTren'],
];
const ROADS = STREETS.flatMap(street => street.slice(1).map((to, i) => [street[i], to] as const));

/** Houses with a lamp, by their art in village.json. */
export type House = 'building3-13' | 'building3-1' | 'building3-9' | 'building3-2' | 'building3-8';
export const HOUSES: Record<House, { door: Place; chimney: P }> = {
  'building3-13': { door: 'nhaDanSu', chimney: [1308, 334] }, 'building3-1': { door: 'nhaTruongThon', chimney: [1828, 267] }, 'building3-9': { door: 'tapHoa', chimney: [1575, 675] },
  'building3-2': { door: 'nhaTro', chimney: [2528, 753] }, 'building3-8': { door: 'loRen', chimney: [1424, 1151] },
};

/** From `hour` on: strolls between `at`, or stays. `home` is on the doorstep, `in` is indoors and out of sight. */
export type Stop = { hour: number; at: Place[]; doing: 'work' | 'market' | 'rest' | 'home' | 'in' };
export type Person = { id: string; art: string; house: House; day: Stop[] };
const stop = (hour: number, doing: Stop['doing'], ...at: Place[]): Stop => ({ hour, at, doing });

/** People with a name spend the night on their doorstep: a player who logs in at midnight still needs someone to talk to. */
export const NEIGHBOURS: Person[] = [
  { id: 'npc-truong', art: 'npc3-sect-10', house: 'building3-1', day: [
    stop(5.75, 'market', 'choTrai', 'dongQuang'), stop(8, 'work', 'bangGo'), stop(11.5, 'rest', 'gocDa'), stop(13.5, 'work', 'bienRuong', 'doRuong'), stop(16, 'work', 'bangGo'), stop(18, 'home', 'nhaTruongThon')] },
  { id: 'npc-ly', art: 'npc3-sect-12', house: 'building3-13', day: [
    stop(5.5, 'work', 'bienRuong', 'ruongDuoi'), stop(9.5, 'market', 'choGiua', 'choPhai'), stop(11.5, 'rest', 'gieng'), stop(13.5, 'work', 'boAo', 'choPhai'), stop(17.5, 'home', 'nhaDanSu')] },
  { id: 'npc-thuong', art: 'npc3-town-10', house: 'building3-8', day: [
    stop(5.5, 'work', 'loRen'), stop(11.5, 'rest', 'banDa'), stop(13, 'work', 'loRen'), stop(17, 'market', 'choTrai'), stop(18.5, 'home', 'loRen')] },
];
/** Nameless villagers: seen, not spoken to. */
export const VILLAGERS: Person[] = [
  { id: 'nong-phu', art: 'npc-villager2-0', house: 'building3-9', day: [
    stop(5.25, 'work', 'ruongTren', 'ruongGiua'), stop(11.25, 'rest', 'ngaTay'), stop(13.25, 'work', 'ruongGiua', 'ruongDuoi', 'ruongTren'), stop(17.75, 'in', 'tapHoa')] },
  { id: 'ngu-ong', art: 'npc-villager2-1', house: 'building3-2', day: [
    stop(5, 'work', 'boAo'), stop(10, 'market', 'choTrai'), stop(11.5, 'rest', 'banTra'), stop(14.5, 'work', 'bo'), stop(18.25, 'in', 'nhaTro')] },
  { id: 'co-ban-hoa', art: 'npc-villager2-3', house: 'building3-13', day: [
    stop(6, 'market', 'sapTrai', 'sapPhai'), stop(10.5, 'in', 'nhaDanSu'), stop(15.5, 'market', 'choGiua', 'sapPhai'), stop(18.75, 'in', 'nhaDanSu')] },
  { id: 'chu-quan', art: 'npc-villager2-4', house: 'building3-2', day: [
    stop(6.25, 'work', 'nhaTro'), stop(8, 'market', 'choPhai', 'dongQuang'), stop(9.5, 'work', 'nhaTro', 'dongQuang'), stop(20, 'in', 'nhaTro')] },
  { id: 'tho-may', art: 'npc-villager2-6', house: 'building3-9', day: [
    stop(6.5, 'market', 'choGiua', 'tapHoa'), stop(9, 'work', 'tapHoa'), stop(12, 'in', 'tapHoa'), stop(16.25, 'market', 'sapTrai', 'tapHoa'), stop(18.5, 'in', 'tapHoa')] },
  { id: 'tho-san', art: 'npc-villager2-8', house: 'building3-8', day: [
    stop(5.5, 'work', 'congTay', 'ngaRen'), stop(8, 'market', 'congTay', 'choTrai'), stop(10, 'work', 'cau', 'namQuang'), stop(16.5, 'market', 'congTay', 'ngaRen'), stop(18, 'in', 'loRen')] },
  { id: 'cu-gia', art: 'npc-villager2-10', house: 'building3-1', day: [
    stop(6.75, 'rest', 'banDa'), stop(10.5, 'rest', 'ngoDa'), stop(16, 'market', 'banDa', 'ngoDong'), stop(18, 'in', 'nhaTruongThon')] },
  { id: 'be-gai', art: 'npc-villager2-11', house: 'building3-1', day: [
    stop(7, 'rest', 'ngaBac', 'dauQuang'), stop(11.5, 'in', 'nhaTruongThon'), stop(14.5, 'rest', 'quangTruong', 'dauQuang'), stop(18, 'in', 'nhaTruongThon')] },
  { id: 'lang-y', art: 'npc-villager2-13', house: 'building3-13', day: [
    stop(7, 'market', 'quayThuoc'), stop(9, 'work', 'mieu', 'duongMieu'), stop(12, 'in', 'nhaDanSu'), stop(16, 'market', 'quayThuoc'), stop(18.25, 'in', 'nhaDanSu')] },
  { id: 'linh-tuan', art: 'npc-villager2-12', house: 'building3-8', day: [ // sleeps by day, walks the rounds at night
    stop(5.5, 'in', 'loRen'), stop(18.5, 'work', 'dauQuang', 'quangTruong', 'cau', 'ngoDong', 'congTay')] },
];

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const routes = new Map<string, Place[]>();
/** Shortest way along the roads. */
export function route(from: Place, to: Place): Place[] {
  const key = `${from}>${to}`, known = routes.get(key); if (known) return known;
  const far = new Map<Place, number>([[from, 0]]), before = new Map<Place, Place>(), open = new Set<Place>([from]);
  while (open.size) {
    const here = [...open].reduce((a, b) => far.get(b)! < far.get(a)! ? b : a); open.delete(here);
    if (here === to) break;
    for (const [a, b] of ROADS) {
      const next = a === here ? b : b === here ? a : undefined; if (!next) continue;
      const d = far.get(here)! + dist(PLACES[here], PLACES[next]);
      if (d < (far.get(next) ?? Infinity)) { far.set(next, d); before.set(next, here); open.add(next); }
    }
  }
  const way: Place[] = [to]; while (way[0] !== from) { const b = before.get(way[0]); if (!b) throw new Error(`no road ${key}`); way.unshift(b); }
  routes.set(key, way); return way;
}
const length = (way: Place[]) => way.slice(1).reduce((n, p, i) => n + dist(PLACES[way[i]], PLACES[p]), 0);

export type Whereabouts = { x: number; y: number; moving: boolean; way: 1 | -1; doing: Stop['doing']; hidden: boolean };
/** Along `way` after `t` seconds; undefined once arrived. */
function along(way: Place[], t: number): { at: P; way: 1 | -1 } | undefined {
  let left = t * WALK;
  for (let i = 1; i < way.length; i++) {
    const a = PLACES[way[i - 1]], b = PLACES[way[i]], d = dist(a, b);
    if (left < d) return { at: [a[0] + (b[0] - a[0]) * left / d, a[1] + (b[1] - a[1]) * left / d], way: b[0] < a[0] ? -1 : 1 };
    left -= d;
  }
  return undefined;
}
const PAUSE = 14; // seconds at each point of a stroll
/** The tour of a stop, `t` seconds after arriving at its first point. */
function stroll(at: Place[], t: number, seed: number): { at: P; way: 1 | -1; moving: boolean; last: Place } {
  const legs = at.map((p, i) => route(p, at[(i + 1) % at.length])), times = legs.map((l, i) => PAUSE + (seed + i * 5) % 9 + length(l) / WALK);
  let left = at.length < 2 ? 0 : t % times.reduce((a, b) => a + b, 0);
  for (let i = 0; i < at.length; i++) {
    const walk = length(legs[i]) / WALK, wait = times[i] - walk;
    if (left < wait || at.length < 2) return { at: PLACES[at[i]], way: seed % 2 ? 1 : -1, moving: false, last: at[i] };
    if (left < times[i]) { const s = along(legs[i], left - wait)!; return { ...s, moving: true, last: at[(i + 1) % at.length] }; }
    left -= times[i];
  }
  return { at: PLACES[at[0]], way: 1, moving: false, last: at[0] };
}
const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7);

/** The stop a person is at, when it began, and the one before it. */
function stopAt(p: Person, ms: number) {
  const hour = hourAt(ms), day = midnightOf(ms), found = p.day.filter(s => s.hour <= hour).length - 1, i = (found + p.day.length) % p.day.length;
  return { stop: p.day[i], before: p.day[(i + p.day.length - 1) % p.day.length], began: day + (found < 0 ? p.day[i].hour - 24 : p.day[i].hour) * HOUR_MS };
}
/** Everybody sets out from the first point of the stop before, a little late so that a crowd does not start as one. */
function arrival(p: Person, s: { stop: Stop; before: Stop }) {
  const late = seedOf(p.id) % 20, way = route(s.before.at[0], s.stop.at[0]);
  return { late, way, seconds: late + length(way) / WALK };
}
export function whereIs(p: Person, ms: number): Whereabouts {
  const s = stopAt(p, ms), seed = seedOf(p.id), t = (ms - s.began) / 1000, { late, way, seconds } = arrival(p, s);
  if (t < seconds) {
    const walk = t < late ? undefined : along(way, t - late);
    const at = walk?.at ?? PLACES[s.before.at[0]];
    return { x: at[0], y: at[1] - FEET, moving: !!walk, way: walk?.way ?? 1, doing: s.stop.doing, hidden: !walk && s.before.doing === 'in' };
  }
  const now = stroll(s.stop.at, homeward(p, ms, s, t - seconds), seed);
  return { x: now.at[0], y: now.at[1] - FEET, moving: now.moving, way: now.way, doing: s.stop.doing, hidden: s.stop.doing === 'in' };
}
/** The last tour of a stop ends at its first point, where the next walk begins: from then on the person waits there. */
function homeward(p: Person, ms: number, s: { stop: Stop; began: number }, t: number) {
  const at = s.stop.at; if (at.length < 2) return 0;
  const seed = seedOf(p.id), tour = at.reduce((n, a, i) => n + PAUSE + (seed + i * 5) % 9 + length(route(a, at[(i + 1) % at.length])) / WALK, 0);
  const next = p.day[(p.day.indexOf(s.stop) + 1) % p.day.length], hours = (next.hour - s.stop.hour + 24) % 24;
  const stay = hours * 3600 - ((ms - s.began) / 1000 - t);
  return t < Math.floor(stay / tour) * tour ? t : 0;
}
/** Arrived at home, on the doorstep or behind the door. */
export function isHome(p: Person, ms: number) {
  const s = stopAt(p, ms);
  return (s.stop.doing === 'home' || s.stop.doing === 'in') && (ms - s.began) / 1000 >= arrival(p, s).seconds;
}
/** Houses whose people are home. Their lamps burn when it is dark; an empty house stays dark. */
export const housesAwake = (ms: number) => new Set<string>([...NEIGHBOURS, ...VILLAGERS].filter(p => isHome(p, ms)).map(p => p.house));
/** Kitchens smoke around the three meals. */
export const isMealTime = (hour: number) => (hour >= 5 && hour < 7) || (hour >= 10.5 && hour < 12) || (hour >= 17 && hour < 19.5);
/** Where a person of the room stands now, or nothing for those who never leave their place. */
export const placeOf = (npcId: string, ms: number): Whereabouts | undefined => { const p = NEIGHBOURS.find(n => n.id === npcId); return p && whereIs(p, ms); };
