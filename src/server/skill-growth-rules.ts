// Skill progression (#399, #401). Shared by the game, preview and test server.
import { isDuelMap } from './duel-rules.js';
import { FIELD } from './battlefield.js';
import { COOLDOWN_MS, SKILLS, STAFF_HEAL, TOP_LAYER, healSkill, layerNeed, plainCast, tribulationNeed, weaponSkills, type Cast } from './rules.js';
import { REALMS } from './stats.js';

export const STAGES = ['Khai Hồn', 'Ngưng Hồn', 'Luyện Phách', 'Thông Mạch', 'Hóa Linh', 'Quy Nguyên', 'Thiên Tượng', 'Động Hư', 'Chí Tôn'] as const;
export type Stage = { realm: number; layer: number };
export type Progression = Stage & { level: number; mutation?: string };
type Evolution = { cooldownCutPct?: number; drainPct?: number; healPct?: number; range?: number; mpCutPct?: number };

// Provisional tuning only. The extra domain bonus is a trial value on top of the R9 coefficient.
const MAX_LAYER = 9, MAX_LEVEL = 9, LEVEL_PCT = 1, DOMAIN_PCT = 5;
export const MUTATION_LEVELS = [3, 6, 9];
const BRANCH_PCT = 2; // per rank. The fastest normal attack still fits the 420 ms animation.
// Mutations stay on effects the live game already has: branch A raises damage or heal, branch B shortens the wait.
// Poison, armour pierce, splash and shield-break wait until #395, #396, #397 and #398 are all finished; #396 and #398
// are on this branch, but #395 and #397 are not, so those extras stay out of #401.
const STONES_PER_STEP = 20, HERBS_PER_STEP = 1;
const TIERS = [
  { through: 3, multiplier: 1 }, { through: 6, multiplier: 1.08 },
  { through: 8, multiplier: 1.16 }, { through: 9, multiplier: 1.25 },
];
const EVOLUTIONS: Record<string, Record<string, Evolution>> = {
  'Kiếm': { q: { cooldownCutPct: 10 } },
  'Đao': { q: { drainPct: 5 }, r: { drainPct: 5 } },
  'Trượng': { e: { healPct: 4 } },
  'Quyền': { e: { cooldownCutPct: 15 } },
  'Cung': { normal: { range: 20 }, q: { range: 20 } },
  'Quạt': { w: { mpCutPct: 30 } },
  'Thương': { r: { cooldownCutPct: 10 } },
  'Bút': { w: { cooldownCutPct: 12 } },
};

// In REALMS order, [new realm, first layer, last layer]. Ngưng Khí and the two final realms have special counters.
const BANDS = [
  [1, 1, 9],
  [2, 1, 4], [2, 5, 9], [3, 1, 4], [3, 5, 9], [4, 1, 4], [4, 5, 9],
  [5, 1, 3], [5, 4, 6], [5, 7, 9], [6, 1, 3], [6, 4, 6], [6, 7, 9],
  [7, 1, 3], [7, 4, 6], [7, 7, 9], [8, 1, 4], [8, 5, 9], [9, 1, 8], [9, 9, 9],
] as const;

export function stageOf(old: { realm: string; cultivation?: number; layer?: number; bridge?: number }): Stage {
  const i = REALMS.indexOf(old.realm);
  if (!BANDS[i]) throw new RangeError('Cảnh giới không hợp lệ');
  const [realm, first, last] = BANDS[i];
  const cultivation = Math.max(0, old.cultivation ?? 0);
  let fraction = cultivation / tribulationNeed(i);
  if (i === 0) {
    let layer = old.layer ?? 1;
    if (old.layer === undefined) while (layer < TOP_LAYER && cultivation >= layerNeed(layer)) layer++;
    fraction = (layer - 1) / TOP_LAYER;
  } else if (old.realm === 'Đại Thiên Tôn') {
    return { realm, layer: Math.min(last, first + Math.max(0, Math.floor(old.bridge ?? 0))) };
  }
  return { realm, layer: Math.min(last, first + Math.floor(Math.max(0, fraction) * (last - first + 1))) };
}

function check(value: number, max: number, what: string) {
  if (!Number.isInteger(value) || value < 1 || value > max) throw new RangeError(what);
}

export function breakthroughTier(realm: number) {
  check(realm, STAGES.length, 'Đại cảnh không hợp lệ');
  return TIERS.findIndex(t => realm <= t.through) + 1;
}

export function canAttemptBreakthrough(stage: Stage) {
  check(stage.realm, STAGES.length, 'Đại cảnh không hợp lệ');
  check(stage.layer, MAX_LAYER, 'Tầng không hợp lệ');
  return stage.layer === MAX_LAYER && stage.realm < STAGES.length;
}

/** The caller supplies the challenge outcome. Carry any existing skill progress into the next realm. */
export function attemptBreakthrough<T extends Stage>(stage: T, passed: boolean) {
  const ok = canAttemptBreakthrough(stage) && passed;
  return { ok, state: ok ? { ...stage, realm: stage.realm + 1, layer: 1 } : stage };
}

