// Soul rings: obtain and keep unused rings (issue #403). Absorption on a successful tribulation is #404; soul skills are #405.
// Pure rules shared by the room, REST, the character panel and the simulation.
import { REALMS } from './realms.js';
import { viNumber as vi } from './vi-format.js';

export const MAX_UNUSED_RINGS = 12;
export const RING_COUNT = 8;
export const HUNT_YEAR_CAP = 9999; // Ước Mãng Hoang: hunting never yields 10 000+ years

export const QUALITIES = ['Đồng', 'Ngân', 'Kim', 'Ngọc', 'Tinh'] as const;
export type Quality = typeof QUALITIES[number];
export type RingSource = 'hunt' | 'dungeon' | 'offer' | 'grant';
export type Fit = 'below' | 'standard' | 'safe' | 'over';

/** Slot n (1..8) is the ring used to enter stage n+1. R1 has none; R9 has eight. No ninth ring. */
export const RING_YEARS = [
  { slot: 1, enter: 'R2', standard: [100, 300] as const, safeMax: 400 },
  { slot: 2, enter: 'R3', standard: [300, 700] as const, safeMax: 900 },
  { slot: 3, enter: 'R4', standard: [700, 1500] as const, safeMax: 2000 },
  { slot: 4, enter: 'R5', standard: [1500, 4000] as const, safeMax: 5000 },
  { slot: 5, enter: 'R6', standard: [4000, 10_000] as const, safeMax: 12_000 },
  { slot: 6, enter: 'R7', standard: [10_000, 25_000] as const, safeMax: 30_000 },
  { slot: 7, enter: 'R8', standard: [25_000, 60_000] as const, safeMax: 70_000 },
  { slot: 8, enter: 'R9', standard: [60_000, 130_000] as const, safeMax: 150_000 },
] as const;

/** Provisional hunt and dungeon chances. Pity: after this many misses the next matching drop is certain. */
export const SOUL_DROP = {
  huntCommon: 12, huntBoss: 22, huntPity: 10,
  dungeon: 40, dungeonPity: 3,
} as const;

export type SoulBeast = {
  name: string; element: string; trait: string; years: readonly [number, number]; boss?: boolean;
};

/** Soul beasts that exist in world.ts. Hunt years stay under 10 000. Traits follow the story when it names them. */
export const SOUL_BEASTS: Record<string, SoulBeast> = {
  'Phong Điêu': { name: 'Phong Điêu', element: 'Phong', trait: 'Tốc độ, xé gió', years: [80, 450] },
  'Huyễn Điệp': { name: 'Huyễn Điệp', element: 'Phong', trait: 'Mê hoặc, phấn hoa', years: [100, 750] },
  'Cuồng Lang Sa Mạc': { name: 'Cuồng Lang Sa Mạc', element: 'Hỏa', trait: 'Cuồng bạo', years: [100, 900] },
  'Sa Hạt': { name: 'Sa Hạt', element: 'Thổ', trait: 'Độc', years: [800, 4500], boss: true },
  'Sương Ưng': { name: 'Sương Ưng', element: 'Băng', trait: 'Nhìn xa, bổ nhào', years: [1500, 7000], boss: true },
  'Tuyết Lang': { name: 'Tuyết Lang', element: 'Băng', trait: 'Truy kích', years: [700, 5000] },
  'Hỏa Tích Dịch': { name: 'Hỏa Tích Dịch', element: 'Hỏa', trait: 'Phun lửa, tái sinh', years: [1500, 9000], boss: true },
  'Cốt Ma': { name: 'Cốt Ma', element: 'Ám', trait: 'Hỗn loạn, xuyên phòng', years: [1000, 9999] },
  'Thiết Bối Hùng': { name: 'Thiết Bối Hùng', element: 'Thổ', trait: 'Sức mạnh, chịu đòn', years: [200, 3000] },
  'Thanh Xà Đầm': { name: 'Thanh Xà Đầm', element: 'Mộc', trait: 'Độc, quấn siết', years: [400, 6000] },
  'Lôi Vũ Ưng': { name: 'Lôi Vũ Ưng', element: 'Lôi', trait: 'Tốc độ, tia sét', years: [2000, 9999] },
};

