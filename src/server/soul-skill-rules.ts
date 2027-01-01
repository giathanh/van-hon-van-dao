import { QUALITIES, readRing, ringsPassed, type SoulRing } from './soul-ring-rules.js';
import { resolveDamage } from './damage-rules.js';
import { FIELD } from './battlefield.js';
import { isDuelMap } from './duel-rules.js';
import type { Cast } from './rules.js';

export const SOUL_CORES = {
  'Kiếm': ['Tốc Kích', 'hồi nhanh hơn 15%', 0.85],
  'Đao': ['Tích Tụ', 'tích lực lâu hơn 20% để đánh mạnh hơn', 1.2],
  'Trượng': ['Chuyển Hóa', 'chuyển 4% sát thương thành máu', 1],
  'Quyền': ['Phản Chấn', 'phản thêm 10% khi bản thân mất máu', 1],
  'Cung': ['Đánh Dấu', 'thêm 10% lên quái dưới nửa máu', 1],
  'Quạt': ['Cộng Hưởng', 'thêm 10% lên quái đang chịu sát thương theo thời gian', 1],
  'Thương': ['Xung Phong', 'thêm 10% khi đánh xa hơn 100 bước', 1],
  'Bút': ['Lĩnh Địa', 'thêm 10% khi đánh trong 80 bước', 1],
} as const;
export const SOUL_TRAITS = ['Truy Kích', 'Độc', 'Giáp Cứng', 'Tốc Độ'] as const;
const TRAIT_TEXT = ['gọi thú đánh bồi 8%', 'để lại độc gây thêm 10% sau một giây', 'hút thêm 5% máu', 'hồi nhanh hơn 10%'];
const ROLES = [
  ['Kích', 'tấn công', 6000, 6.4], ['Phược', 'làm chậm', 8000, 5.5],
  ['Hộ', 'hút 8% máu', 9000, 5.5], ['Phá', 'giáng đòn mạnh', 11000, 6.6],
] as const;
const STORY_POWER = [1, 1.4, 2, 2.8, 4];
export const soulTrait = (text: string) => /độc|phấn hoa/i.test(text) ? 1 : /giáp|chịu đòn|tái sinh/i.test(text) ? 2 : /tốc độ|xé gió/i.test(text) ? 3 : 0;

export function soulSkill(weapon: string, ring: SoulRing, duel = false) {
  const slot = ring.slot;
  if (!slot || !Number.isInteger(slot) || slot < 1 || slot > 5 || !Object.hasOwn(SOUL_CORES, weapon)) return;
  const [core, effect, tempo] = SOUL_CORES[weapon as keyof typeof SOUL_CORES];
  const trait = soulTrait(ring.trait);
  const rank = duel ? 0 : Math.max(0, QUALITIES.indexOf(ring.quality));
  const growth = STORY_POWER[rank] - 1;
  const passive = slot === 5;
  const [role, action, ms, share] = ROLES[slot - 1] ?? ROLES[0];
  const name = [core, SOUL_TRAITS[trait], passive ? 'Tâm' : role].join(' · ');
  const passivePct = passive ? 5 + Math.round(growth / 2) : 0;
  // Compress the story scale: even the highest quality should leave weapon attacks dominant.
  const baseMs = ms * tempo * (trait === 3 ? 0.9 : 1);
  const cooldown = passive ? 0 : Math.round(baseMs * (1 - growth * 0.015));
  const seconds = passive ? 0 : baseMs / 1000 * share / 100 * (1 + growth * 0.035);
  const text = passive ? `Luôn tăng ${passivePct}% sát thương chiêu vũ khí.`
    : `Đánh một mục tiêu, ${action}, ${effect}, ${TRAIT_TEXT[trait]}.`;
  return { slot, name, text, trait, cooldown, seconds, passivePct,
    drain: (slot === 3 ? 8 : 0) + (weapon === 'Trượng' ? 4 : 0) + (trait === 2 ? 5 : 0) };
}
export type SoulSkill = NonNullable<ReturnType<typeof soulSkill>>;
export type SoulBook = { rings: SoulRing[]; equipped: number[] };
export function soulBook(realm: string, state: { soulAbsorbed?: unknown; absorbedRings?: unknown; soulSlots?: unknown }): SoulBook {
  const raw = state.soulAbsorbed ?? state.absorbedRings;
  const rings: SoulRing[] = [];
  if (Array.isArray(raw)) for (const value of raw) {
    const ring = readRing(value);
    if (ring?.slot && ring.slot > 0 && ring.slot <= Math.min(5, ringsPassed(realm)) && !rings.some(r => r.slot === ring.slot)) rings.push(ring);
  }
  const choices = Array.isArray(state.soulSlots) ? state.soulSlots : [];
  const active = rings.map(r => r.slot!).filter(slot => slot < 5).sort((a, b) => a - b);
  const equipped: number[] = [];
  for (const i of [0, 1]) {
    const slot = choices[i];
    equipped.push(active.includes(slot) && !equipped.includes(slot) ? slot : 0);
  }
  for (const i of [0, 1]) if (!equipped[i]) equipped[i] = active.find(n => !equipped.includes(n)) ?? 0;
  return { rings, equipped };
}