export type SkillDef = {
  id: string; name: string; weapon: string; realmReq: number; layerReq: number;
  element?: string; mechanism?: string; beastTrait?: string; ringTier?: number; ringQuality?: string;
  castTime?: number; cooldown: number; range: number; area?: number; scaling?: number;
  statusEffect?: string; vfxTier: number; animationState?: string; unlockQuest?: string; upgradeMaterial?: string;
  damage: number; mp: number; healPct?: number;
  mutationOptions: readonly [string, string]; realmEvolutions?: Evolution;
};

/** Derive all five slots from the current weapon tables. The two branch IDs carry no invented skill lore. */
export function skillDef(weapon: string, slot: string): SkillDef {
  if (!Object.hasOwn(SKILLS, weapon) || !Object.hasOwn(SKILLS[weapon], slot)) throw new RangeError('Chiêu không hợp lệ');
  const stats = weaponSkills(weapon)[slot], evolution = EVOLUTIONS[weapon]?.[slot];
  const staff = weapon === 'Trượng' && slot === 'r';
  return {
    id: weapon + ':' + slot, name: SKILLS[weapon][slot], weapon, realmReq: 1, layerReq: 1,
    damage: staff ? 0 : stats.damage, scaling: stats.scalePct / 100, mp: stats.mp, cooldown: COOLDOWN_MS[slot], range: stats.range,
    healPct: staff ? STAFF_HEAL.healPct : slot === 'e' ? healSkill(weapon).healPct : undefined,
    vfxTier: 1, mutationOptions: ['A', 'B'], realmEvolutions: evolution && { ...evolution },
  };
}

/** The highest level this skill may have at this stage, 0 while it is locked. */
export function levelCap(def: SkillDef, p: Progression) {
  check(p.realm, STAGES.length, 'Đại cảnh không hợp lệ');
  check(p.layer, MAX_LAYER, 'Tầng không hợp lệ');
  check(p.level, MAX_LEVEL, 'Cấp chiêu không hợp lệ');
  check(def.realmReq, STAGES.length, 'Đại cảnh mở chiêu không hợp lệ');
  check(def.layerReq, MAX_LAYER, 'Tầng mở chiêu không hợp lệ');
  if (p.realm < def.realmReq || (p.realm === def.realmReq && p.layer < def.layerReq)) return 0;
  return p.realm > def.realmReq ? MAX_LEVEL : p.layer;
}

type Change = { ok: true; state: Progression } | { ok: false; state: Progression; reason: string };

export function raiseSkill(def: SkillDef, p: Progression): Change {
  const cap = levelCap(def, p);
  if (p.level >= cap) return { ok: false, state: p, reason: cap ? 'Đã đạt trần cấp chiêu' : 'Chưa mở chiêu' };
  return { ok: true, state: { ...p, level: p.level + 1 } };
}

export function chooseMutation(def: SkillDef, p: Progression, branch: string): Change {
  if (p.level > levelCap(def, p) || p.level < MUTATION_LEVELS[0]) return { ok: false, state: p, reason: 'Chưa đủ cấp chọn nhánh' };
  if (!def.mutationOptions.includes(branch)) return { ok: false, state: p, reason: 'Nhánh không hợp lệ' };
  return { ok: true, state: { ...p, mutation: branch } };
}

export type SideEffect =
  | { kind: 'drain'; pct: number; noProc: true }
  | { kind: 'mutation'; branch: string; rank: number; noProc: true };

export function resolveSkillAtState(def: SkillDef, p: Progression, context: { inDomain?: boolean; source?: SideEffect } = {}) {
  if (p.level > levelCap(def, p)) throw new RangeError('Chưa mở chiêu hoặc vượt trần cấp chiêu');
  const tier = breakthroughTier(p.realm);
  const evolution = tier >= 2 ? def.realmEvolutions : undefined;
  const domain = tier === 4 && context.inDomain;
  const tierMultiplier = TIERS[tier - 1].multiplier * (1 + (p.level - 1) * LEVEL_PCT / 100) * (domain ? 1 + DOMAIN_PCT / 100 : 1);
  const effects: SideEffect[] = [];
  const rank = MUTATION_LEVELS.filter(level => level <= p.level).length;
  if (p.mutation !== undefined && (!rank || !def.mutationOptions.includes(p.mutation))) throw new RangeError('Nhánh không hợp lệ');
  if (!context.source?.noProc) {
    if (evolution?.drainPct) effects.push({ kind: 'drain', pct: evolution.drainPct, noProc: true });
    if (p.mutation !== undefined) effects.push({ kind: 'mutation', branch: p.mutation, rank, noProc: true });
  }
  const bonus = mutationBonus(p.mutation, rank);
  const multiplier = tierMultiplier * bonus.strength;
  return {
    multiplier, damage: def.damage * multiplier,
    healPct: scaledHeal((def.healPct ?? 0) + (evolution?.healPct ?? 0), (1 + (p.level - 1) * LEVEL_PCT / 100) * bonus.strength),
    cooldown: Math.round(def.cooldown * (100 - (evolution?.cooldownCutPct ?? 0)) / 100 * bonus.wait),
    mp: Math.round(def.mp * (100 - (evolution?.mpCutPct ?? 0)) / 100),
    range: def.range + (evolution?.range ?? 0), area: { radius: def.area, expanded: tier >= 3 },
    vfxTier: tier, effects, mutation: p.mutation,
  };
}