export type SoulRing = {
  id: string; years: number; quality: Quality; element: string; trait: string;
  species: string; source: RingSource; slot?: number;
};

export type SoulPity = { hunt: number; dungeon: number };
export type SoulBag = { rings: SoulRing[]; hold: SoulRing[]; pity: SoulPity; grant: number };

export const qualityOf = (years: number): Quality =>
  years >= 100_000 ? 'Tinh' : years >= 10_000 ? 'Ngọc' : years >= 1000 ? 'Kim' : years >= 100 ? 'Ngân' : 'Đồng';

export const ringsPassed = (realm: string) => Math.max(0, REALMS.indexOf(realm));
export const nextRingSlot = (realm: string) => {
  const passed = ringsPassed(realm);
  return passed < RING_COUNT ? passed + 1 : 0;
};

export function ringFit(slot: number, years: number): Fit {
  const row = RING_YEARS[slot - 1];
  if (!row || !Number.isFinite(years) || years < 10) return 'over';
  if (years > row.safeMax) return 'over';
  if (years < row.standard[0]) return 'below';
  if (years <= row.standard[1]) return 'standard';
  return 'safe';
}

/** A ring is usable for the slot when it is not over the safe maximum. */
export const canFillSlot = (slot: number, years: number) => ringFit(slot, years) !== 'over';
/** Valid for pacing: at least the standard minimum and at most the safe maximum. */
export const validForSlot = (slot: number, years: number) => {
  const fit = ringFit(slot, years);
  return fit === 'standard' || fit === 'safe';
};

export function slotsFor(years: number): { slot: number; fit: Fit }[] {
  return RING_YEARS.map((row) => ({ slot: row.slot, fit: ringFit(row.slot, years) })).filter((x) => x.fit !== 'over');
}

export function slotText(years: number): string {
  const slots = slotsFor(years);
  if (!slots.length) return 'Không dùng được cho vòng nào';
  return slots.map(({ slot, fit }) => {
    const label = fit === 'standard' ? 'đúng chuẩn' : fit === 'safe' ? 'trong mức an toàn' : 'dưới chuẩn';
    return `vòng ${slot} (${label})`;
  }).join(', ');
}

export const isSoulBeast = (name: string) => Object.hasOwn(SOUL_BEASTS, name);
export const soulBeast = (name: string) => Object.hasOwn(SOUL_BEASTS, name) ? SOUL_BEASTS[name] : undefined;

const clampYears = (years: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(years)));

export function huntYears(name: string, random: () => number): number {
  const beast = soulBeast(name);
  if (!beast) return 0;
  const [lo, hi] = beast.years;
  const years = lo + random() * (hi - lo);
  return clampYears(years, lo, Math.min(hi, HUNT_YEAR_CAP));
}

export function dungeonYears(slot: number, random: () => number): number {
  const row = RING_YEARS[slot - 1];
  if (!row || slot < 6) return 0;
  const [lo, hi] = row.standard;
  return clampYears(lo + random() * (hi - lo), lo, Math.min(hi, row.safeMax));
}

export function makeRing(partial: Omit<SoulRing, 'quality' | 'id'> & { id?: string; quality?: Quality }): SoulRing {
  return { ...partial, id: partial.id ?? '', quality: partial.quality ?? qualityOf(partial.years) };
}

const GRANT_BEAST: Record<number, string> = {
  1: 'Phong Điêu', 2: 'Huyễn Điệp', 3: 'Tuyết Lang', 4: 'Sương Ưng',
  5: 'Hỏa Tích Dịch', 6: 'Cốt Ma', 7: 'Lôi Vũ Ưng', 8: 'Lôi Vũ Ưng',
};

/** Mid-standard ring given once for a slot the character already passed. */
export function standardRing(slot: number, id = `passed-${slot}`): SoulRing {
  const row = RING_YEARS[slot - 1];
  const years = Math.round((row.standard[0] + row.standard[1]) / 2);
  const species = GRANT_BEAST[slot] ?? 'Tuyết Lang';
  const beast = SOUL_BEASTS[species];
  return makeRing({
    id, years, element: beast.element, trait: beast.trait, species, source: 'grant', slot,
  });
}

