import { DAILY_WEIGHTS, chapterReward, dailyReward, weeklyReward } from '../dist-server/daily-quests.js';
import { CHAPTERS } from '../dist-server/story.js';
import { strikeTargets, strikeSharePct, splashMayHit } from '../dist-server/skill-area.js';
import { monsterDefense } from '../dist-server/defense-rules.js';
// How long the road to Chí Tôn T9 is. Run: pnpm run build:server && node design/mo-phong-tu-vi.ts
// First the real auto-farm (src/client/auto-farm.ts) hunts on the real maps, second by second, to find what an hour is worth
// at every realm; then two players live through their days with the real needs and caps and an assumed trial survival rate. Checked by test/pace.test.ts.
import { AutoFarm, DEFAULTS, type Settings } from '../src/client/auto-farm.ts';
import { autoSkills, resolveDamage } from '../dist-server/damage-rules.js';
import { OVER_TIME, Wounds, burstOf, splitOverTime, woundOf } from '../dist-server/damage-over-time.js';
import { CONTROL, MonsterControl, strikeEffect, BOSS_SHOT, COOLDOWN_MS, HOMING, MONSTER_SIGHT, MONSTER_STEP_MS, SKILL_STATS, TOP_LAYER, bridgeNeed, canShoot, chaseSpeed, healAmount, plainCast, huntPay, killCultivation, layerNeed, levelPct, meditationDailyCap, meditationGain, meleeDamage, mpRegen, pillDailyCap, activityDailyCap, tribulationReady } from '../dist-server/rules.js';
import { seeded } from './mo-phong-roi-do.ts';
import { DROP_GEAR, GEAR } from '../dist-server/shop-rules.js';
import { combatLevel } from '../dist-server/realms.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';
import { headFor, nearestGround, walk } from '../dist-server/terrain.js';
import { BOSS_RESPAWN_MS, MOB_RESPAWN_MS, MONSTERS } from '../dist-server/world.js';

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

