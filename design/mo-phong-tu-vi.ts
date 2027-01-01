// How long the road to Đạp Thiên is. Run: pnpm run build:server && node design/mo-phong-tu-vi.ts
// First the real auto-farm (src/client/auto-farm.ts) hunts on the real maps, second by second, to find what an hour is worth
// at every realm; then two players live through their days with the real needs, caps and odds. Checked by test/pace.test.ts.
import { AutoFarm, DEFAULTS, type Settings } from '../src/client/auto-farm.ts';
import { autoSkills, resolveDamage } from '../dist-server/damage-rules.js';
import { CONTROL, MonsterControl, strikeEffect, BOSS_SHOT, COOLDOWN_MS, HOMING, MONSTER_SIGHT, MONSTER_STEP_MS, SKILL_STATS, TOP_LAYER, bridgeNeed, canShoot, chaseSpeed, healAmount, healSkill, huntPay, killCultivation, layerNeed, levelPct, meditationDailyCap, meditationGain, meleeDamage, mpRegen, pillDailyCap, STAFF_HEAL, activityDailyCap, tribulationReady } from '../dist-server/rules.js';
import { seeded } from './mo-phong-roi-do.ts';
import { DROP_GEAR, GEAR } from '../dist-server/shop-rules.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';
import { clearStep, headFor, nearestGround, walk } from '../dist-server/terrain.js';
import { MonsterCamps } from '../dist-server/monster-camps.js';
import { dropChance } from '../dist-server/drops.js';
import { splashMayHit, strikeSharePct, strikeTargets } from '../dist-server/skill-area.js';
import { BOSS_RESPAWN_MS, MAPS, MOB_RESPAWN_MS, MONSTERS, type MonsterCamp } from '../dist-server/world.js';

const STEP = 50, TICK = 1100, MELEE = 64, LEASH = 500, REST = 4000; // as in WorldRoom.ts
/** Back to the hunting ground after a defeat, which ends in Sương Khẩu: the fall itself, the map picker, the walk. */
const COMEBACK = 20_000;
const HUNTING_MAPS = [...new Set(MONSTERS.map((m) => m.map))];

/** What a player wears at a realm: the best set of the realms before it, since pieces take time to buy or to drop. */
export function gearAt(realm: number) {
  const pieces = Object.values({ ...GEAR, ...DROP_GEAR }).filter((x) => REALMS.indexOf(x.realm) < realm);
  if (!pieces.length) return { weapon: { atk: 5 }, armor: { hp: 20 }, ring: { atk: 2 } }; // withDefaults()
  const best = pieces.reduce((a, b) => (REALMS.indexOf(b.realm) > REALMS.indexOf(a.realm) ? b : a)).realm;
  return Object.fromEntries(pieces.filter((x) => x.realm === best).map((x) => [x.slot, x]));
}

/** `camps`: hunt these camps instead of the fixed monsters of the map. `splash: false`: every skill strikes one monster, as before #397.
 *  `gather`: a player who uses the areas on purpose: lets the pack come close first, then casts what does the most damage to all of it. */
