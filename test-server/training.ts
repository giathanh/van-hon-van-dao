// Test server only: patch.ts copies this into src/server of the image. The game never contains it.
// Training dummies, camps with every tier and role, the real cooldowns and spirit cost for whoever measures damage on them, and a trial of skill growth.
// It hooks into the methods of the room instead of replacing its lines, so changes of the combat code rarely reach it.
import { Monster } from './WorldRoom.js';
import { FIELD } from './battlefield.js';
import { GameError } from './character.js';
import { resolveDamage } from './damage-rules.js';
import { mapSize } from './map-size.js';
import { MONSTER_SIGHT, SKILL_STATS, dungeonHp, testLimits } from './rules.js';
import { breakthroughTier, chooseMutation, grownCast, levelCap, skillDef, stageOf, type Growth, type Stage } from './skill-growth-rules.js';
import { REALMS } from './stats.js';
import { canStand, nearestGround, type Point } from './terrain.js';
import type { CampSpecies, MonsterCamp } from './world.js';

const PREFIX = 'dummy-', NAME = 'Bù Nhìn Khôi Lỗi'; // "Khôi Lỗi" gives it a figure that exists, see client/monster-tex.ts
const DUMMY_HP = 5000;
/** Seen from the character: one alone on the right; on the left two next to each other, too far from the first for one blow to reach all three. */
const LAYOUT: Point[] = [{ x: 150, y: 0 }, { x: -170, y: 0 }, { x: -235, y: 0 }];

const isDummy = (id: string) => id.startsWith(PREFIX);
const realFor = new Set<string>(); // character ids (guests: session ids), so a reloaded page keeps its limits
const keyOf = (room: any, sessionId: string): string => room.characterIds.get(sessionId) ?? sessionId;
const growthOf = new Map<string, Growth>(); // same keys; who is not here casts by the rules of the game
let placed = 0; // every dummy gets a new id: an id deleted and set again before the next patch breaks the views

/** Called first in onCreate(), before the room registers its messages. */
export function prepareTraining(room: any) {
  // No reward and no death: the room hands the kill of a scheduled monster to slay() and pays nothing itself.
  let hitDummy = false;
  const scheduled = room.scheduledMonster.bind(room);
  const dummy = { joinFight: () => { hitDummy = true; }, slay: (mob: Monster) => { mob.hp = mob.maxHp; mob.alive = true; }, current: () => undefined };
  room.scheduledMonster = (id: string) => isDummy(id) ? dummy : scheduled(id);
  // It sees nobody, so it neither walks nor strikes.
  const preyOf = room.preyOf.bind(room);
  room.preyOf = (m: Monster) => isDummy(m.id) ? undefined : preyOf(m);

  const castStats = room.castStats.bind(room);
  room.castStats = (p: any, skill: string) => {
    const growth = growthOf.get(keyOf(room, sessionOf(room, p)));
    return growth ? grownCast(p, skill, growth) : castStats(p, skill);
  };

  const onlyDummies = new WeakMap<object, number>(); // player -> lastCombatAt set by a blow on a dummy
  const onMessage = room.onMessage.bind(room);
  room.onMessage = (type: string, ...rest: any[]) => {
    const handle = rest.at(-1);
    if (type !== 'skill' && type !== 'artifact') return onMessage(type, ...rest);
    return onMessage(type, ...rest.slice(0, -1), (client: any, ...args: unknown[]) => {
      const p = room.state.players.get(client.sessionId), fought = p?.lastCombatAt;
      // Nghịch Mệnh Châu pays cultivation after a fight. A dummy is not one.
      const hide = type === 'artifact' && !!p && fought > 0 && onlyDummies.get(p) === fought;
      if (hide) p.lastCombatAt = 0;
      hitDummy = false;
      testLimits.real = realFor.has(keyOf(room, client.sessionId)); // the handlers read the limits before they return
      try { return handle(client, ...args); } finally {
        testLimits.real = false;
        if (hide) p.lastCombatAt = fought;
        if (hitDummy && p) onlyDummies.set(p, p.lastCombatAt);
      }
    });
  };
  room.onMessage('testLimits', (client: any) => tell(room, client.sessionId)); // the page asks when it enters
}

const sessionOf = (room: any, p: any): string => [...room.state.players].find(([, other]: [string, any]) => other === p)?.[0] ?? '';
function tell(room: any, sessionId: string) {
  const client = room.clients.getById(sessionId), key = keyOf(room, sessionId);
  client?.send('testLimits', realFor.has(key)); client?.send('testGrowth', growthOf.get(key) ?? null);
}
function setReal(room: any, sessionId: string, on: boolean) {
  if (on) realFor.add(keyOf(room, sessionId)); else realFor.delete(keyOf(room, sessionId));
  tell(room, sessionId);
}

