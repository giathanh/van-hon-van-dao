// How long one player needs for a full set of each dropped grade. Run: pnpm run build:server && node design/mo-phong-roi-do.ts
// Rolls the real table of src/server/drops.ts. Checked by test/drops.test.ts.
import { DROP_SOURCES, rollDrop } from '../dist-server/drops.js';
import { DROP_GEAR, GEAR, GRADES, SHARDS_PER_PIECE } from '../dist-server/shop-rules.js';
import { BOSS_RESPAWN_MS, MOB_RESPAWN_MS, MONSTERS } from '../dist-server/world.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';
import { resolveDamage } from '../dist-server/damage-rules.js';
import { COOLDOWN_MS } from '../dist-server/rules.js';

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

/** Seconds of farming one map, normal strikes only, until the four pieces are owned or can be made from shards. */
function hunt(grade: string, map: string, random: () => number) {
  const gear = Object.values(DROP_GEAR).filter((x) => x.grade === grade), before = GRADES[GRADES.indexOf(grade) - 1];
  const worn = Object.values({ ...GEAR, ...DROP_GEAR }).filter((x) => x.grade === before);
  const stats = derivedStats(gear[0].realm, 1, { equipment: Object.fromEntries(worn.map((x) => [x.slot, { ...x, plus: 0 }])) });
  const strike = () => resolveDamage({ weapon: 'Kiếm', skill: 'normal', power: stats.power, bonus: stats.bonus, roll: random() }).finalDamage;
  const blows = (hp: number) => { let n = 0; for (; hp > 0; n++) hp -= strike(); return n; };
  const mobs = MONSTERS.filter((m) => m.map === map).map((m) => ({ ...m, ready: 0 }));
  const owned = new Set<string>();
  let now = 0, first = 0, spare = 0;
  while (owned.size + Math.floor(spare / SHARDS_PER_PIECE) < 4) {
    const mob = mobs.reduce((a, b) => (b.ready < a.ready ? b : a)); // whichever is back first
    now = Math.max(now, mob.ready) + WALK + blows(mob.maxHp) * COOLDOWN_MS.normal / 1000;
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

if (import.meta.main) {
  console.table(simulate().map((x) => ({ grade: x.grade, realm: x.realm, map: x.map, 'first piece (h)': x.first.toFixed(2), 'full set (h)': x.full.toFixed(2), 'unlucky 10% (h)': x.slow.toFixed(2) })));
}
