import { weaponDamage } from '../server/defense-rules';
// What the damage meter (?dps=1) counts. Pure numbers, drawn by damage-meter-panel.ts.
import type { HitTier } from '../server/damage-rules';
import type { VfxMessage } from '../server/vfx';

/** Fields of the `vfx` message the meter reads, and when it came. A new breakdown that needs one more (damage type…)
 *  adds it to the Pick: the panel already hands over the whole message. Everything but the skill is optional there. */
export type MeterHit = { at: number; overTime?: boolean; side?: boolean } & Pick<VfxMessage, 'skill' | 'hpDamage' | 'absorbedByShield' | 'burst' | 'hitTier' | 'trueShare'> & { weapon?: string };

/** One way to split the damage. `part` names the row a hit belongs to, undefined leaves the hit out of this breakdown. */
type Breakdown = { id: string; rows: readonly string[]; part: (hit: MeterHit) => string | undefined };
const SKILL_ROWS: Record<string, string> = { normal: 'Thường', q: 'Q', w: 'W', r: 'R' };
const TIER_ROWS: Record<HitTier, string> = { normal: 'Bậc thường', crit: 'Chí mạng', super: 'Cực chí mạng' };
/** `rows` are shown even at zero, others appear with their first hit. One more entry is one more block on the panel. */
export const BREAKDOWNS: readonly Breakdown[] = [
  { id: 'skill', rows: Object.values(SKILL_ROWS), part: hit => SKILL_ROWS[hit.skill] ?? hit.skill },
  { id: 'type', rows: ['Vật lý', 'Hồn lực', 'Chân thương'], part: hit => hit.weapon && weaponDamage(hit.weapon).type },
  { id: 'time', rows: ['Trực tiếp', 'Theo thời gian'], part: hit => hit.overTime ? 'Theo thời gian' : 'Trực tiếp' },
  { id: 'tier', rows: Object.values(TIER_ROWS), part: hit => hit.hitTier && TIER_ROWS[hit.hitTier] },
  { id: 'splash', rows: ['Mục tiêu chính', 'Các con khác'], part: hit => hit.side ? 'Các con khác' : 'Mục tiêu chính' },
];

export const PAUSE_MS = 3000; // a longer rest is not part of the fight
const MIN_FIGHT_MS = 1000; // one or two quick blows are not yet a rate: they count as one second

type Sum = { damage: number; hits: number };
export type Meter = { shield: number; total: number; fightMs: number; lastAt?: number; parts: Record<string, Map<string, Sum>> };
export const newMeter = (): Meter => ({ shield: 0, total: 0, fightMs: 0, parts: Object.fromEntries(BREAKDOWNS.map(b => [b.id, new Map(b.rows.map(row => [row, { damage: 0, hits: 0 }]))])) });

/** Adds a hit in the order they came. Messages that took no health from anything (heals, misses) have no `hpDamage` and do not count. */
export function addHit(meter: Meter, hit: MeterHit) {
  const { hpDamage } = hit;
  if (hpDamage === undefined) return;
  const gap = hit.at - (meter.lastAt ?? hit.at);
  if (gap <= PAUSE_MS) meter.fightMs += gap;
  meter.lastAt = hit.at;
  meter.total += hpDamage;
  meter.shield += hit.absorbedByShield ?? 0;
  for (const { id, part } of BREAKDOWNS) {
    const row = part(hit); if (row === undefined) continue;
    const sum = meter.parts[id].get(row) ?? { damage: 0, hits: 0 };
    const pure = id === 'type' ? Math.round(hpDamage * (hit.trueShare ?? 0)) : 0;
    if (pure) {
      const bypass = meter.parts[id].get('Chân thương')!;
      bypass.damage += pure; bypass.hits++;
    }
    sum.damage += hpDamage - pure; sum.hits++;
    meter.parts[id].set(row, sum);
  }
  // The ticks a strike set off count for that strike, and as damage over time.
  if (hit.burst) addHit(meter, { at: hit.at, weapon: hit.weapon, skill: hit.skill, absorbedByShield: hit.burst.absorbedByShield, hpDamage: hit.burst.hpDamage, overTime: true, side: hit.side });
}

export type Report = {
  total: number; seconds: number; perSecond: number;
  parts: { id: string; rows: (Sum & { label: string; percent: number })[] }[];
};
export function report({ total, fightMs, parts }: Meter): Report {
  return {
    total, seconds: fightMs / 1000, perSecond: total / (Math.max(fightMs, MIN_FIGHT_MS) / 1000),
    parts: BREAKDOWNS.map(({ id }) => ({ id, rows: [...parts[id]].map(([label, sum]) => ({ label, ...sum, percent: total ? sum.damage / total * 100 : 0 })) })),
  };
}