/** What a character has made of the five skills, by slot. A missing slot is at level 1 without a branch. */
export type Growth = Stage & { inDomain?: boolean; skills: Record<string, { level: number; mutation?: string }> };
const scaledHeal = (pct: number, strength: number) => Math.round(pct * strength * 100) / 100;
function mutationBonus(branch: string | undefined, rank: number) {
  const fraction = rank * BRANCH_PCT / 100;
  return { strength: branch === 'A' ? 1 + fraction : 1, wait: branch === 'B' ? 1 - fraction : 1 };
}
export const branchName = (healing: boolean, branch?: string) =>
  branch === 'A' ? (healing ? 'Hồi nhiều' : 'Đánh mạnh') : branch === 'B' ? (healing ? 'Hồi nhanh' : 'Đánh nhanh') : 'Chưa chọn';

/** The cast of a character with this growth, for castStats(). Base damage and its share of power stay those of the weapon. */
export function grownCast(who: { weapon: string; map?: string }, skill: string, growth: Growth): Cast {
  const plain = plainCast(who.weapon, skill);
  if (who.map === FIELD) return plain;
  const { realm, layer, inDomain } = growth, own = readLearned(growth.skills[skill]);
  if (who.map && isDuelMap(who.map)) {
    if (!own.mutation) return plain;
    const { strength, wait } = mutationBonus(own.mutation, 1);
    return { ...plain, multiplier: strength, cooldown: Math.round(plain.cooldown * wait), healPct: scaledHeal(plain.healPct, strength),
      notes: [['Nhánh', branchName(!!plain.healPct, own.mutation) + ' · không tính cấp và bậc']] };
  }
  const def = skillDef(who.weapon, skill);
  const cap = levelCap(def, { realm, layer, level: own.level });
  const live = cap && own.level > cap ? { ...own, level: cap, mutation: cap >= MUTATION_LEVELS[0] ? own.mutation : undefined } : own;
  const { multiplier, cooldown, mp, range, healPct, vfxTier, effects } = resolveSkillAtState(def, { realm, layer, ...live }, { inDomain });
  return {
    ...plain, multiplier, cooldown, mp, range, healPct, vfxTier: vfxTier as Cast['vfxTier'],
    drainPct: effects.reduce((sum, e) => e.kind === 'drain' ? sum + e.pct : sum, plain.drainPct),
    notes: [
      ['Đại cảnh', `${STAGES[realm - 1]} tầng ${layer} (R${realm}T${layer})`],
      ['Bậc', `${vfxTier}/${TIERS.length}${vfxTier === TIERS.length && inDomain ? ', trong Lĩnh Vực' : ''}`],
      ['Cấp chiêu', `${live.level}/${cap}`],
      ['Nhánh', live.mutation ? branchName(!!healPct, live.mutation) : live.level >= MUTATION_LEVELS[0] ? 'chưa chọn' : `mở ở cấp ${MUTATION_LEVELS[0]}`],
    ],
  };
}

/** Each quote is for a single revision of a single slot. Neither price nor target level comes from the client. */
export type Learned = { level: number; mutation?: string; revision?: number };
/** Saved skill rows that are missing or out of range count as level 1 with no branch, so old characters stay as they were. */
export function readLearned(raw: unknown): Learned {
  const row = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const level = Number.isInteger(row.level) && (row.level as number) >= 1 && (row.level as number) <= MAX_LEVEL ? row.level as number : 1;
  const mutation = (row.mutation === 'A' || row.mutation === 'B') && level >= MUTATION_LEVELS[0] ? row.mutation : undefined;
  const revision = Number.isInteger(row.revision) && (row.revision as number) >= 0 ? row.revision as number : undefined;
  return { level, ...(mutation ? { mutation } : {}), ...(revision !== undefined ? { revision } : {}) };
}
export type SkillChange = {
  action: 'raise' | 'choose'; branch?: string; next: Learned; stones: number; herbs: number;
};
export function skillChanges(def: SkillDef, stage: Stage, own: Learned): SkillChange[] {
  const p = { ...stage, ...own }, raise = raiseSkill(def, p);
  const changes: SkillChange[] = [];
  const revision = (own.revision ?? 0) + 1;
  const price = (steps: number) => ({ stones: steps * STONES_PER_STEP, herbs: steps * HERBS_PER_STEP });
  if (raise.ok) changes.push({ action: 'raise', ...price(own.level), next: { ...own, level: raise.state.level, revision } });
  for (const branch of def.mutationOptions) {
    if (branch === own.mutation || !chooseMutation(def, p, branch).ok) continue;
    const steps = own.mutation ? (MUTATION_LEVELS[0] - 1) / 2 : 0;
    changes.push({ action: 'choose', branch, ...price(steps), next: { ...own, mutation: branch, revision } });
  }
  return changes;
}