export type Ground = { camps?: readonly MonsterCamp[]; splash?: boolean; gather?: boolean };
const PACK = 110; // close enough for every area, whoever it is around
/** Cultivation, kills and defeats of `minutes` of auto-farm by one player alone on a map. */
export function hunt(realm: number, layer: number, map: string, minutes: number, settings: Settings = DEFAULTS, origin?: { x: number; y: number }, weapon = "Kiếm", effects = false, { camps, splash = true, gather = false }: Ground = {}) {
  const stats = derivedStats(REALMS[realm], layer, { equipment: gearAt(realm) });
  const spawned = (m: { id: string; name: string; map: string; level: number; maxHp: number; boss: boolean; x: number; y: number }, backAt = 0) =>
    ({ ...m, control: new MonsterControl(), hp: m.maxHp, alive: true, home: { x: m.x, y: m.y }, returning: false, shotAt: 0, backAt });
  type Mob = ReturnType<typeof spawned>;
  const mobs: Mob[] = camps ? [] : MONSTERS.filter((m) => m.map === map).map((m) => spawned(m));
  const first = camps?.[0] ?? mobs[0], known = Object.hasOwn(MAPS, map); // a map that does not exist is open ground without edges
  const start = known ? nearestGround(map, origin ?? { x: first.x + 150, y: first.y }) : { x: first.x + 150, y: first.y };
  const random = seeded(397), grounds = new MonsterCamps<Mob>((camps ?? []).map((c) => ({ ...c, map })), random), struck = new Set<Mob>();
  /** The camps bring their own monsters back and move them, by the code of the room. */
  const isCamp = (m: Mob) => grounds.has(m.id);
  const me = { ...start, map, hp: stats.maxHp, maxHp: stats.maxHp, mp: stats.maxMp, weapon, power: stats.power, bonus: stats.bonus };
  const auto = new AutoFarm(me, 0, autoSkills(weapon), COOLDOWN_MS);
  const skills = autoSkills(weapon);
  /** Whom this skill would strike now, and for how much. */
  const blow = (skill: string) => {
    const alive = mobs.filter((m) => m.alive), near = alive.reduce((a, b) => (Math.hypot(b.x - me.x, b.y - me.y) < Math.hypot(a.x - me.x, a.y - me.y) ? b : a));
    const hit = splash ? strikeTargets(weapon, skill, me, near, alive.filter((m) => splashMayHit({ boss: m.boss, event: false }, struck.has(m)))) : [near];
    return hit.map((mob, i) => ({ mob, dealt: resolveDamage({ weapon, skill, power: stats.power, bonus: stats.bonus, sharePct: strikeSharePct(i), hp: mob.hp }).hpDamage }));
  };
  const readyAt: Record<string, number> = {};
  /** What the gathering player casts instead of `action`, undefined while the pack is still on its way. */
  const gathered = (action: string, now: number): string | undefined => {
    if (mobs.some((m) => { const d = Math.hypot(m.x - me.x, m.y - me.y); return m.alive && !m.returning && !m.boss && d > PACK && d < MONSTER_SIGHT && clearStep(map, m, me); })) return undefined;
    const total = (skill: string) => blow(skill).reduce((sum, x) => sum + x.dealt, 0), first = Math.hypot(blow('normal')[0].mob.x - me.x, blow('normal')[0].mob.y - me.y);
    const usable = ['r', 'w', 'q', 'normal'].filter((k) => now >= (readyAt[k] ?? 0) && me.mp >= skills[k].mp && first <= skills[k].range);
    return usable.length ? usable.reduce((a, b) => (total(b) > total(a) ? b : a)) : action === 'normal' ? undefined : 'normal';
  };
  const shots: number[] = [];
  let stones = 0, gained = 0, drops = 0, kills = 0, defeats = 0, foughtAt = -REST, downUntil = 0;
  const hurt = (mob: typeof mobs[number], now: number) => {
    if (me.hp <= 0) return;
    me.hp -= meleeDamage(mob); foughtAt = now;
    if (me.hp <= 0) { defeats++; downUntil = now + COMEBACK; }
  };
  for (let now = 0; now < minutes * 60_000; now += STEP) {
    if (camps && now % 1000 < STEP) {
      const here = me.hp > 0 ? [me] : [];
      grounds.populate(now, here, here, [], (s) => { const m = spawned({ ...s, boss: false }, Infinity); mobs.push(m); return m; });
    }
    if (me.hp <= 0) {
      if (now < downUntil) continue;
      Object.assign(me, start, { hp: stats.maxHp, mp: stats.maxMp });
      shots.length = 0;
      for (const m of mobs) if (!isCamp(m)) Object.assign(m, m.home, { control: new MonsterControl(), hp: m.maxHp, alive: true, returning: false });
    }
    for (const m of mobs) if (!m.alive && now >= m.backAt) Object.assign(m, m.home, { control: new MonsterControl(), hp: m.maxHp, alive: true, returning: false });
    const step = auto.step({ me, mobs, pills: 0, now, steering: false, headFor: (to) => headFor(map, me, to) }, settings);
    if (gather && step.action && step.action in skills && step.action !== 'e' && !(step.action === 'r' && weapon === 'Trượng')) {
      auto.rejected(step.action);
      step.action = gathered(step.action, now);
      if (step.action) { auto.used(step.action, now); readyAt[step.action] = now + COOLDOWN_MS[step.action]; }
    }
    if (step.action === 'e' || (step.action === 'r' && weapon === 'Trượng')) {
      me.mp -= SKILL_STATS[step.action].mp;
      me.hp = Math.min(me.maxHp, me.hp + healAmount(me.maxHp, step.action === 'e' ? healSkill(weapon).healPct : STAFF_HEAL.healPct));
    }
    else if (step.action) {
      me.mp -= SKILL_STATS[step.action].mp; foughtAt = now;
      for (const [i, { mob, dealt }] of blow(step.action).entries()) {
        mob.hp -= dealt; struck.add(mob);
        if (effects && dealt && !i) {
          const effect = strikeEffect(weapon, step.action);
          if (effect === 'drain') me.hp = Math.min(me.maxHp, me.hp + Math.floor(dealt * CONTROL.drainPct / 100));
          mob.control.apply(effect, mob.boss || mob.level >= CONTROL.resistantLevel, now);
        }
        if (mob.hp > 0) continue;
        mob.alive = false; struck.delete(mob);
        if (!grounds.killed(mob.id, now)) mob.backAt = now + (mob.boss ? BOSS_RESPAWN_MS : MOB_RESPAWN_MS);
        kills++; stones += mob.level * 8; gained += killCultivation(mob.level) * levelPct(REALMS[realm], mob.level) / 100; drops += dropChance(mob) / 100;
      }
    }
    if (step.dx || step.dy) Object.assign(me, !known ? { x: me.x + step.dx * stats.speed * STEP / 1000, y: me.y + step.dy * stats.speed * STEP / 1000 } : walk(map, me, { x: me.x + step.dx * 100, y: me.y + step.dy * 100 }, stats.speed * STEP / 1000));
    while (shots.length && shots[0] <= now) { shots.shift(); hurt(mobs.find((m) => canShoot(m))!, now); }
    if (camps && now % MONSTER_STEP_MS < STEP) grounds.move(now, me.hp > 0 ? [{ id: 'me', player: me }] : [], MELEE, LEASH, (m) => struck.delete(m), (m) => {
      if (canShoot(m) && now >= m.shotAt) { m.shotAt = now + BOSS_SHOT.everyMs; shots.push(now + BOSS_SHOT.flightMs); }
    }, (m) => m.control.speed(m.level >= CONTROL.resistantLevel, now));
    if (now % MONSTER_STEP_MS < STEP) for (const m of mobs) {
      if (!m.alive || isCamp(m)) continue;
      const by = chaseSpeed(map, m.boss) * MONSTER_STEP_MS / 1000, home = Math.hypot(m.home.x - m.x, m.home.y - m.y), dist = Math.hypot(me.x - m.x, me.y - m.y);
      const go = (to: { x: number; y: number }, far: number, step: number) => { m.x += (to.x - m.x) / far * step; m.y += (to.y - m.y) / far * step; };
      if (home > LEASH) { m.returning = true; m.control.clear(); }
      if (m.returning && home > 30) { go(m.home, home, Math.min(by * HOMING, home)); continue; }
      if (m.returning) { m.returning = false; m.hp = m.maxHp; struck.delete(m); }
      if (dist >= MONSTER_SIGHT) { if (home > 30) go(m.home, home, Math.min(by, home)); continue; }
      if (dist <= MELEE) continue;
      go(me, dist, Math.min(by * m.control.speed(m.boss || m.level >= CONTROL.resistantLevel, now), dist - MELEE + 8));
      if (canShoot(m) && now >= m.shotAt) { m.shotAt = now + BOSS_SHOT.everyMs; shots.push(now + BOSS_SHOT.flightMs); }
    }
    if (now % TICK < STEP) {
      me.mp = Math.min(stats.maxMp, me.mp + mpRegen(stats.maxMp));
      if (now - foughtAt >= REST) me.hp = Math.min(me.maxHp, me.hp + Math.ceil(me.maxHp / 10));
      for (const m of mobs) if (m.alive && !m.returning && !m.control.stunned(now) && Math.hypot(me.x - m.x, me.y - m.y) <= MELEE) hurt(m, now);
    }
  }
  return { stonesPerHour: stones * 60 / minutes, perHour: gained * 60 / minutes, killsPerHour: kills * 60 / minutes, dropsPerHour: drops * 60 / minutes, defeatsPerHour: defeats * 60 / minutes };
}