type Fighter = { weapon: string; map?: string; soulBook?: string };
const cache = new WeakMap<Fighter, { key: string; slots: (SoulSkill | undefined)[] }>();
export function soulSlots(who: Fighter) {
  if (!who.soulBook || who.map === FIELD) return [];
  const duel = isDuelMap(who.map ?? '');
  const key = who.soulBook + who.weapon + duel;
  const stored = cache.get(who);
  if (stored?.key === key) return stored.slots;
  const { rings, equipped } = JSON.parse(who.soulBook) as SoulBook;
  const slots = [...equipped, 5].map(n => {
    const ring = rings.find(r => r.slot === n);
    return ring && soulSkill(who.weapon, ring, duel);
  });
  cache.set(who, { key, slots });
  return slots;
}

// Express the budget as seconds of the character's sustained weapon rotation, using the live growth and branch rules.
export function soulMultiplier(who: Fighter & { power: number; bonus: number }, soul: SoulSkill, cast: (skill: string) => Cast) {
  const strike = (skill: string, multiplier: number) => resolveDamage({ weapon: who.weapon, power: who.power, bonus: who.bonus, skill, multiplier }).finalDamage;
  let dps = 0;
  for (const skill of ['normal', 'q', 'w', 'r']) {
    const c = cast(skill);
    dps += strike(skill, c.multiplier) * 1000 / c.cooldown;
  }
  return soul.seconds * dps / strike('normal', 1);
}
export function soulBonus(weapon: string, distance: number, target: { hp: number; maxHp: number; wounds: string }) {
  return (weapon === 'Cung' && target.hp * 2 < target.maxHp) || (weapon === 'Quạt' && target.wounds) ||
    (weapon === 'Thương' && distance > 100) || (weapon === 'Bút' && distance <= 80) ? 1.1 : 1;
}
export type SoulProc = { kind: 'summon' | 'reflect' | 'drain' | 'poison'; amount: number; noProc: true };
export function soulProcs(hit: { amount: number; noProc?: boolean }, skill: SoulSkill, weapon: string, wounded: boolean) {
  const procs: SoulProc[] = [];
  if (hit.noProc || hit.amount <= 0) return procs;
  const add = (kind: SoulProc['kind'], pct: number) => {
    const amount = Math.floor(hit.amount * pct / 100);
    if (amount > 0) procs.push({ kind, amount, noProc: true });
  };
  if (weapon === 'Quyền' && wounded) add('reflect', 10);
  if (skill.trait === 0) add('summon', 8);
  if (skill.trait === 1) add('poison', 10);
  add('drain', skill.drain);
  return procs;
}
