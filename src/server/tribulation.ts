// Persist the tribulation trial on the character. The room is the only writer of success or failure.
import { randomUUID } from 'node:crypto';
import { GameError, giveItem, lockCharacters, tx, withDefaults, type Character } from './character.js';
import { now, qb, run } from './query.js';
import { bridgeLayer } from './realms.js';
import { REALMS } from './stats.js';
import { absorbGranted, grantPassed, readBag, takeHold, writeBag, type SoulBag, type SoulRing } from './soul-ring-rules.js';
import {
  TRIBULATION, failLoss, pickRing, readAbsorbed, readPending, trialHp, trialLack, trialNeedText, trialPlan, woundLeft, woundText,
  type PendingTrial, type TrialLook,
} from './tribulation-rules.js';

export function lookOf(c: Character, rings = bagOf(c).rings): TrialLook {
  return {
    realm: c.realm, layer: c.layer, cultivation: c.cultivation, honor: Number(c.state.honor) || 0,
    yiJing: typeof c.state.yiJing === 'string' ? c.state.yiJing : undefined,
    kienTuongMs: Number(c.state.kienTuongMs) || (c.state.kienTuong ? TRIBULATION.meditateGateMs : 0), daoTam: Number(c.state.daoTam) || 0,
    pill: (c.state.inventory['Ngưng Khí Đan'] || 0) > 0, rings,
    woundUntil: Number(c.state.woundUntil) || Number(c.state.tribulationWoundUntil) || 0,
  };
}

function bagOf(c: Character): SoulBag {
  return grantPassed(c.realm, readBag(c.state));
}

export function storeAbsorbed(c: Character, rings: SoulRing[]) {
  c.state.absorbedRings = rings;
  c.state.soulAbsorbed = rings;
}

export function abortPending(c: Character) {
  const pending = readPending(c.state.tribulationTrial);
  if (!pending) return false;
  withDefaults(c);
  if (pending.pill) giveItem(c, 'Ngưng Khí Đan');
  delete c.state.tribulationTrial;
  c.map = pending.before.map;
  c.x = pending.before.x;
  c.y = pending.before.y;
  c.state.vitals = { ...c.state.vitals, hp: pending.before.hp, mp: pending.before.mp };
  return true;
}

export function beginPending(c: Character, before: PendingTrial['before']): PendingTrial {
  absorbGranted(c);
  const lack = trialLack(lookOf(c));
  if (lack) throw new GameError(lack);
  if (readPending(c.state.tribulationTrial)) throw new GameError('Đang độ kiếp');
  const ring = pickRing(bagOf(c).rings, c.realm);
  if (!ring) throw new GameError(trialLack(lookOf(c)) || 'Cần hồn hoàn hợp lệ');
  const pill = (c.state.inventory['Ngưng Khí Đan'] || 0) > 0;
  if (pill) c.state.inventory['Ngưng Khí Đan']--;
  const pending: PendingTrial = { id: randomUUID(), ringId: ring.id, pill, before };
  c.state.tribulationTrial = pending;
  return pending;
}

function takeRing(c: Character, ringId: string): SoulRing {
  const bag = bagOf(c);
  const ring = bag.rings.find((r) => r.id === ringId) ?? bag.hold.find((r) => r.id === ringId);
  if (!ring) throw new GameError('Không còn hồn hoàn của lần độ kiếp này');
  writeBag(c.state, takeHold({
    ...bag,
    rings: bag.rings.filter((r) => r.id !== ringId),
    hold: bag.hold.filter((r) => r.id !== ringId),
  }));
  return ring;
}

