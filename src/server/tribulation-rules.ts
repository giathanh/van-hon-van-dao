// Tribulation challenge (#404). Pure rules shared by the room, REST and the client.
// Provisional numbers live in TRIBULATION so a later pass can retune them in one place.
import { REALMS, TOP_LAYER } from './realms.js';
import { tribulationLack, tribulationNeed } from './rules.js';
import { RING_YEARS, nextRingSlot, validForSlot, type SoulRing } from './soul-ring-rules.js';
import { viNumber as vi } from './vi-format.js';

export const TRIAL_PREFIX = 'bicanh:thienkiep-';
export const isTrial = (map: string) => map.startsWith(TRIAL_PREFIX);
export const isTribulation = isTrial;
export const CHALLENGE_MS = 20_000;

/** One table of provisional trial numbers. Stage index is 0 for Khai Hồn. */
export const TRIBULATION = {
  durationMs: CHALLENGE_MS,
  warningMs: [1_700, 1_600, 1_500, 1_350, 1_250, 1_150, 1_050, 1_000] as const,
  intervalMs: [2_500, 2_300, 2_100, 1_900, 1_750, 1_600, 1_500, 1_400] as const,
  bolts: [1, 1, 1, 2, 2, 2, 3, 3] as const,
  radius: [118, 112, 106, 100, 94, 90, 86, 82] as const,
  boltDamagePct: 28, // of trial max health; four standing hits end a bare R1 attempt
  cloneFrom: 3, // R4 Thông Mạch and later
  cloneHit: 14,
  cloneHp: 2_400,
  cloneEveryMs: 1_400,
  pillHp: 48,
  daoTamHp: 10,
  woundMs: 10 * 60_000,
  woundDamagePct: 15,
  failLossPct: 30,
  meditateGateMs: 60_000,
  honorNeed: 30,
  arrival: { x: 800, y: 850 },
} as const;

export type PendingTrial = {
  id: string;
  ringId: string;
  pill: boolean;
  before: { hp: number; mp: number; map: string; x: number; y: number };
};

export type TrialLook = {
  realm: string; layer: number; cultivation: number; honor: number;
  yiJing?: string; kienTuongMs?: number; daoTam?: number; pill?: boolean;
  rings: SoulRing[]; woundUntil?: number;
};

export type Lightning = { at: number; radius: number; warningMs: number; damagePct: number };

export const stageIndex = (realm: string) => Math.max(0, REALMS.indexOf(realm));

export function trialPlan(realm: string) {
  const i = Math.min(stageIndex(realm), TRIBULATION.intervalMs.length - 1);
  return {
    durationMs: TRIBULATION.durationMs,
    warningMs: TRIBULATION.warningMs[i],
    intervalMs: TRIBULATION.intervalMs[i],
    bolts: TRIBULATION.bolts[i],
    radius: TRIBULATION.radius[i],
    clone: stageIndex(realm) >= TRIBULATION.cloneFrom,
  };
}

export function lightningPlan(stage: number): Lightning[] {
  const i = Math.max(0, Math.min(stage, TRIBULATION.intervalMs.length - 1));
  const warningMs = TRIBULATION.warningMs[i], intervalMs = TRIBULATION.intervalMs[i];
  const bolts = TRIBULATION.bolts[i], radius = TRIBULATION.radius[i], out: Lightning[] = [];
  for (let at = 700; at + warningMs < TRIBULATION.durationMs - 200; at += intervalMs) {
    for (let b = 0; b < bolts; b++) out.push({ at: at + b * 180, radius, warningMs, damagePct: TRIBULATION.boltDamagePct });
  }
  return out;
}

export const tamMaNeeded = (stage: number) => stage >= TRIBULATION.cloneFrom;
export const tamMaStats = (stage: number, _power: number) => ({
  hp: TRIBULATION.cloneHp, hit: TRIBULATION.cloneHit + Math.max(0, stage - TRIBULATION.cloneFrom) * 2, level: Math.max(1, stage + 1),
});

/** Trial health: the character's own pool, plus the pill and Đạo Tâm. */
export function trialHp(maxHp: number, pill: boolean, daoTam: number) {
  return Math.max(1, Math.round(maxHp + (pill ? TRIBULATION.pillHp : 0) + Math.max(0, daoTam) * TRIBULATION.daoTamHp));
}
export const challengeHp = trialHp;

export function boltDamage(trialMaxHp: number) {
  return Math.max(1, Math.round(trialMaxHp * TRIBULATION.boltDamagePct / 100));
}

export function failLoss(cultivation: number) {
  return Math.max(0, cultivation - Math.floor(cultivation * (100 - TRIBULATION.failLossPct) / 100));
}

