import { monsterDefense } from '../dist-server/defense-rules.js';
// Hourly Linh Thạch and cultivation at R7–R9 with Lĩnh Vực, against hunting without it.
// Run: pnpm run build:server && node design/mo-phong-linh-vuc.ts
import { DROP_GEAR, GEAR, GRADES } from '../dist-server/shop-rules.js';
import { DROP_SOURCES } from '../dist-server/drops.js';
import { MOB_RESPAWN_MS, MONSTERS } from '../dist-server/world.js';
import { REALMS, derivedStats } from '../dist-server/stats.js';
import { resolveDamage } from '../dist-server/damage-rules.js';
import { COOLDOWN_MS, killCultivation, levelPct, mpRegen, weaponSkills } from '../dist-server/rules.js';
import { WEAPON_RULES } from '../dist-server/weapon-rules.js';
import { splashMayHit, strikeSharePct, strikeTargets } from '../dist-server/skill-area.js';
import { DOMAIN, domainStage, strikeMultiplier } from '../dist-server/domain-rules.js';
import { grownCast } from '../dist-server/skill-growth-rules.js';

const STEP = 0.05, CAMP = 7, GAP = 48;
const SKILL_ORDER = ['r', 'w', 'q', 'normal'] as const;
type Hour = { stones: number; cultivation: number };

function wornOf(realm: string) {
  const grade = Object.values(DROP_GEAR).find(x => x.realm === realm)?.grade ?? GRADES[GRADES.length - 1];
  const before = GRADES[Math.max(0, GRADES.indexOf(grade) - 1)];
  return Object.values({ ...GEAR, ...DROP_GEAR }).filter(x => x.grade === before);
}

function sampleOf() {
  const maps = [...new Set(MONSTERS.filter(m => DROP_SOURCES.some(s => s.monster === m.name)).map(m => m.map))];
  const here = MONSTERS.filter(m => maps.includes(m.map) && !m.boss).sort((a, b) => a.maxHp - b.maxHp);
  return here[Math.floor(here.length / 2)] ?? MONSTERS.find(m => !m.boss)!;
}