function removeDummies(room: any, sessionId: string) {
  for (const id of [...room.state.monsters.keys()].filter((id: string) => id.startsWith(`${PREFIX}${keyOf(room, sessionId)}-`))) {
    room.monsterDamage.delete(id); room.state.monsters.delete(id);
  }
}
/** The closest place where all three and the character stand on open ground, and no real monster sees the character: it would
 *  come over, take the blows (a strike goes to the nearest) and pay for them. */
function findPlace(room: any, map: string, at: Point): Point {
  const homes: Point[] = [...room.state.monsters.values()].filter((m: Monster) => m.map === map && !isDummy(m.id)).map((m: any) => ({ x: m.spawnX ?? m.x, y: m.spawnY ?? m.y }));
  for (let far = 0; far <= 1600; far += 40) for (let turn = 0; turn < (far ? 16 : 1); turn++) {
    const a = turn * Math.PI / 8, x = Math.round(at.x + Math.cos(a) * far), y = Math.round(at.y + Math.sin(a) * far);
    if ([{ x: 0, y: 0 }, ...LAYOUT].every(d => canStand(map, { x: x + d.x, y: y + d.y }))
      && homes.every(m => Math.hypot(m.x - x, m.y - y) > MONSTER_SIGHT + 60)) return { x, y };
  }
  throw new GameError('dummies: no open ground without monsters here, add map, x and y of another place');
}
function placeDummies(room: any, sessionId: string, p: any) {
  if (p.map === FIELD) throw new GameError('dummies: not in the battlefield');
  const at = findPlace(room, p.map, p);
  removeDummies(room, sessionId);
  for (const d of LAYOUT) {
    const mob = new Monster();
    Object.assign(mob, { id: `${PREFIX}${keyOf(room, sessionId)}-${++placed}`, name: NAME, map: p.map, channel: p.channel, level: 1, hp: DUMMY_HP, maxHp: DUMMY_HP, x: at.x + d.x, y: at.y + d.y, alive: true });
    room.addMonster(mob);
  }
  p.x = at.x; p.y = at.y; // the same distances every time
  p.hp = p.maxHp; p.mp = p.maxMp; // every measurement starts full
}

const SLOTS = Object.keys(SKILL_STATS);
/** stage, skill, level, branch and domain belong together: whichever of them is given, this reads all and changes everything or nothing. */
function setGrowth(room: any, sessionId: string, p: any, _value: string, q: Query) {
  const key = keyOf(room, sessionId), old = growthOf.get(key);
  if (q.stage === '0') { growthOf.delete(key); tell(room, sessionId); return; }
  const asked = q.stage === undefined ? undefined : /^R([1-9])T([1-9])$/i.exec(q.stage);
  if (asked === null) throw new GameError('stage: R1T1 to R9T9, or 0 for the rules of the game');
  const { realm, layer }: Stage = asked ? { realm: Number(asked[1]), layer: Number(asked[2]) } : old ?? stageOf(p);
  if (q.skill !== undefined && !SLOTS.includes(q.skill)) throw new GameError(`skill: ${SLOTS.join(', ')}`);
  const skills: Growth['skills'] = {};
  for (const slot of SLOTS) {
    const def = skillDef(p.weapon, slot), cap = levelCap(def, { realm, layer, level: 1 }), mine = q.skill === undefined || q.skill === slot;
    let { level, mutation } = old?.skills[slot] ?? { level: 1 };
    level = Math.min(level, cap); // back at a lower stage
    if (mine && q.level !== undefined) {
      level = Number(q.level);
      if (!Number.isInteger(level) || level < 1 || level > cap) throw new GameError(`level: 1 to ${cap} at R${realm}T${layer}`);
    }
    const branch = mine && q.branch !== undefined ? q.branch : mutation === undefined ? '0' : String(def.mutationOptions.indexOf(mutation) + 1);
    if (!['0', '1', '2'].includes(branch)) throw new GameError('branch: 1, 2, or 0 for none');
    skills[slot] = { level };
    if (branch === '0') continue;
    const chosen = chooseMutation(def, { realm, layer, level }, def.mutationOptions[Number(branch) - 1]);
    if (chosen.ok) skills[slot].mutation = chosen.state.mutation;
    else if (mine && q.branch !== undefined) throw new GameError(`branch of ${slot}: ${chosen.reason}`);
  }
  growthOf.set(key, { realm, layer, skills, inDomain: q.domain === undefined ? !!old?.inDomain : q.domain !== '0' });
  setReal(room, sessionId, true); // tells the page as well
}
function growthReport(room: any, sessionId: string, p: any) {
  const key = keyOf(room, sessionId), growth = growthOf.get(key);
  if (!growth) return [];
  testLimits.real = realFor.has(key);
  try {
    return [{ name: p.name, weapon: p.weapon, stage: `R${growth.realm}T${growth.layer}`, tier: breakthroughTier(growth.realm), domain: !!growth.inDomain,
      skills: Object.fromEntries(SLOTS.map(skill => {
        const { multiplier, cooldown, mp, range, healPct, drainPct } = room.castStats(p, skill);
        return [skill, { ...growth.skills[skill], damage: resolveDamage({ weapon: p.weapon, skill, power: p.power, bonus: p.bonus, multiplier }).finalDamage, multiplier, cooldown, mp, range, healPct, drainPct }];
      })) }];
  } finally { testLimits.real = false; }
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
let demoIds: string[] = [], round = 0;

/** `which`: one demo, 1 for all of them, 0 to take them away. */
function demoCamps(room: any, p: { map: string; channel: number; x: number; y: number; realm: string }, which: string) {
  if (!DEMO_CAMPS.includes(which)) throw new GameError(`camp: ${DEMO_CAMPS.join(', ')}`);
  for (const id of demoIds) for (const mob of room.camps.remove(id)) { room.monsterDamage.delete(mob.id); mob.alive = false; room.state.monsters.delete(mob.id); }
  demoIds = [];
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
    room.camps.add(camp, p.channel); demoIds.push(camp.id);
  });
  room.fillCamps();
}

