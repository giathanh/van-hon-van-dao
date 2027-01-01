import { castStats } from '../dist-server/cast-rules.js';
import { monsterDefense } from '../dist-server/defense-rules.js';
// How long one player needs for a full set of each dropped grade. Run: pnpm run build:server && node design/mo-phong-roi-do.ts
// Then it compares an hour of hunting today with an hour among camps of every tier and role (issue #386): Linh Thạch, cultivation and drops.
// Rolls the real table of src/server/drops.ts. Checked by test/drops.test.ts.
import { DROP_SOURCES, campDropChance, dropChance, rollDrop } from '../dist-server/drops.js';
import { DROP_GEAR, GEAR, GRADES, gearLayer, SHARDS_PER_PIECE } from '../dist-server/shop-rules.js';
import { BOSS_RESPAWN_MS, MOB_RESPAWN_MS, MONSTERS } from '../dist-server/world.js';
import { REALMS, derivedStats, realmOfLevel } from '../dist-server/stats.js';
import { resolveDamage } from '../dist-server/damage-rules.js';
import { COOLDOWN_MS, killCultivation, levelPct, mpRegen } from '../dist-server/rules.js';
import { WEAPON_RULES } from '../dist-server/weapon-rules.js';
import { SPLASH, splashMayHit, strikeSharePct, strikeTargets } from '../dist-server/skill-area.js';
import { OVER_TIME, burstOf, splitOverTime, woundOf } from '../dist-server/damage-over-time.js';
import { campRespawnMs } from '../dist-server/monster-camps.js';
import { ROLES, TIERS, kindHp, kindPay, roleRules, type Kind, type Role, type Tier } from '../dist-server/monster-kinds.js';

/** Estimated seconds to walk between two monsters. */
const WALK = 4;

/** Repeatable numbers (mulberry32), so the test never fails by bad luck. */
export function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What somebody wears who starts on the maps of this grade: the whole grade before it. */
function strikeOf(realm: string, wornGrade: string) {
  const worn = Object.values({ ...GEAR, ...DROP_GEAR }).filter((x) => x.grade === wornGrade);
  const stats = derivedStats(realm, 1, { equipment: Object.fromEntries(worn.map((x) => [x.slot, { ...x, plus: 0 }])) });
  return (m: typeof MONSTERS[number], roll = 0) => resolveDamage({ defense: monsterDefense(m), weapon: 'Kiếm', skill: 'normal', power: stats.power, bonus: stats.bonus, roll }).finalDamage; // no roll: an ordinary hit
}

/** Seconds of farming one map, normal strikes only, until the four pieces are owned or can be made from shards. */
function hunt(grade: string, map: string, random: () => number) {
  const gear = Object.values(DROP_GEAR).filter((x) => x.grade === grade), before = GRADES[GRADES.indexOf(grade) - 1];
  const strike = strikeOf(gear[0].realm, before);
  const blows = (hp: number, m: typeof MONSTERS[number]) => { let n = 0; for (; hp > 0; n++) hp -= strike(m, random()); return n; };
  const mobs = MONSTERS.filter((m) => m.map === map).map((m) => ({ ...m, ready: 0 }));
  const owned = new Set<string>();
  let now = 0, first = 0, spare = 0;
  while (owned.size + Math.floor(spare / SHARDS_PER_PIECE) < 4) {
    const mob = mobs.reduce((a, b) => (b.ready < a.ready ? b : a)); // whichever is back first
    now = Math.max(now, mob.ready) + WALK + blows(mob.maxHp, mob) * COOLDOWN_MS.normal / 1000;
    mob.ready = now + (mob.boss ? BOSS_RESPAWN_MS : MOB_RESPAWN_MS) / 1000;
    const drop = rollDrop(mob, 1, random);
    if (!drop) continue;
    first ||= now;
    if (owned.has(drop)) spare++; else owned.add(drop);
  }
  return { first, full: now };
}

