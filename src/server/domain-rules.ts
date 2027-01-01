// Lĩnh Vực from Thiên Tượng (issue #406). Shared by the room, the HUD and the simulations.
// Pure besides stageOf and arenaName. Provisional numbers live only in DOMAIN.
import { arenaName } from './duel-rules.js';
import { sameChannel } from './map-channels.js';
import { stageOf } from './realms.js';

export type DomainFamily = 'slow' | 'heal' | 'damage';
export type Point = { x: number; y: number };

/** One table to change. R8 keeps the R7 radius, duration and area; R9 grows those and adds the damage share. */
export const DOMAIN = {
  unlock: 7, // Thiên Tượng
  cooldownMs: 60_000,
  areaPct: 20, // hit area of skills while the caster stands in their own domain
  r9DamagePct: 15,
  r9TruePct: 20, // of R, at R9, in the caster's own domain; never below the weapon's own true share
  pullFrom: 8, // Động Hư
  pullPx: 80, // "a short way" toward the centre
  slowPct: 30,
  bossSlowPct: 15, // half
  healPct: 2, // of max HP, once per healEveryMs, party in the zone, strongest domain only
  healEveryMs: 1100,
  familyDamagePct: 8, // the damage family's own bonus, any open domain from R7
  defaultFamily: 'slow' as DomainFamily, // no Ý Cảnh: still open, and say so
  stages: {
    7: { radius: 220, durationMs: 8_000 },
    8: { radius: 220, durationMs: 8_000 },
    9: { radius: 320, durationMs: 10_000 },
  } as Record<number, { radius: number; durationMs: number }>,
};

/** The eight Ý Cảnh, three families. Names match YI_JING in stats.ts. */
export const YI_JING_FAMILY: Record<string, DomainFamily> = {
  'Cấm Chế': 'slow', 'Thời Gian': 'slow', 'Không Gian': 'slow',
  'Nhân Quả': 'heal', 'Luân Hồi': 'heal', 'Chân Giả': 'heal',
  'Sinh Tử': 'damage', 'Sát Lục': 'damage',
};

export const FAMILY_TEXT: Record<DomainFamily, string> = {
  slow: 'làm chậm quái',
  heal: 'hồi máu đồng đội',
  damage: 'tăng sát thương của mình',
};

export function familyOf(yiJing?: string): DomainFamily {
  return yiJing && Object.hasOwn(YI_JING_FAMILY, yiJing) ? YI_JING_FAMILY[yiJing] : DOMAIN.defaultFamily;
}

export function realmOf(who: { realm?: string; layer?: number; cultivation?: number }): number {
  try { return stageOf({ realm: who.realm ?? '', layer: who.layer, cultivation: who.cultivation }).realm; }
  catch { return 0; }
}

export function canOpenDomain(who: { realm?: string; layer?: number; cultivation?: number; map?: string }): string | undefined {
  if (who.map && arenaName(who.map)) return 'Không dùng được Lĩnh Vực trong ' + arenaName(who.map);
  if (realmOf(who) < DOMAIN.unlock) return 'Cần Thiên Tượng Cảnh để mở Lĩnh Vực';
  return undefined;
}

export function domainStage(realm: number) {
  if (realm < DOMAIN.unlock) return undefined;
  return DOMAIN.stages[Math.min(9, realm)] ?? DOMAIN.stages[9];
}

export function inOwnDomain(p: { inDomain?: boolean; domainUntil?: number }, now = Date.now()) {
  return !!p.inDomain && (!p.domainUntil || now < p.domainUntil);
}

export function covers(centre: Point, radius: number, p: Point) {
  return Math.hypot(p.x - centre.x, p.y - centre.y) <= radius + 1e-6;
}

export type OpenDomain = {
  id: string; x: number; y: number; map: string; channel?: number;
  radius: number; until: number; family: DomainFamily; realm: number; partyId: string;
};

/** Strongest matching effect only: overlapping domains never add up. */
export function strongestSlow(domains: Iterable<OpenDomain>, mob: Point & { map: string; channel?: number; boss?: boolean }, now: number) {
  let best = 0;
  for (const d of domains) {
    if (now >= d.until || d.family !== 'slow' || d.map !== mob.map || !sameChannel(d, mob)) continue;
    if (!covers(d, d.radius, mob)) continue;
    best = Math.max(best, mob.boss ? DOMAIN.bossSlowPct : DOMAIN.slowPct);
  }
  return best;
}

export function strongestHeal(domains: Iterable<OpenDomain>, who: Point & { id?: string; map: string; channel?: number; partyId?: string }, now: number) {
  let best = 0;
  for (const d of domains) {
    if (now >= d.until || d.family !== 'heal' || d.map !== who.map || !sameChannel(d, who)) continue;
    const ally = who.id === d.id || (!!who.partyId && who.partyId === d.partyId);
    if (!ally || !covers(d, d.radius, who)) continue;
    best = Math.max(best, DOMAIN.healPct);
  }
  return best;
}

export function familyDamagePct(domains: Iterable<OpenDomain>, who: Point & { id?: string; map: string; channel?: number }, now: number) {
  let best = 0;
  for (const d of domains) {
    if (now >= d.until || d.family !== 'damage' || d.id !== who.id || !sameChannel(d, who)) continue;
    if (!covers(d, d.radius, who)) continue;
    best = Math.max(best, DOMAIN.familyDamagePct);
  }
  return best;
}

export function r9Bonus(who: { inDomain?: boolean; domainUntil?: number; realm?: string; layer?: number }, now = Date.now()) {
  return inOwnDomain(who, now) && realmOf(who) >= 9 ? DOMAIN.r9DamagePct : 0;
}

export function r9TruePct(skill: string, who: { inDomain?: boolean; domainUntil?: number; realm?: string; layer?: number }, now = Date.now()) {
  return skill === 'r' && inOwnDomain(who, now) && realmOf(who) >= 9 ? DOMAIN.r9TruePct : 0;
}

export function strikeMultiplier(base: number, who: { inDomain?: boolean; domainUntil?: number; realm?: string; layer?: number; map?: string; channel?: number; id?: string; x?: number; y?: number }, domains: Iterable<OpenDomain>, now = Date.now()) {
  const family = who.x !== undefined && who.y !== undefined && who.map
    ? familyDamagePct(domains, { id: who.id, x: who.x, y: who.y, map: who.map, channel: who.channel }, now) : 0;
  return base * (1 + r9Bonus(who, now) / 100) * (1 + family / 100);
}

/** Destination of a pull, or the start if nothing legal is closer. `ok` is terrain, houses, water and camp bounds. */
export function pulledTo(from: Point, centre: Point, px: number, ok: (to: Point) => boolean): Point {
  const d = Math.hypot(centre.x - from.x, centre.y - from.y);
  if (!d) return from;
  for (const step of [px, px / 2, px / 4]) {
    const k = Math.min(step, d) / d;
    const to = { x: from.x + (centre.x - from.x) * k, y: from.y + (centre.y - from.y) * k };
    if (ok(to)) return to;
  }
  return from;
}

export function mayPull(mob: { boss?: boolean; returning?: boolean; hidden?: boolean; alive?: boolean }, realm: number) {
  return realm >= DOMAIN.pullFrom && !!mob.alive && !mob.boss && !mob.returning && !mob.hidden;
}

export function domainRefusal(who: { realm?: string; layer?: number; cultivation?: number; map?: string }, cooling: boolean) {
  return canOpenDomain(who) ?? (cooling ? 'Lĩnh Vực đang hồi' : undefined);
}