type Rate = { layer: number; map: string; perHour: number };
/** The best hour at every realm. In Ngưng Khí also by layer, since the first two are fought with starting strength. */
export function huntingRates(minutes = 6): Rate[][] {
  return REALMS.slice(0, -1).map((_, realm) => {
    if (!realm) return [1, 2, 3, 8, TOP_LAYER].map((layer) => ({ layer, map: 'village', perHour: hunt(0, layer, 'village', minutes * 2).perHour }));
    // Only maps near the own level, and none where the player keeps falling: the auto-farm switches off with every defeat.
    const near = HUNTING_MAPS.filter((map) => { const least = Math.min(...MONSTERS.filter((m) => m.map === map).map((m) => m.level)); return least >= realm - 5 && least <= realm + 3; });
    const all = near.map((map) => ({ layer: 1, map, ...hunt(realm, 1, map, minutes) })).filter((x) => x.defeatsPerHour < 60 / minutes + 1);
    return [all.reduce((a, b) => (b.perHour > a.perHour ? b : a))];
  });
}

/** `busy`: part of the time spent hunting, the rest goes to gates, bags and talks. `caps`: also fills the daily caps of pills and activities, beside the hunt. */
export type Habit = { name: string; hoursPerDay: number; busy: number; caps: boolean };
export const HABITS: Habit[] = [
  { name: '1 h a day', hoursPerDay: 1, busy: 0.85, caps: false },
  { name: '1 h a day, all daily caps', hoursPerDay: 1, busy: 0.85, caps: true },
  { name: 'auto-farm 10 h a day', hoursPerDay: 10, busy: 1, caps: false },
  { name: 'auto-farm 10 h, all daily caps', hoursPerDay: 10, busy: 1, caps: true },
  { name: 'auto-farm 24 h, all daily caps', hoursPerDay: 24, busy: 1, caps: true },
];
/** Success with one Ngưng Khí Đan, which the daily check-in hands out. */
const CHANCE = 0.85;