export type Estimate = { grade: string; realm: string; map: string; first: number; full: number; slow: number };
/** Hours: the average first piece, the average full set, and the full set of the unluckiest tenth. */
export function simulate(runs = 2000, random = seeded(217)): Estimate[] {
  const maps = [...new Set(MONSTERS.filter((m) => DROP_SOURCES.some((s) => s.monster === m.name)).map((m) => m.map))];
  return maps.map((map) => {
    const grade = DROP_SOURCES.find((s) => MONSTERS.some((m) => m.map === map && m.name === s.monster))!.grade;
    const all = Array.from({ length: runs }, () => hunt(grade, map, random)), hours = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length / 3600;
    return { grade, map, realm: Object.values(DROP_GEAR).find((x) => x.grade === grade)!.realm,
      first: hours(all.map((x) => x.first)), full: hours(all.map((x) => x.full)), slow: all.map((x) => x.full).sort((a, b) => a - b)[Math.floor(runs * .9)] / 3600 };
  }).sort((a, b) => REALMS.indexOf(a.realm) - REALMS.indexOf(b.realm));
}

/** Camps of one wide map, as issue #388 plans them: 102 ordinary monsters, 24 elites, 5 chieftains and a boss. */
const MIX: Record<Tier, number> = { normal: 102, elite: 24, chieftain: 5, boss: 1 };
type Prey = { walk: number; kill: number; back: number; stones: number; cultivation: number; drops: number };
type Hour = { stones: number; cultivation: number; drops: number };
const HOURS = 10;
/** Takes whatever pays most for its time among those that are back. That is more than a real player gets, who also has to cross the map. */
function hourOf(prey: Prey[]): Hour {
  const mobs = prey.map((m) => ({ ...m, ready: 0 })), sum = { stones: 0, cultivation: 0, drops: 0 };
  const worth = (m: Prey) => m.cultivation / (m.walk + m.kill);
  let now = 0;
  while (now < HOURS * 3600) {
    const back = mobs.filter((m) => m.ready <= now);
    if (!back.length) { now = Math.min(...mobs.map((m) => m.ready)); continue; }
    const m = back.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    now += m.walk + m.kill; m.ready = now + m.back;
    sum.stones += m.stones; sum.cultivation += m.cultivation; sum.drops += m.drops;
  }
  return { stones: sum.stones / HOURS, cultivation: sum.cultivation / HOURS, drops: sum.drops / HOURS };
}
export type Hourly = { map: string; roles: string; now: Hour; camps: Hour; ratio: Hour };
/** An hour on every hunting map as it is, and on one with the same species in camps. Every role by itself is the worst case, 'mixed' the usual one. */
export function hourly(): Hourly[] {
  const roles = Object.keys(ROLES) as Role[];
  return [...new Set(MONSTERS.map((m) => m.map))].flatMap((map) => {
    const here = MONSTERS.filter((m) => m.map === map), grade = DROP_SOURCES.find((s) => here.some((m) => m.name === s.monster))?.grade;
    const common = here.filter((m) => !m.boss).sort((a, b) => a.maxHp - b.maxHp), base = (common.length ? common : [...here].sort((a, b) => a.maxHp - b.maxHp))[Math.floor((common.length || here.length) / 2)];
    const realm = grade ? Object.values(DROP_GEAR).find((x) => x.grade === grade)!.realm : realmOfLevel(base.level);
    const strike = strikeOf(realm, grade ? GRADES[GRADES.indexOf(grade) - 1] : ''), blows = (hp: number, m = base) => Math.ceil(hp / strike(m)) * COOLDOWN_MS.normal / 1000;
    const earned = (level: number, pay: number) => ({ stones: Math.round(level * 8 * pay), cultivation: Math.round(Math.round(killCultivation(level) * pay) * levelPct(realm, level) / 100) });
    const now = hourOf(here.map((m) => ({ walk: WALK, kill: blows(m.maxHp, m), back: (m.boss ? BOSS_RESPAWN_MS : MOB_RESPAWN_MS) / 1000, ...earned(m.level, 1), drops: (DROP_SOURCES.find((s) => s.monster === m.name)?.chance ?? 0) / 100 })));
    const camp = (kind: Kind): Prey => {
      const rules = roleRules(kind); // always from behind, where that hurts more
      return { walk: WALK * rules.find, kill: blows(kindHp({ ...kind, maxHp: base.maxHp }) / (rules.rear ?? 1)), back: (TIERS[kind.tier as Tier].respawnMs ?? campRespawnMs(1)) / 1000, ...earned(base.level, kindPay(kind)), drops: grade ? campDropChance(kind) / 100 : 0 };
    };
    const filled = (pick: (i: number) => Role) => (Object.keys(MIX) as Tier[]).flatMap((tier) => Array.from({ length: MIX[tier] }, (_, i) => camp({ tier, role: pick(i) })));
    return ['mixed', ...roles].map((name): Hourly => {
      const camps = hourOf(filled((i) => (name === 'mixed' ? roles[i % roles.length] : name as Role))), part = (k: keyof Hour) => (now[k] ? camps[k] / now[k] : 0);
      return { map, roles: name, now, camps, ratio: { stones: part('stones'), cultivation: part('cultivation'), drops: part('drops') } };
    });
  });
}