export function woundLeft(until: number, now = Date.now()) {
  return Math.max(0, until - now);
}

export function woundActive(until: number, now = Date.now()) {
  return woundLeft(until, now) > 0;
}

export function woundText(until: number, now = Date.now()) {
  const ms = woundLeft(until, now);
  if (!ms) return '';
  const sec = Math.ceil(ms / 1000), min = Math.floor(sec / 60), rest = sec % 60;
  return min ? `Trọng thương độ kiếp còn ${min} phút ${rest} giây (−${TRIBULATION.woundDamagePct}% sát thương)`
    : `Trọng thương độ kiếp còn ${rest} giây (−${TRIBULATION.woundDamagePct}% sát thương)`;
}

export function woundFactor(until: number, now = Date.now()) {
  return woundActive(until, now) ? (100 - TRIBULATION.woundDamagePct) / 100 : 1;
}

export function strikeDamage(p: { woundUntil?: number }, amount: number, now = Date.now()) {
  return Math.max(0, Math.round(amount * woundFactor(p.woundUntil ?? 0, now)));
}

export function pickRing(rings: SoulRing[], realm: string): SoulRing | undefined {
  const slot = nextRingSlot(realm);
  if (!slot) return undefined;
  return rings.find((ring) => validForSlot(slot, ring.years));
}

export function ringLack(realm: string, rings: SoulRing[]): string {
  const slot = nextRingSlot(realm);
  if (!slot) return '';
  if (pickRing(rings, realm)) return '';
  const row = RING_YEARS[slot - 1];
  const where = slot >= 6 ? 'Săn hồn thú hoặc mở rương bí cảnh' : 'Săn hồn thú trên bản đồ';
  return `Cần hồn hoàn hợp lệ cho vòng ${slot} (${vi(row.standard[0])}–${vi(row.safeMax)} năm). ${where}, rồi mở Nhân vật → Hồn hoàn.`;
}

export function storyLack(look: TrialLook): string {
  const index = REALMS.indexOf(look.realm);
  if (index === 3 && look.layer === TOP_LAYER) {
    const have = Math.max(0, Math.floor(look.kienTuongMs ?? 0));
    if (have < TRIBULATION.meditateGateMs) {
      const left = Math.ceil((TRIBULATION.meditateGateMs - have) / 1000);
      return `Kiến Tướng: hãy ngồi thiền định đến khi nhận tu vi một lần, hoặc đủ 60 giây ở Thông Mạch tầng 9 (đã ${Math.floor(have / 1000)} giây, còn ${left} giây).`;
    }
  }
  if (index === 5 && look.layer === TOP_LAYER && !look.yiJing) {
    return 'Ngộ Ý: hãy chọn Ý Cảnh trên thẻ Tu luyện.';
  }
  if (index === 7 && look.layer === TOP_LAYER && look.honor < TRIBULATION.honorNeed) {
    return `Hồn Danh: cần ${TRIBULATION.honorNeed} chiến công (hiện ${look.honor}). Hạ boss thường được +10 chiến công mỗi lần kết liễu; boss thế giới chia thêm.`;
  }
  return '';
}

/** What still blocks entering the trial, or ''. Wound does not block a retry. */
export function trialLack(look: TrialLook): string {
  const basic = tribulationLack(look.realm, look.layer, look.cultivation);
  if (basic) return basic;
  return ringLack(look.realm, look.rings) || storyLack(look);
}

export function trialNeedText(realm: string) {
  const index = REALMS.indexOf(realm);
  if (index < 0 || index >= REALMS.length - 1) return '';
  return `tầng ${TOP_LAYER}, ${vi(tribulationNeed(index))} tu vi, một hồn hoàn hợp lệ`;
}

export function readPending(raw: unknown): PendingTrial | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = raw as Record<string, unknown>;
  const before = p.before && typeof p.before === 'object' ? p.before as Record<string, unknown> : undefined;
  if (typeof p.id !== 'string' || !p.id || typeof p.ringId !== 'string' || !before) return undefined;
  const hp = Number(before.hp), mp = Number(before.mp), x = Number(before.x), y = Number(before.y);
  const map = typeof before.map === 'string' ? before.map : '';
  if (!map || ![hp, mp, x, y].every(Number.isFinite)) return undefined;
  return { id: p.id, ringId: p.ringId, pill: p.pill === true, before: { hp, mp, map, x, y } };
}
export const readAttempt = readPending;

export function readAbsorbed(raw: unknown): SoulRing[] {
  return Array.isArray(raw) ? raw.filter((r): r is SoulRing => !!r && typeof r === 'object' && typeof (r as SoulRing).id === 'string') : [];
}