/** Parameters of /dev that act on the named character, in this order. A new one is one more line here. */
type Query = Record<string, string | undefined>;
type Command = { help: string; run: (room: any, sessionId: string, p: any, value: string, q: Query) => void };
export const COMMANDS: Record<string, Command> = {
  stage: { help: 'R1T1 to R9T9 = skills grow by skill-growth-rules.ts, as at this realm and layer, with the real cooldowns and spirit cost; the strength of the character stays; 0 = the rules of the game again', run: setGrowth },
  skill: { help: `${SLOTS.join(', ')} = the skill that level and branch are for; without it all five`, run: setGrowth },
  level: { help: '1-9, at R1 no more than the layer', run: setGrowth },
  branch: { help: '1 or 2 from level 3, 0 = none; only shown so far, the branches have no effect before #401', run: setGrowth },
  domain: { help: '1 = as if standing in the Lĩnh Vực, which counts from R9; 0 = not', run: setGrowth },
  dummies: {
    help: '1 = three dummies around the character, moved to the closest open place without monsters, with the real cooldowns and spirit cost; 0 = remove them, no limits again',
    run(room, sessionId, p, value) {
      if (value === '0') removeDummies(room, sessionId); else placeDummies(room, sessionId, p);
      setReal(room, sessionId, value !== '0');
    },
  },
  real: { help: '1 = the real cooldowns and spirit cost for this character, 0 = none', run: (room, sessionId, _p, value) => setReal(room, sessionId, value !== '0') },
  camp: { help: `camps with every tier and role around the character: 1 = all, ${Object.keys(DEMOS).join(' | ')} = one of them, 0 = remove them`, run: (room, _sessionId, p, value) => demoCamps(room, p, value) },
};

/** What /dev tells about training. `dealt` is the health the server took since the dummies were placed, by player. */
export const trainingReport = (room: any) => ({
  real: room ? [...room.state.players].filter(([id]: [string]) => realFor.has(keyOf(room, id))).map(([, p]: [string, any]) => p.name) : [],
  growth: room ? [...room.state.players].flatMap(([id, p]: [string, any]) => growthReport(room, id, p)) : [],
  dummies: room ? [...room.state.monsters.values()].filter((m: Monster) => isDummy(m.id)).map((m: Monster) => ({
    id: m.id, map: m.map, x: m.x, y: m.y, hp: m.hp, maxHp: m.maxHp,
    dealt: Object.fromEntries([...room.monsterDamage.get(m.id) ?? []].map(([id, n]: [string, number]) => [room.state.players.get(id)?.name ?? id, n])),
  })) : [],
});