/** Crowded camp of ordinary monsters: 7 in a ring (the high end of 5–7), gap as monster-camps.ts. */
const CAMP_COUNT = 7, CAMP_GAP = 48, CAMP_WALK = 1, STEP = 0.05, REGEN = 1.1;
const SKILL_ORDER = ['r', 'w', 'q', 'normal'] as const;
type CampMob = { id: string; x: number; y: number; hp: number; maxHp: number; alive: boolean; boss: boolean; name: string; level: number; back: number; ticks: number[]; nextAt: number };
const campRing = (n: number) => {
  const radius = n <= 1 ? 0 : CAMP_GAP / (2 * Math.sin(Math.PI / n));
  return Array.from({ length: n }, (_, i) => ({ x: Math.cos(i / n * Math.PI * 2) * radius, y: Math.sin(i / n * Math.PI * 2) * radius }));
};
/** One hour of one weapon. `count` 1 is hunting today (one monster, walk, 6 s back). A camp of 5–7 uses splash when `splash` is set. Ordinary hits, no crits. */
export function hourOfWeapon(weapon: string, splash: boolean, sample: typeof MONSTERS[number], realm: string, wornGrade: string, count = CAMP_COUNT, layer = 1): Hour & { kills: number; ttk: number } {
  const worn = Object.values({ ...GEAR, ...DROP_GEAR }).filter((x) => x.grade === wornGrade);
  const stats = derivedStats(realm, layer, { equipment: Object.fromEntries(worn.map((x) => [x.slot, { ...x, plus: 0 }])) });
  const skills = Object.fromEntries(SKILL_ORDER.map(k => [k, castStats({ realm, layer, weapon }, k)]));
  const defense = monsterDefense(sample), camp = count > 1 ? SPLASH.campPayPct / 100 : 1;
  const drop = dropChance(sample) / 100 * camp;
  const earned = { stones: Math.round(sample.level * 8 * camp), cultivation: Math.round(Math.round(killCultivation(sample.level) * camp) * levelPct(realm, sample.level, layer) / 100) };
  const slots = campRing(count), reach = skills.normal.range, respawn = (count > 1 ? campRespawnMs(1) : MOB_RESPAWN_MS) / 1000;
  const spawn = (): CampMob[] => slots.map((p, i) => ({ id: String(i), ...p, hp: sample.maxHp, maxHp: sample.maxHp, alive: true, boss: false, name: sample.name, level: sample.level, back: 0, ticks: [], nextAt: 0 }));
  let mobs = spawn(), now = 0, kills = 0, ttk = 0, firstHit = -1, nextCast = 0, mp = stats.maxMp, regenAt = 0;
  const ready: Record<string, number> = { normal: 0, q: 0, w: 0, r: 0 };
  const sum = { stones: 0, cultivation: 0, drops: 0 };
  const stand = () => {
    const live = mobs.filter((m) => m.alive);
    const main = live.reduce((a, b) => (Math.hypot(b.x, b.y - (slots[0].y + reach - 60)) < Math.hypot(a.x, a.y - (slots[0].y + reach - 60)) ? b : a));
    return { me: { x: main.x, y: main.y + reach - 60 }, main };
  };
  const hurt = (mob: CampMob, damage: number) => {
    if (!mob.alive || damage <= 0) return;
    if (firstHit < 0) firstHit = now;
    mob.hp -= damage;
    if (mob.hp > 0) return;
    mob.alive = false; mob.ticks = []; kills++; ttk += Math.max(0, now - firstHit); firstHit = -1;
    sum.stones += earned.stones; sum.cultivation += earned.cultivation; sum.drops += drop;
    mob.back = now + respawn;
  };
  const worth = (skill: string) => resolveDamage({ defense, weapon, skill, multiplier: skills[skill].multiplier, power: stats.power, bonus: stats.bonus }).finalDamage;
  while (now < 3600) {
    if (now >= regenAt) { mp = Math.min(stats.maxMp, mp + mpRegen(stats.maxMp)); regenAt = now + REGEN; }
    for (const mob of mobs) {
      if (!mob.alive && now >= mob.back) Object.assign(mob, { hp: mob.maxHp, alive: true, ticks: [], nextAt: 0 });
      while (mob.alive && mob.ticks.length && mob.nextAt <= now) { hurt(mob, mob.ticks.shift()!); mob.nextAt += OVER_TIME.everyMs / 1000; }
    }
    if (mobs.every((m) => !m.alive)) { now = Math.min(...mobs.map((m) => m.back)) + (count > 1 ? CAMP_WALK : WALK); continue; }
    if (now < nextCast) { now += STEP; continue; }
    const { me, main } = stand(), dist = Math.hypot(main.x - me.x, main.y - me.y);
    const skill = [...SKILL_ORDER].filter((k) => ready[k] <= now && mp >= skills[k].mp && skills[k].scalePct && dist <= skills[k].range && !(weapon === 'Trượng' && k === 'r'))
      .sort((a, b) => worth(b) - worth(a))[0];
    if (!skill) { now += STEP; continue; }
    mp -= skills[skill].mp; ready[skill] = now + skills[skill].cooldown / 1000; nextCast = now + skills.normal.cooldown / 1000;
    const pool = splash ? mobs.filter((m) => m.alive && splashMayHit({ boss: m.boss, event: false }, false)) : [main];
    const targets = splash ? strikeTargets(weapon, skill, me, main, pool) : [main];
    targets.forEach((mob, i) => {
      const strike = { sharePct: strikeSharePct(i), defense, weapon, skill, multiplier: skills[skill].multiplier, power: stats.power, bonus: stats.bonus, hp: mob.hp };
      const wound = woundOf(weapon, skill), burst = burstOf(weapon, skill);
      const whole = resolveDamage(strike).finalDamage;
      hurt(mob, resolveDamage({ ...strike, portionPct: wound ? OVER_TIME.firstPct : 100 }).hpDamage);
      if (mob.alive && wound) { mob.ticks = splitOverTime(whole).ticks; mob.nextAt = now + OVER_TIME.everyMs / 1000; }
      if (mob.alive && burst && mob.ticks.length) { hurt(mob, mob.ticks.reduce((a, d) => a + Math.round(d * 2), 0)); mob.ticks = []; }
    });
    now += STEP;
  }
  return { ...sum, kills, ttk: kills ? ttk / kills : 0 };
}
export type SplashHour = { weapon: string; now: Hour; camp: Hour; ratio: Hour; kills: number; ttk: number };
/** One monster at a time against camps of 5–7 with splash. Use the map with the largest increase in any reward. */
export function splashHourly(count = CAMP_COUNT): SplashHour[] {
  const maps = [...new Set(MONSTERS.filter((m) => DROP_SOURCES.some((s) => s.monster === m.name)).map((m) => m.map))];
  const perMap = maps.flatMap((map) => {
    const here = MONSTERS.filter((m) => m.map === map && !m.boss).sort((a, b) => a.maxHp - b.maxHp);
    const sample = here[Math.floor(here.length / 2)], grade = DROP_SOURCES.find((s) => s.monster === sample.name)?.grade;
    if (!sample || !grade) return [];
    const gear = Object.values(DROP_GEAR).find((x) => x.grade === grade)!, layer = gearLayer(gear), realm = gear.realm, worn = GRADES[GRADES.indexOf(grade) - 1];
    return Object.keys(WEAPON_RULES).map((weapon) => {
      const now = hourOfWeapon(weapon, false, sample, realm, worn, 1, layer), camp = hourOfWeapon(weapon, true, sample, realm, worn, count, layer);
      const part = (k: keyof Hour) => (now[k] ? camp[k] / now[k] : 0);
      return { weapon, now, camp, ratio: { stones: part('stones'), cultivation: part('cultivation'), drops: part('drops') }, kills: camp.kills, ttk: now.ttk };
    });
  });
  return Object.keys(WEAPON_RULES).map((weapon) => {
    const rows = perMap.filter((x) => x.weapon === weapon);
    const worst = rows.reduce((a, b) => Math.max(...Object.values(b.ratio)) > Math.max(...Object.values(a.ratio)) ? b : a);
    return { ...worst, ttk: rows.reduce((sum, x) => sum + x.ttk, 0) / rows.length, kills: rows.reduce((a, x) => a + x.kills, 0) / rows.length };
  });
}