export function emptyPity(): SoulPity { return { hunt: 0, dungeon: 0 }; }

export function readRing(raw: unknown): SoulRing | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const years = Number(r.years), species = typeof r.species === 'string' ? r.species : '';
  const id = typeof r.id === 'string' ? r.id : '';
  if (!id || !Number.isFinite(years) || years < 10) return undefined;
  const beast = soulBeast(species);
  const source: RingSource = r.source === 'dungeon' || r.source === 'offer' || r.source === 'grant' ? r.source : 'hunt';
  return makeRing({
    id, years: Math.round(years), species: species || 'Tuyết Lang',
    element: typeof r.element === 'string' ? r.element : beast?.element ?? 'Vô',
    trait: typeof r.trait === 'string' ? r.trait : beast?.trait ?? '',
    source, slot: Number.isInteger(r.slot) ? Number(r.slot) : undefined,
  });
}

export function readBag(state: any): SoulBag {
  const rings = Array.isArray(state?.soulRings) ? state.soulRings.map(readRing).filter((r: SoulRing | undefined): r is SoulRing => !!r) : [];
  const hold = Array.isArray(state?.soulRingHold) ? state.soulRingHold.map(readRing).filter((r: SoulRing | undefined): r is SoulRing => !!r) : [];
  const pity = state?.soulPity && typeof state.soulPity === 'object' ? state.soulPity : {};
  return {
    rings: rings.slice(0, MAX_UNUSED_RINGS),
    hold,
    pity: { hunt: Math.max(0, Math.floor(Number(pity.hunt) || 0)), dungeon: Math.max(0, Math.floor(Number(pity.dungeon) || 0)) },
    grant: Math.max(0, Math.floor(Number(state?.soulRingGrant) || 0)),
  };
}

export function writeBag(state: any, bag: SoulBag) {
  state.soulRings = bag.rings;
  state.soulRingHold = bag.hold;
  state.soulPity = bag.pity;
  state.soulRingGrant = bag.grant;
}

function readAbsorbed(raw: unknown): SoulRing[] {
  return Array.isArray(raw) ? raw.filter((r): r is SoulRing => !!readRing(r)) : [];
}

/** Once: granted rings whose slot is already passed become absorbed. Relog must not duplicate. */
export function absorbGranted(c: { realm: string; state: any }) {
  const passed = ringsPassed(c.realm);
  const absorbed = readAbsorbed(c.state?.absorbedRings ?? c.state?.soulAbsorbed).map((r) => readRing(r)!).filter(Boolean);
  const have = new Set(absorbed.map((r) => r.id));
  let bag = grantPassed(c.realm, readBag(c.state));
  const take = (list: SoulRing[]) => list.filter((ring) => {
    if (ring.source !== 'grant' || !ring.slot || ring.slot > passed || have.has(ring.id)) return true;
    absorbed.push(ring); have.add(ring.id); return false;
  });
  bag = takeHold({ ...bag, rings: take(bag.rings), hold: take(bag.hold) });
  writeBag(c.state, bag);
  c.state.absorbedRings = absorbed;
  c.state.soulAbsorbed = absorbed;
}

/** Place a new unused ring. Full bags keep it in hold so nothing is lost in silence. */
export function receiveRing(bag: SoulBag, ring: SoulRing): { bag: SoulBag; held: boolean } {
  if (bag.rings.length < MAX_UNUSED_RINGS) return { bag: { ...bag, rings: [...bag.rings, ring] }, held: false };
  return { bag: { ...bag, hold: [...bag.hold, ring] }, held: true };
}

export function discardRing(bag: SoulBag, id: string): SoulBag {
  const rings = bag.rings.filter((r) => r.id !== id);
  if (rings.length === bag.rings.length) return bag;
  const next = { ...bag, rings };
  return takeHold(next);
}

export function takeHold(bag: SoulBag): SoulBag {
  const rings = [...bag.rings], hold = [...bag.hold];
  while (rings.length < MAX_UNUSED_RINGS && hold.length) rings.push(hold.shift()!);
  return { ...bag, rings, hold };
}

