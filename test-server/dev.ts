// Test server only: the Dockerfile copies this into src/server of the image. The game never contains it.
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { devRoom } from './WorldRoom.js';
import { GameError, onlineCharacters } from './character.js';
import { pool } from './db.js';
import { worldClock } from './clock.js';
import { hourAt, midnightOf, DAY_MS, HOUR_MS } from './world-clock.js';
import { SPELL_MS, WEATHER_NAMES, weatherAt } from './weather.js';
import { MAPS, PORTALS } from './world.js';
import { canStand, nearestGround } from './terrain.js';
import type { CampSpecies, MonsterCamp } from './world.js';
import { mapSize } from './map-size.js';
import { baseMap } from './farm-rules.js';
import { REALMS } from './stats.js';
import { SKILLS, dungeonHp } from './rules.js';

const KEY = process.env.TEST_KEY || '', COOKIE = 'vhk_test_key';
const hash = (s: string) => crypto.createHash('sha256').update(s).digest();
const isKey = (given: unknown) => typeof given === 'string' && crypto.timingSafeEqual(hash(given), hash(KEY));
const hasCookie = (cookies: string) => {
  const saved = cookies.split('; ').find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  return saved !== undefined && isKey(decodeURIComponent(saved));
};
/** Colyseus answers /matchmake before Express sees it, so the room checks the same cookie. */
export const admits = (headers: Headers) => !KEY || hasCookie(headers.get('cookie') ?? '');
/** With TEST_KEY set, open /?key=… once: a cookie remembers it. A cookie because the game already uses the Authorization header. */
export function gate(req: Request, res: Response, next: NextFunction) {
  if (!KEY || req.path === '/health') { next(); return; }
  if (isKey(req.query.key)) {
    res.cookie(COOKIE, KEY, { httpOnly: true, sameSite: 'lax' });
    if (req.path === '/') { res.redirect('/'); return; } // keeps the key out of the address bar
    next(); return;
  }
  if (hasCookie(req.headers.cookie ?? '')) { next(); return; }
  res.status(401).type('text').send('Test server: open /?key=<TEST_KEY> first');
}

const oneOf = (list: string[], v: string, label: string) => { if (!list.includes(v)) throw new GameError(`${label}: ${list.join(', ')}`); return v; };
/** Jumps to any state worth looking at. Without parameters it lists who is online and every value it accepts. */
export async function dev(req: Request, res: Response) {
  const q = req.query as Record<string, string>, room = devRoom.it;
  const online: [string, any][] = room ? [...room.state.players.entries()] : [];
  const found = online.find(([, p]) => p.name === q.name);
  if (q.name && !found) throw new GameError(`${q.name} is not in the world. Online: ${online.map(([, p]) => p.name).join(', ')}`, 404);
  if (found) {
    const [sid, p] = found, id: string | undefined = room.characterIds.get(sid);
    if (q.realm || q.layer || q.weapon) {
      if (!id) throw new GameError('Log in with a character first');
      const realm = q.realm ? oneOf(REALMS, q.realm, 'realm') : p.realm, layer = Math.max(1, Math.min(15, Number(q.layer) || 1));
      const weapon = q.weapon ? oneOf(Object.keys(SKILLS), q.weapon, 'weapon') : p.weapon;
      await onlineCharacters.get(id)!.flush();
      if (q.realm || q.layer) {
        // Cultivation follows the layer, otherwise the room levels up again at once.
        const cultivation = realm === REALMS[0] ? (layer - 1) * 120 : 999_999;
        await pool.query('update characters set realm=$1,layer=$2,cultivation=$3 where id=$4', [realm, layer, cultivation, id]);
        p.realm = realm; p.layer = layer; p.cultivation = cultivation;
        room.sessions.savedBase.set(sid, { spiritStones: p.spiritStones, cultivation });
      }
      await pool.query('update characters set weapon=$1 where id=$2', [weapon, id]); p.weapon = weapon;
      await onlineCharacters.get(id)!.reload(); p.hp = p.maxHp; p.mp = p.maxMp;
    }
    if (q.map) {
      oneOf(Object.keys(MAPS), q.map, 'map');
      const door = PORTALS.find(g => g.to === q.map);
      p.map = q.map === 'nongtrai' ? `nongtrai:${id ?? sid}` : q.map; p.x = door?.tx ?? 800; p.y = door?.ty ?? 620;
    }
    if (q.map || q.x || q.y) Object.assign(p, nearestGround(p.map, { x: Number(q.x) || p.x, y: Number(q.y) || p.y }));
    if (q.camp) demoCamps(room, p, oneOf(DEMO_CAMPS, q.camp, 'camp')); // after map, x and y: it goes where the player now is
    if (q.god) p.god = q.god !== '0';
    if (q.hp) { p.hp = Math.max(0, Math.min(p.maxHp, Number(q.hp) || 0)); if (!p.hp) { const god = p.god; p.god = false; room.defeat(sid, p); p.god = god; } }
  }
  if (q.hour || q.weather) {
    const now = worldClock.now(), hour = q.hour ? Number(q.hour) : hourAt(now), map = baseMap(q.map || found?.[1].map || 'village');
    if (!(hour >= 0 && hour < 24)) throw new GameError('hour: 0-24');
    if (q.weather) oneOf(Object.keys(WEATHER_NAMES), q.weather, 'weather');
    // Weather is a pure function of place and time, so look for the next day that has it at this hour.
    const from = midnightOf(now) + hour * HOUR_MS;
    let at: number | undefined;
    for (let day = 0; day < 400 && at === undefined; day++) {
      const t = from + day * DAY_MS;
      if (!q.weather || weatherAt(map, t) === q.weather) at = q.weather ? Math.floor(t / SPELL_MS) * SPELL_MS + 1000 : t;
    }
    if (at === undefined) throw new GameError(`${map} never has ${q.weather}`);
    const start = at, boot = Date.now();
    worldClock.now = (real = Date.now()) => start + real - boot;
    if (room) { room.state.time = worldClock.now(); room.walkNpcs(); }
  }
  res.json({
    hour: +hourAt(worldClock.now()).toFixed(2),
    players: online.map(([, p]) => ({ name: p.name, map: p.map, x: Math.round(p.x), y: Math.round(p.y), realm: p.realm, layer: p.layer, weapon: p.weapon, hp: p.hp, maxHp: p.maxHp, god: p.god !== false, weather: weatherAt(p.map, worldClock.now()) })),
    params: { name: 'character name', map: Object.keys(MAPS), x: 'px', y: 'px', realm: REALMS, layer: '1-15', weapon: Object.keys(SKILLS), hp: '0 = die', god: '0|1', camp: DEMO_CAMPS, hour: '0-24', weather: Object.keys(WEATHER_NAMES) },
  });
}