if (import.meta.main) {
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  console.table(hourly().filter((x) => x.roles === 'mixed').map((x) => ({ map: x.map, 'stones/h now': Math.round(x.now.stones), 'in camps': Math.round(x.camps.stones), stones: pct(x.ratio.stones), cultivation: pct(x.ratio.cultivation), drops: pct(x.ratio.drops) })));
  const worst = hourly().reduce((a, b) => (Math.max(...Object.values(b.ratio)) > Math.max(...Object.values(a.ratio)) ? b : a));
  console.log(`Highest with one role alone: ${worst.map}, ${worst.roles}: ${Object.entries(worst.ratio).map(([k, v]) => `${k} ${pct(v)}`).join(', ')} (at most 120%)`);
  console.table(simulate().map((x) => ({ grade: x.grade, realm: x.realm, map: x.map, 'first piece (h)': x.first.toFixed(2), 'full set (h)': x.full.toFixed(2), 'unlucky 10% (h)': x.slow.toFixed(2) })));
  const splash = splashHourly(), avg = splash.reduce((a, x) => a + x.kills, 0) / splash.length;
  console.table(splash.map((x) => ({ weapon: x.weapon, stones: pct(x.ratio.stones), cultivation: pct(x.ratio.cultivation), drops: pct(x.ratio.drops), 'camp kills/h': x.kills, 'single ttk s': x.ttk.toFixed(2) })));
  const spear = splash.find((x) => x.weapon === 'Thương')!;
  console.log(`Camp of 7 with splash vs hunting today, cap 120%. Thương camp kills ${spear.kills.toFixed(1)} / avg ${avg.toFixed(1)} = ${pct(spear.kills / avg)} (need ≥85%). SPLASH ${SPLASH.sidePct}% × ${SPLASH.targets}.`);
  const few = ['Kiếm', 'Đao', 'Quyền', 'Thương'], wide = ['Trượng', 'Quạt', 'Bút'];
  const slowFew = few.filter((w) => wide.some((o) => splash.find((x) => x.weapon === w)!.ttk > splash.find((x) => x.weapon === o)!.ttk));
  if (slowFew.length) console.log(`Single-target slower than Trượng/Quạt/Bút: ${slowFew.join(', ')}`);
  if (slowFew.length || splash.some((x) => Math.max(x.ratio.stones, x.ratio.cultivation, x.ratio.drops) > 1.2) || spear.kills < avg * 0.85) process.exitCode = 1;
}