export function succeedPending(c: Character) {
  const pending = readPending(c.state.tribulationTrial);
  if (!pending) throw new GameError('Không có lần độ kiếp đang diễn ra');
  const idx = REALMS.indexOf(c.realm);
  const ring = takeRing(c, pending.ringId);
  const absorbed = readAbsorbed(c.state.absorbedRings ?? c.state.soulAbsorbed);
  if (!absorbed.some((r) => r.id === ring.id)) absorbed.push({ ...ring, slot: absorbed.length + 1 });
  storeAbsorbed(c, absorbed);
  // A real breakthrough has already paid for this slot. Relog must not grant a second, standard ring.
  c.state.soulRingGrant = idx + 1;
  c.realm = REALMS[idx + 1];
  c.layer = idx + 2 === REALMS.length ? bridgeLayer(c.state.bridge ?? 0) : 1;
  c.cultivation = 0;
  delete c.state.tribulationTrial;
  return { success: true as const, realm: c.realm, layer: c.layer, cultivation: c.cultivation, woundUntil: Number(c.state.woundUntil) || 0, ring };
}

export function failPending(c: Character, now = Date.now()) {
  const pending = readPending(c.state.tribulationTrial);
  if (!pending) throw new GameError('Không có lần độ kiếp đang diễn ra');
  c.cultivation = Math.max(0, c.cultivation - failLoss(c.cultivation));
  c.state.woundUntil = now + TRIBULATION.woundMs;
  c.state.tribulationWoundUntil = c.state.woundUntil;
  delete c.state.tribulationTrial;
  return { success: false as const, realm: c.realm, layer: c.layer, cultivation: c.cultivation, woundUntil: c.state.woundUntil };
}

export function trialSheet(c: Character, maxHp: number) {
  absorbGranted(c);
  const look = lookOf(c);
  const plan = trialPlan(c.realm);
  const pill = !!look.pill, daoTam = look.daoTam ?? 0;
  const lack = trialLack(look);
  const woundUntil = look.woundUntil ?? 0;
  return {
    ring: pickRing(look.rings, c.realm),
    lack, pill, daoTam, trialHp: trialHp(maxHp, pill, daoTam), durationMs: plan.durationMs,
    clone: plan.clone, loss: failLoss(c.cultivation), need: trialNeedText(c.realm), daoTamHp: TRIBULATION.daoTamHp,
    kienTuongMs: look.kienTuongMs ?? 0, kienTuongNeed: TRIBULATION.meditateGateMs,
    honor: look.honor, honorNeed: TRIBULATION.honorNeed,
    woundUntil, woundLeftMs: woundLeft(woundUntil), wound: woundText(woundUntil),
  };
}

async function withLocked<T>(characterId: string, fn: (c: Character) => T): Promise<T> {
  return tx(async (client) => {
    const c = (await lockCharacters(client, [characterId])).get(characterId)!;
    const out = fn(c);
    await run(client, qb.updateTable('characters').set({
      realm: c.realm, layer: c.layer, cultivation: c.cultivation, state: JSON.stringify(c.state),
      map: c.map, x: Math.round(c.x), y: Math.round(c.y), updated_at: now,
    }).where('id', '=', characterId));
    return out;
  });
}

export async function beginAttempt(characterId: string, _ringId: unknown, extra: { map?: string; back?: { map: string; x: number; y: number }; before: { hp: number; mp: number; map?: string; x?: number; y?: number } }) {
  try {
    const back = extra.back ?? extra.before;
    const attempt = await withLocked(characterId, (c) => {
      const pending = beginPending(c, { hp: extra.before.hp, mp: extra.before.mp, map: back.map ?? 'village', x: back.x ?? 0, y: back.y ?? 0 });
      return { ...pending, map: extra.map ?? '', pill: pending.pill, daoTam: Number(c.state.daoTam) || 0 };
    });
    return { ok: true as const, attempt, daoTam: attempt.daoTam, lack: '' };
  } catch (e) {
    return { ok: false as const, lack: e instanceof GameError ? e.message : 'Không vào được thiên kiếp', attempt: undefined as never, daoTam: 0 };
  }
}

export async function finishAttempt(characterId: string, success: boolean) {
  try {
    const done = await withLocked(characterId, (c) => success ? succeedPending(c) : failPending(c));
    return { ok: true as const, ...done };
  } catch {
    return { ok: false as const, realm: '', layer: 1, cultivation: 0, woundUntil: 0 };
  }
}

export async function abortAttempt(characterId: string) {
  await withLocked(characterId, (c) => { abortPending(c); return true; });
}