/** Cultivation, kills and defeats of `minutes` of auto-farm by one player alone on a map. */
export function hunt(realm: number, layer: number, map: string, minutes: number, settings: Settings = DEFAULTS, origin?: { x: number; y: number }, weapon = "Kiếm", effects = false, cast = (skill: string) => plainCast(weapon, skill)) {
  const stats = derivedStats(REALMS[realm], layer, { equipment: gearAt(realm) });
  const mobs = MONSTERS.filter((m) => m.map === map).map((m) => ({ ...m, wounds: '', control: new MonsterControl(), hp: m.maxHp, alive: true, home: { x: m.x, y: m.y }, returning: false, shotAt: 0, backAt: 0 }));
  const start = nearestGround(map, origin ?? { x: mobs[0].x + 150, y: mobs[0].y });
  const me = { ...start, map, hp: stats.maxHp, maxHp: stats.maxHp, mp: stats.maxMp, weapon, power: stats.power, bonus: stats.bonus };
  const casts = Object.fromEntries(Object.keys(SKILL_STATS).map(skill => [skill, cast(skill)]));
  const waits = Object.fromEntries(Object.entries(casts).map(([skill, c]) => [skill, c.cooldown]));
  const auto = new AutoFarm(me, 0, autoSkills(weapon, cast), { ...COOLDOWN_MS, ...waits });
  const shots: number[] = [], wounds = new Wounds<typeof mobs[number]>();
  const roll = seeded(375); // critical hits, the same ones in every run
  let stones = 0, gained = 0, kills = 0, defeats = 0, foughtAt = -REST, downUntil = 0;
  const fell = (mob: typeof mobs[number], now: number) => {
    wounds.clear(mob);
    mob.alive = false; mob.backAt = now + (mob.boss ? BOSS_RESPAWN_MS : MOB_RESPAWN_MS);
    kills++; stones += mob.level * 8; gained += killCultivation(mob.level) * levelPct(REALMS[realm], mob.level, layer) / 100;
  };
  const hurt = (mob: typeof mobs[number], now: number) => {
    if (me.hp <= 0) return;
    me.hp -= meleeDamage(mob); foughtAt = now;
    if (me.hp <= 0) { wounds.dropAttacker('me'); defeats++; downUntil = now + COMEBACK; }
  };
  for (let now = 0; now < minutes * 60_000; now += STEP) {
    if (me.hp <= 0) {
      if (now < downUntil) continue;
      Object.assign(me, start, { hp: stats.maxHp, mp: stats.maxMp });
      shots.length = 0;
      for (const m of mobs) Object.assign(m, m.home, { control: new MonsterControl(), hp: m.maxHp, alive: true, returning: false });
    }
    for (const m of mobs) if (!m.alive && now >= m.backAt) Object.assign(m, m.home, { control: new MonsterControl(), hp: m.maxHp, alive: true, returning: false });
    for (const { mob, damage } of wounds.due(now, (m) => m.alive && !m.returning)) { mob.hp -= damage; if (mob.hp <= 0) fell(mob, now); }
    const step = auto.step({ me, mobs, pills: 0, now, steering: false, headFor: (to) => headFor(map, me, to) }, settings);
    if (step.action === 'e' || (step.action === 'r' && weapon === 'Trượng')) {
      me.mp -= casts[step.action].mp;
      me.hp = Math.min(me.maxHp, me.hp + healAmount(me.maxHp, casts[step.action].healPct));
    }
    else if (step.action) {
      const near = mobs.filter((m) => m.alive).reduce((a, b) => (Math.hypot(b.x - me.x, b.y - me.y) < Math.hypot(a.x - me.x, a.y - me.y) ? b : a));
      me.mp -= casts[step.action].mp; foughtAt = now;
      const eligible = mobs.filter(m => m.alive && splashMayHit({ boss: m.boss, event: false }, m.hp < m.maxHp));
      for (const [i, mob] of strikeTargets(weapon, step.action, me, near, eligible).entries()) {
        const strike = { sharePct: strikeSharePct(i), defense: monsterDefense(mob), weapon, skill: step.action, multiplier: casts[step.action].multiplier, power: stats.power, bonus: stats.bonus };
        const whole = resolveDamage(strike).finalDamage;
        const wound = woundOf(weapon, step.action), burst = burstOf(weapon, step.action), parts = wound && splitOverTime(whole);
        const dealt = resolveDamage({ ...strike, portionPct: wound ? OVER_TIME.firstPct : 100, roll: roll(), hp: mob.hp }).hpDamage;
        mob.hp -= dealt;
        if (mob.hp > 0 && !mob.returning) {
          if (wound && parts) wounds.start(mob, 'me', wound, parts.ticks, now);
          if (burst) mob.hp -= wounds.burst(mob, 'me', burst);
        }
        if (!i && effects && dealt) {
          const effect = strikeEffect(weapon, step.action);
          if (casts[step.action].drainPct) me.hp = Math.min(me.maxHp, me.hp + Math.floor(dealt * casts[step.action].drainPct / 100));
          mob.control.apply(effect, mob.boss || mob.level >= CONTROL.resistantLevel, now);
        }
        if (mob.hp <= 0) fell(mob, now);
      }
    }
    if (step.dx || step.dy) Object.assign(me, walk(map, me, { x: me.x + step.dx * 100, y: me.y + step.dy * 100 }, stats.speed * STEP / 1000));
    while (shots.length && shots[0] <= now) { shots.shift(); hurt(mobs.find((m) => canShoot(m))!, now); }
    if (now % MONSTER_STEP_MS < STEP) for (const m of mobs) {
      if (!m.alive) continue;
      const by = chaseSpeed(map, m.boss) * MONSTER_STEP_MS / 1000, home = Math.hypot(m.home.x - m.x, m.home.y - m.y), dist = Math.hypot(me.x - m.x, me.y - m.y);
      const go = (to: { x: number; y: number }, far: number, step: number) => { m.x += (to.x - m.x) / far * step; m.y += (to.y - m.y) / far * step; };
      if (home > LEASH) { m.returning = true; m.control.clear(); }
      if (m.returning && home > 30) { go(m.home, home, Math.min(by * HOMING, home)); continue; }
      if (m.returning) { m.returning = false; m.hp = m.maxHp; }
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
  return { stonesPerHour: stones * 60 / minutes, perHour: gained * 60 / minutes, killsPerHour: kills * 60 / minutes, defeatsPerHour: defeats * 60 / minutes };
}

type Rate = { layer: number; map: string; perHour: number };
/** The best hour at every realm. In Khai Hồn also by layer, since the first two are fought with starting strength. */
export function huntingRates(minutes = 6): Rate[][] {
  return REALMS.map((name, realm) => {
    if (!realm) return [1, 2, 3, 8, TOP_LAYER].map((layer) => ({ layer, map: 'village', perHour: hunt(0, layer, 'village', minutes * 2).perHour }));
    // Only maps near the own level, and none where the player keeps falling: the auto-farm switches off with every defeat.
    const level = combatLevel(name);
    const near = HUNTING_MAPS.filter((map) => { const least = Math.min(...MONSTERS.filter((m) => m.map === map).map((m) => m.level)); return least >= level - 6 && least <= level + 2; });
    const all = near.map((map) => ({ layer: 1, map, ...hunt(realm, 1, map, minutes) })).filter((x) => x.defeatsPerHour < 60 / minutes + 1);
    return [all.reduce((a, b) => (b.perHour > a.perHour ? b : a))];
  });
}

/** `busy`: part of the time spent hunting, the rest goes to gates, bags and talks. `caps`: also fills the daily caps of pills and activities, beside the hunt. */
export type Habit = { name: string; hoursPerDay: number; busy: number; caps: boolean; quests?: boolean };
export const HABITS: Habit[] = [
  { name: '1 h a day', hoursPerDay: 1, busy: 0.85, caps: false },
  { name: '1 h a day, all daily caps', hoursPerDay: 1, busy: 0.85, caps: true },
  { name: 'auto-farm 10 h a day', hoursPerDay: 10, busy: 1, caps: false },
  { name: 'auto-farm 10 h, all daily caps', hoursPerDay: 10, busy: 1, caps: true },
  { name: 'auto-farm 24 h, all daily caps', hoursPerDay: 24, busy: 1, caps: true },
  { name: "1 h a day, all quests", hoursPerDay: 1, busy: 0.85, caps: false, quests: true },
];
/** Estimated trial survival with one Ngưng Khí Đan. Actual victories depend on movement. */
const CHANCE = 0.85;

// Keep the original hunting benchmark comparable. In the extra scenario assume every task is completed once per period and chapters at the recommended realm.
const questIncome = REALMS.map(name => ({
  daily: DAILY_WEIGHTS.reduce((sum, weight) => sum + dailyReward(name, weight).cultivationGain, 0),
  weekly: weeklyReward(name).cultivationGain,
  chapters: CHAPTERS.filter(ch => ch.realm === name).reduce((sum, ch) => sum + chapterReward(ch).cultivationGain, 0),
}));

/** Minutes played when each realm was reached, by index in REALMS. */
function live(habit: Habit, rates: Rate[][], random: () => number): number[] {
  const reached = [0], day = habit.hoursPerDay * 60;
  let realm = 0, layer = 1, have = 0, bridges = 0, hunted = 0, sat = 0, extra = 0;
  for (let minute = 0; bridges < TOP_LAYER; minute++) {
    const name = REALMS[realm];
    if (minute % day === 0) {
      hunted = sat = extra = 0;
      if (habit.quests) {
        have += questIncome[realm].daily;
        if (minute % (7 * day) === 0) have += questIncome[realm].weekly;
      }
    }
    if (habit.quests && minute === reached[realm]) have += questIncome[realm].chapters;
    if (habit.caps) { // what a new realm adds to the caps is taken too
      const more = Math.max(0, pillDailyCap(name) + activityDailyCap(name) - extra);
      have += more; extra += more;
    }
    const perHour = rates[realm].findLast((x) => x.layer <= layer)!.perHour;
    const prey = huntPay(name, hunted, perHour / 60 * habit.busy), rest = Math.min(meditationGain(name) * 5, meditationDailyCap(name) - sat);
    if (rest > prey.paid) { have += rest; sat += rest; } else { have += prey.paid; hunted = prey.used; }
    while (realm < REALMS.length - 1 && layer < TOP_LAYER && have >= layerNeed(layer, realm)) layer++;
    if (tribulationReady(name, layer, have)) {
      if (random() < CHANCE) { realm++; layer = 1; have = 0; reached[realm] = minute + 1; } else have *= 0.7;
    }
    while (realm === REALMS.length - 1 && bridges < TOP_LAYER && have >= bridgeNeed(bridges + 1)) {
      have -= bridgeNeed(++bridges);
      if (bridges === TOP_LAYER) reached.push(minute + 1);
    }
  }
  return reached;
}

export type Pace = Habit & { hours: number[]; slowest: number; days: number };
/** Average hours of play to every realm, and for the last one also the unluckiest twentieth. */
export function simulatePace(rates = huntingRates(), runs = 400): Pace[] {
  return HABITS.map((habit) => {
    const random = seeded(428), all = Array.from({ length: runs }, () => live(habit, rates, random));
    const hours = [...REALMS, 'Chí Tôn T9'].map((_, i) => all.reduce((sum, x) => sum + x[i], 0) / runs / 60);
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
  console.table(pace.map((x) => ({ player: x.name, 'Ngưng Hồn (min)': Math.round(x.hours[1] * 60), 'Chí Tôn T9 (h)': x.hours.at(-1)!.toFixed(1), 'unlucky 5% (h)': x.slowest.toFixed(1), 'Chí Tôn T9 (days)': x.days.toFixed(1) })));
}
