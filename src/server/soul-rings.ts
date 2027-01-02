// Persist unused soul rings on the character. REST writes go through withMyCharacter.
import { REALMS } from './realms.js';
import { soulBook, soulSkill } from './soul-skill-rules.js';
import { arenaName } from './duel-rules.js';
import { SWITCH_CALM_MS } from './map-channels.js';
import { GameError, onlineCharacters, type Character } from './character.js';
import {
  MAX_UNUSED_RINGS, RING_YEARS, discardRing, grantPassed, nextRingSlot, readBag, sheetRing, takeHold, writeBag,
  type SoulBag,
} from './soul-ring-rules.js';
import { viNumber as vi } from './vi-format.js';

export function bagOf(c: Character): SoulBag {
  return grantPassed(c.realm, readBag(c.state));
}

export function storeBag(c: Character, bag: SoulBag) {
  writeBag(c.state, takeHold(bag));
}

export function soulSheet(c: Character) {
  const bag = bagOf(c);
  storeBag(c, bag);
  const slot = nextRingSlot(c.realm);
  const { rings, equipped } = soulBook(c.realm, c.state);
  const next = RING_YEARS[slot - 1];
  return {
    equipped, souls: rings.map(r => soulSkill(c.weapon, r)).filter(s => !!s),
    cap: MAX_UNUSED_RINGS,
    unused: bag.rings.map(sheetRing),
    hold: bag.hold.map(sheetRing),
    pity: bag.pity,
    grant: bag.grant,
    nextSlot: slot,
    nextNeed: next ? `Vòng ${next.slot} để vào ${REALMS[next.slot]}: ${vi(next.standard[0])}–${vi(next.standard[1])} năm, tối đa an toàn ${vi(next.safeMax)}` : 'Đã đủ tám vòng',
    years: RING_YEARS,
  };
}

export function discardUnused(c: Character, id: unknown) {
  if (typeof id !== 'string' || !id || id.length > 80) throw new GameError('Hồn hoàn không hợp lệ');
  const bag = bagOf(c);
  if (c.state.tribulationTrial?.ringId === id) throw new GameError('Hồn hoàn đang dùng để độ kiếp');
  if (!bag.rings.some((r) => r.id === id)) throw new GameError('Không có hồn hoàn này trong túi chưa dùng');
  storeBag(c, discardRing(bag, id));
  return soulSheet(c);
}

export function equipSoul(c: Character, index: unknown, slot: unknown) {
  const { equipped, rings } = soulBook(c.realm, c.state);
  if ((index !== 0 && index !== 1) || typeof slot !== 'number' || slot < 1 || slot > 4 || !rings.some(r => r.slot === slot))
    throw new GameError('Chưa có hồn kỹ chủ động này');
  if (onlineCharacters.get(c.id)?.skillLocked?.() || arenaName(c.map) || c.state.tribulationTrial ||
      Date.now() - (c.state.vitals?.lastCombatAt ?? 0) < SWITCH_CALM_MS)
    throw new GameError('Hãy rời giao tranh và thi đấu trước khi đổi hồn kỹ');
  if (equipped[1 - index] === slot) equipped[1 - index] = equipped[index];
  equipped[index] = slot;
  c.state.soulSlots = equipped;
  return { message: 'Đã đổi hồn kỹ' };
}

export function claimHold(c: Character) {
  storeBag(c, takeHold(bagOf(c)));
  return soulSheet(c);
}