/** Once: give standard rings for every slot already passed. Relog must not add them again. */
export function grantPassed(realm: string, bag: SoulBag): SoulBag {
  const passed = ringsPassed(realm);
  if (bag.grant >= passed) return takeHold(bag);
  let next = { ...bag, rings: [...bag.rings], hold: [...bag.hold] };
  for (let slot = bag.grant + 1; slot <= passed; slot++) {
    if (next.rings.some((r) => r.id === `passed-${slot}`) || next.hold.some((r) => r.id === `passed-${slot}`)) continue;
    next = receiveRing(next, standardRing(slot)).bag;
  }
  next.grant = passed;
  return takeHold(next);
}

export function huntChance(monster: { name: string; boss?: boolean }): number {
  if (!isSoulBeast(monster.name)) return 0;
  return monster.boss || soulBeast(monster.name)?.boss ? SOUL_DROP.huntBoss : SOUL_DROP.huntCommon;
}

export type HuntShare = { pity: number; damage: number };

/** One roll for the dead beast. Pity of any contributor forces the drop; the ring still goes to one player. */
export function rollHuntDrop(monster: { name: string; boss?: boolean }, shares: HuntShare[], random: () => number):
  { ring?: Omit<SoulRing, 'id'>; finder: number; pityForced: boolean } {
  const chance = huntChance(monster);
  if (!chance || !shares.length) return { finder: -1, pityForced: false };
  const forced = shares.some((s) => s.pity >= SOUL_DROP.huntPity);
  if (!forced && random() * 100 >= chance) return { finder: -1, pityForced: false };
  const years = huntYears(monster.name, random);
  const beast = soulBeast(monster.name)!;
  const ring = makeRing({ years, element: beast.element, trait: beast.trait, species: beast.name, source: 'hunt' });
  const pityAt = shares.map((s, i) => s.pity >= SOUL_DROP.huntPity ? i : -1).filter((i) => i >= 0);
  const pool = pityAt.length ? pityAt : shares.map((_, i) => i);
  const weights = pool.map((i) => Math.max(0, shares[i].damage));
  const pick = pickIndex(weights, random);
  return { ring, finder: pool[pick] ?? 0, pityForced: forced };
}

export function afterHuntPity(pity: number, gotRing: boolean): number {
  return gotRing ? 0 : pity + 1;
}

export function neededDungeonSlot(realm: string): number {
  const slot = nextRingSlot(realm);
  return slot >= 6 ? slot : 0;
}

export function rollDungeonRing(realm: string, pity: number, random: () => number):
  { ring?: Omit<SoulRing, 'id'>; pity: number } {
  const slot = neededDungeonSlot(realm);
  if (!slot) return { pity };
  const forced = pity >= SOUL_DROP.dungeonPity;
  if (!forced && random() * 100 >= SOUL_DROP.dungeon) return { pity: pity + 1 };
  const years = dungeonYears(slot, random);
  const offer = random() < 0.5;
  const beast = offer
    ? { name: 'Hiến Hoàn', element: slot === 6 ? 'Mộc' : 'Vô', trait: 'Hoàn Ấn tự nguyện' }
    : { name: 'Cổ Hoàn', element: slot === 8 ? 'Vô' : 'Ám', trait: 'Tàn niệm chủ cũ' };
  return {
    ring: makeRing({ years, element: beast.element, trait: beast.trait, species: beast.name, source: offer ? 'offer' : 'dungeon', slot }),
    pity: 0,
  };
}

function pickIndex(weights: number[], random: () => number): number {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return 0;
  let at = random() * sum;
  const i = weights.findIndex((w) => (at -= w) < 0);
  return i < 0 ? weights.length - 1 : i;
}

export function ringLine(ring: SoulRing): string {
  return `${ring.quality} hoàn · ${vi(ring.years)} năm · ${ring.element} · ${ring.trait}`;
}

export function sheetRing(ring: SoulRing) {
  return { ...ring, quality: ring.quality, slots: slotsFor(ring.years), slotText: slotText(ring.years), line: ringLine(ring) };
}
