// node design/mo-phong-hon-hoan.ts
// Average player: does a valid ring for each of the 8 slots appear before cultivation is enough to tribulate?
import { BOSS_RESPAWN_MS, MOB_RESPAWN_MS, MONSTERS } from '../dist-server/world.js';
import { REALMS } from '../dist-server/stats.js';
import { LAYER_CULTIVATION, TOP_LAYER, huntDailyCap, killCultivation, layerNeed, tribulationNeed } from '../dist-server/rules.js';
import {
  RING_COUNT, RING_YEARS, SOUL_BEASTS, SOUL_DROP, afterHuntPity, isSoulBeast, rollDungeonRing, rollHuntDrop, validForSlot,
} from '../dist-server/soul-ring-rules.js';
import { combatLevel } from '../dist-server/realms.js';
import { seeded } from './mo-phong-roi-do.ts';

const RUNS = 400, FIGHT_S = 8, DUNGEON_MIN = 10;

function hoursToTribulate(realmIndex: number): number {
  let need = 0;
  for (let layer = 1; layer < TOP_LAYER; layer++) need += layerNeed(layer, realmIndex);
  need += tribulationNeed(realmIndex);
  const perHour = Math.max(1, huntDailyCap(REALMS[realmIndex]) / 2);
  return need / perHour;
}

function huntMap(slot: number): string {
  const cap = combatLevel(REALMS[slot - 1], 9) + 2;
  const maps = [...new Set(MONSTERS.filter((m) => isSoulBeast(m.name) && m.level <= cap).map((m) => m.map))];
  const ranked = maps.map((map) => {
    const beasts = MONSTERS.filter((m) => m.map === map && isSoulBeast(m.name) && m.level <= cap);
    const fit = beasts.filter((m) => {
      const years = SOUL_BEASTS[m.name].years;
      return validForSlot(slot, years[0]) || validForSlot(slot, years[1]) || (years[0] < RING_YEARS[slot - 1].standard[0] && years[1] >= RING_YEARS[slot - 1].standard[0]);
    }).length;
    return { map, fit, n: beasts.length };
  });
  ranked.sort((a, b) => b.fit - a.fit || b.n - a.n);
  return ranked[0]?.map ?? MONSTERS.find((m) => isSoulBeast(m.name))?.map ?? 'sect';
}

function killsPerHour(map: string): { name: string; boss: boolean; perHour: number }[] {
  const groups = new Map<string, { name: string; boss: boolean; n: number }>();
  for (const m of MONSTERS.filter((x) => x.map === map && isSoulBeast(x.name))) {
    const key = m.name, cur = groups.get(key) ?? { name: m.name, boss: !!m.boss, n: 0 };
    cur.n++; groups.set(key, cur);
  }
  return [...groups.values()].map((g) => {
    const cycle = (g.boss ? BOSS_RESPAWN_MS : MOB_RESPAWN_MS) / 1000 + FIGHT_S;
    return { name: g.name, boss: g.boss, perHour: g.n * 3600 / cycle };
  });
}

function huntUntil(slot: number, hours: number, random: () => number) {
  const beasts = killsPerHour(huntMap(slot));
  const total = beasts.reduce((s, b) => s + b.perHour, 0) || 1;
  const kills = Math.max(1, Math.round(total * hours));
  let pity = 0, got = false;
  for (let i = 0; i < kills && !got; i++) {
    let at = random() * total, beast = beasts[0];
    for (const b of beasts) { at -= b.perHour; if (at <= 0) { beast = b; break; } }
    const drop = rollHuntDrop(beast, [{ pity, damage: 1 }], random);
    const hit = Boolean(drop.ring && validForSlot(slot, drop.ring.years));
    pity = afterHuntPity(pity, Boolean(drop.ring));
    if (hit) got = true;
  }
  return got;
}

function dungeonUntil(slot: number, hours: number, random: () => number) {
  const chests = Math.max(1, Math.floor(hours * 60 / DUNGEON_MIN));
  const realm = REALMS[slot - 1];
  let pity = 0;
  for (let i = 0; i < chests; i++) {
    const drop = rollDungeonRing(realm, pity, random);
    pity = drop.pity;
    if (drop.ring && validForSlot(slot, drop.ring.years)) return true;
  }
  return false;
}

export function ringPace(runs = RUNS) {
  return RING_YEARS.map((row) => {
    const hours = hoursToTribulate(row.slot - 1);
    const random = seeded(4030 + row.slot);
    let ok = 0;
    for (let i = 0; i < runs; i++) {
      const hit = row.slot >= 6 ? dungeonUntil(row.slot, hours, random) : huntUntil(row.slot, hours, random);
      if (hit) ok++;
    }
    return { slot: row.slot, enter: row.enter, hours: Math.round(hours * 10) / 10, readyPct: Math.round(1000 * ok / runs) / 10 };
  });
}

if (import.meta.main) {
  const rows = ringPace();
  console.table(rows);
  const late = rows.filter((r) => r.readyPct < 90);
  if (late.length) {
    console.error('Average player still missing a valid ring before cultivation:', late.map((r) => r.slot).join(', '));
    process.exitCode = 1;
  } else console.log(`All ${RING_COUNT} rings: at least 90% of average players hold a valid ring before tribulation. Hunt pity ${SOUL_DROP.huntPity}, dungeon pity ${SOUL_DROP.dungeonPity}. LAYER ${LAYER_CULTIVATION}, kill cult sample ${killCultivation(4)}.`);
}
