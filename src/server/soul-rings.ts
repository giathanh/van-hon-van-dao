// Persist unused soul rings on the character. REST writes go through withMyCharacter.
import { GameError, type Character } from './character.js';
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
  const next = RING_YEARS[slot - 1];
  return {
    cap: MAX_UNUSED_RINGS,
    unused: bag.rings.map(sheetRing),
    hold: bag.hold.map(sheetRing),
    pity: bag.pity,
    grant: bag.grant,
    nextSlot: slot,
    nextNeed: next ? `Vòng ${next.slot} để vào ${next.enter}: ${vi(next.standard[0])}–${vi(next.standard[1])} năm, tối đa an toàn ${vi(next.safeMax)}` : 'Đã đủ tám vòng',
    years: RING_YEARS,
  };
}

export function discardUnused(c: Character, id: unknown) {
  if (typeof id !== 'string' || !id || id.length > 80) throw new GameError('Hồn hoàn không hợp lệ');
  const bag = bagOf(c);
  if (!bag.rings.some((r) => r.id === id)) throw new GameError('Không có hồn hoàn này trong túi chưa dùng');
  storeBag(c, discardRing(bag, id));
  return soulSheet(c);
}

export function claimHold(c: Character) {
  storeBag(c, takeHold(bagOf(c)));
  return soulSheet(c);
}
