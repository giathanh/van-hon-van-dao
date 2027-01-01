import { monsterDefense } from '../dist-server/defense-rules.js';
// How long one player needs for a full set of each dropped grade. Run: pnpm run build:server && node design/mo-phong-roi-do.ts
// Then it compares an hour of hunting today with an hour among camps of every tier and role (issue #386): Linh Thạch, cultivation and drops.
// Rolls the real table of src/server/drops.ts. Checked by test/drops.test.ts.
import { DROP_SOURCES, campDropChance, rollDrop } from '../dist-server/drops.js';
import { DROP_GEAR, GEAR, GRADES, SHARDS_PER_PIECE } from '../dist-server/shop-rules.js';
import { BOSS_RESPAWN_MS, MOB_RESPAWN_MS, MONSTERS } from '../dist-server/world.js';
import { REALMS, derivedStats, realmOfLevel } from '../dist-server/stats.js';
import { resolveDamage } from '../dist-server/damage-rules.js';
import { COOLDOWN_MS, killCultivation, levelPct } from '../dist-server/rules.js';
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

if (import.meta.main) {
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  console.table(hourly().filter((x) => x.roles === 'mixed').map((x) => ({ map: x.map, 'stones/h now': Math.round(x.now.stones), 'in camps': Math.round(x.camps.stones), stones: pct(x.ratio.stones), cultivation: pct(x.ratio.cultivation), drops: pct(x.ratio.drops) })));
  const worst = hourly().reduce((a, b) => (Math.max(...Object.values(b.ratio)) > Math.max(...Object.values(a.ratio)) ? b : a));
  console.log(`Highest with one role alone: ${worst.map}, ${worst.roles}: ${Object.entries(worst.ratio).map(([k, v]) => `${k} ${pct(v)}`).join(', ')} (at most 120%)`);
  console.table(simulate().map((x) => ({ grade: x.grade, realm: x.realm, map: x.map, 'first piece (h)': x.first.toFixed(2), 'full set (h)': x.full.toFixed(2), 'unlucky 10% (h)': x.slow.toFixed(2) })));
}