/** Minutes played when each realm was reached, by index in REALMS. */
function live(habit: Habit, rates: Rate[][], random: () => number): number[] {
  const reached = [0], day = habit.hoursPerDay * 60;
  let realm = 0, layer = 1, have = 0, bridges = 0, hunted = 0, sat = 0, extra = 0;
  for (let minute = 0; realm < REALMS.length - 1; minute++) {
    const name = REALMS[realm];
    if (minute % day === 0) hunted = sat = extra = 0;
    if (habit.caps) { // what a new realm adds to the caps is taken too
      const more = Math.max(0, pillDailyCap(name) + activityDailyCap(name) - extra);
      have += more; extra += more;
    }
    const perHour = rates[realm].findLast((x) => x.layer <= layer)!.perHour;
    const prey = huntPay(name, hunted, perHour / 60 * habit.busy), rest = Math.min(meditationGain(name) * 5, meditationDailyCap(name) - sat);
    if (rest > prey.paid) { have += rest; sat += rest; } else { have += prey.paid; hunted = prey.used; }
    while (realm === 0 && layer < TOP_LAYER && have >= layerNeed(layer)) layer++;
    if (tribulationReady(name, layer, have)) {
      if (random() < CHANCE) { realm++; layer = 1; have = 0; reached[realm] = minute + 1; } else have *= 0.7;
    }
    while (realm === REALMS.length - 2 && have >= bridgeNeed(bridges + 1)) {
      have -= bridgeNeed(++bridges);
      if (bridges === 9) reached[++realm] = minute + 1;
    }
  }
  return reached;
}

export type Pace = Habit & { hours: number[]; slowest: number; days: number };
/** Average hours of play to every realm, and for the last one also the unluckiest twentieth. */
export function simulatePace(rates = huntingRates(), runs = 400): Pace[] {
  return HABITS.map((habit) => {
    const random = seeded(428), all = Array.from({ length: runs }, () => live(habit, rates, random));
    const hours = REALMS.map((_, i) => all.reduce((sum, x) => sum + x[i], 0) / runs / 60);
    const slowest = all.map((x) => x.at(-1)! / 60).sort((a, b) => a - b)[Math.floor(runs * 0.95)];
    return { ...habit, hours, slowest, days: hours.at(-1)! / habit.hoursPerDay };
  });
}

if (import.meta.main) {
  const rates = huntingRates(), pace = simulatePace(rates);
  console.table(REALMS.map((realm, i) => ({
    realm, map: rates[i]?.at(-1)!.map, 'tu vi per hour': rates[i] && Math.round(rates[i].at(-1)!.perHour),
    '1 h a day: hours': pace[0].hours[i].toFixed(1), '1 h a day: day': Math.ceil(pace[0].hours[i]), '10 h a day: hours': pace[2].hours[i].toFixed(1), '10 h a day: day': Math.ceil(pace[2].hours[i] / 10),
  })));
  console.table(pace.map((x) => ({ player: x.name, 'Trúc Cơ (min)': Math.round(x.hours[1] * 60), 'Đạp Thiên (h)': x.hours.at(-1)!.toFixed(1), 'unlucky 5% (h)': x.slowest.toFixed(1), 'Đạp Thiên (days)': x.days.toFixed(1) })));
}