/** One hour. `domain` opens Lĩnh Vực on cooldown; the damage family is the worst case for income. */
export function hourAt(realmName: string, weapon: string, domain: boolean): Hour {
  const worn = wornOf(realmName);
  const stats = derivedStats(realmName, 1, { equipment: Object.fromEntries(worn.map(x => [x.slot, { ...x, plus: 0 }])) });
  const sample = sampleOf();
  const defense = monsterDefense(sample), skills = weaponSkills(weapon);
  const realm = REALMS.indexOf(realmName) + 1, stage = domainStage(realm);
  const earned = { stones: Math.round(sample.level * 8), cultivation: Math.round(killCultivation(sample.level) * levelPct(realmName, sample.level) / 100) };
  const ring = (n: number) => {
    const radius = n <= 1 ? 0 : GAP / (2 * Math.sin(Math.PI / n));
    return Array.from({ length: n }, (_, i) => ({ x: Math.cos(i / n * Math.PI * 2) * radius, y: Math.sin(i / n * Math.PI * 2) * radius }));
  };
  const slots = ring(CAMP);
  const spawn = () => slots.map((p, i) => ({ id: String(i), ...p, hp: sample.maxHp, maxHp: sample.maxHp, alive: true, boss: false, name: sample.name, level: sample.level, back: 0 }));
  let mobs = spawn(), now = 0, mp = stats.maxMp, regenAt = 0, nextCast = 0, domainUntil = 0, domainReady = 0;
  const ready: Record<string, number> = { normal: 0, q: 0, w: 0, r: 0 };
  const sum = { stones: 0, cultivation: 0 };
  const meAt = () => {
    const live = mobs.filter(m => m.alive);
    const main = live.reduce((a, b) => (Math.hypot(b.x, b.y) < Math.hypot(a.x, a.y) ? b : a));
    return { me: { x: main.x, y: main.y + skills.normal.range - 60 }, main };
  };
  const hurt = (mob: typeof mobs[number], damage: number) => {
    if (!mob.alive || damage <= 0) return;
    mob.hp -= damage;
    if (mob.hp > 0) return;
    mob.alive = false; sum.stones += earned.stones; sum.cultivation += earned.cultivation; mob.back = now + MOB_RESPAWN_MS / 1000;
  };
  while (now < 3600) {
    if (now >= regenAt) { mp = Math.min(stats.maxMp, mp + mpRegen(stats.maxMp)); regenAt = now + 1.1; }
    for (const mob of mobs) if (!mob.alive && now >= mob.back) Object.assign(mob, { hp: mob.maxHp, alive: true });
    if (mobs.every(m => !m.alive)) { now = Math.min(...mobs.map(m => m.back)) + 1; continue; }
    const inDomain = domain && stage && now < domainUntil;
    if (domain && stage && now >= domainReady) { domainUntil = now + stage.durationMs / 1000; domainReady = now + DOMAIN.cooldownMs / 1000; }
    if (now < nextCast) { now += STEP; continue; }
    const { me, main } = meAt(), dist = Math.hypot(main.x - me.x, main.y - me.y);
    const skill = [...SKILL_ORDER].filter(k => ready[k] <= now && mp >= skills[k].mp && skills[k].scalePct && dist <= skills[k].range && !(weapon === 'Trượng' && k === 'r'))
      .sort((a, b) => skills[b].damage - skills[a].damage)[0];
    if (!skill) { now += STEP; continue; }
    const cast = grownCast({ weapon }, skill, { realm, layer: 1, inDomain: !!inDomain, skills: {} });
    mp -= cast.mp; ready[skill] = now + cast.cooldown / 1000; nextCast = now + COOLDOWN_MS.normal / 1000;
    const pool = mobs.filter(m => m.alive && splashMayHit({ boss: m.boss, event: false }, false));
    const targets = strikeTargets(weapon, skill, me, main, pool, !!inDomain);
    const who = { inDomain: !!inDomain, domainUntil: inDomain ? (now + 1) * 1000 : 0, realm: realmName, layer: 1, map: sample.map, id: 'me', x: me.x, y: me.y };
    const domains = inDomain ? [{ id: 'me', x: me.x, y: me.y, map: sample.map, radius: stage!.radius, until: domainUntil * 1000, family: 'damage' as const, realm, partyId: '' }] : [];
    targets.forEach((mob, i) => {
      const multiplier = strikeMultiplier(cast.multiplier, who, domains, now * 1000);
      hurt(mob, resolveDamage({ sharePct: strikeSharePct(i), defense, weapon, skill, power: stats.power, bonus: stats.bonus, multiplier, truePct: inDomain && realm >= 9 && skill === 'r' ? DOMAIN.r9TruePct : 0, hp: mob.hp }).hpDamage);
    });
    now += STEP;
  }
  return sum;
}

export function domainHourly() {
  return (['Thiên Tượng', 'Động Hư', 'Chí Tôn'] as const).flatMap(realm =>
    Object.keys(WEAPON_RULES).map(weapon => {
      const now = hourAt(realm, weapon, false), withDomain = hourAt(realm, weapon, true);
      const part = (k: keyof Hour) => now[k] ? withDomain[k] / now[k] : 0;
      return { realm, weapon, now, withDomain, ratio: { stones: part('stones'), cultivation: part('cultivation') } };
    }));
}

if (import.meta.main) {
  const rows = domainHourly(), pct = (x: number) => `${Math.round(x * 100)}%`;
  console.table(rows.map(x => ({ realm: x.realm, weapon: x.weapon, 'stones/h now': Math.round(x.now.stones), with: Math.round(x.withDomain.stones), stones: pct(x.ratio.stones), cultivation: pct(x.ratio.cultivation) })));
  const worst = rows.reduce((a, b) => (Math.max(b.ratio.stones, b.ratio.cultivation) > Math.max(a.ratio.stones, a.ratio.cultivation) ? b : a));
  console.log(`Worst: ${worst.realm} ${worst.weapon} stones ${pct(worst.ratio.stones)} cultivation ${pct(worst.ratio.cultivation)} (at most 120%)`);
  if (rows.some(x => Math.max(x.ratio.stones, x.ratio.cultivation) > 1.2)) process.exitCode = 1;
}