// Camps with every tier and role next to a player (/dev?name=…&camp=1). They are on no map of the game.
const SPECIES = ['Linh Hồ', 'Tuyết Lang', 'Sương Ưng', 'Thiết Bối Hùng'];
type Make = (name: number, tier: CampSpecies['tier'], role: CampSpecies['role']) => CampSpecies;
/** One hunter keeps four monsters in a camp, so each shows its first four. */
const DEMOS: Record<string, (make: Make) => [CampSpecies, ...CampSpecies[]]> = {
  tiers: make => [make(1, 'boss', 'melee'), make(1, 'chieftain', 'melee'), make(1, 'elite', 'melee'), make(1, 'normal', 'melee')],
  pack: make => [make(0, 'normal', 'support'), make(1, 'normal', 'swarm'), make(1, 'normal', 'swarm'), make(1, 'normal', 'swarm')],
  mixed: make => [make(3, 'normal', 'armoured'), make(2, 'normal', 'ranged'), make(0, 'normal', 'lurker'), make(0, 'normal', 'melee')],
};
const DEMO_CAMPS = ['1', '0', ...Object.keys(DEMOS)];
let placed: string[] = [], round = 0;

/** `which`: one demo, 1 for all of them, 0 to take them away. Gives back what stands where. */
function demoCamps(room: any, p: { map: string; x: number; y: number; realm: string }, which: string) {
  for (const id of placed) for (const mob of room.camps.remove(id)) { room.monsterDamage.delete(mob.id); mob.alive = false; room.state.monsters.delete(mob.id); }
  placed = [];
  if (which === '0') return;
  round++; // never the id of a camp just taken away: it would go and come within one patch
  const level = Math.max(1, REALMS.indexOf(p.realm) + 1), names = which === '1' ? Object.keys(DEMOS) : [which], { width, height } = mapSize(p.map);
  names.forEach((name, i) => {
    // Round the player, turned towards the middle of the map so that a camp is not cut off by its edge.
    const middle = Math.atan2(height / 2 - p.y, width / 2 - p.x), angles = Array.from({ length: 12 }, (_, k) => middle + (i - (names.length - 1) / 2) * 1.3 + Math.ceil(k / 2) * (k % 2 ? 0.25 : -0.25));
    const spots = angles.map(a => ({ x: p.x + Math.cos(a) * 420, y: p.y + Math.sin(a) * 420 }));
    const at = nearestGround(p.map, spots.find(s => s.x > 200 && s.y > 200 && s.x < width - 200 && s.y < height - 200 && canStand(p.map, s)) ?? spots[0]);
    const camp: MonsterCamp = { id: `demo-${round}-${name}`, map: p.map, ...at, radius: 190, count: 5,
      species: DEMOS[name]((kind, tier, role) => ({ name: SPECIES[kind], level, maxHp: dungeonHp(level, false), tier, role })) };
    room.camps.add(camp); placed.push(camp.id);
  });
  room.fillCamps();
}
