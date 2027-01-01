/** Shared `vfx` message contract between WorldRoom and the client. */
import type { HitTier } from './damage-rules.js';

export type VfxActorKind = 'player' | 'monster';

export type VfxSkill = 'normal' | 'q' | 'w' | 'e' | 'r' | 'artifact' | 'shot' | 'telegraph' | 'mend';

export interface VfxMessage {
  map: string;
  skillName: string;
  skill: VfxSkill;
  weapon: string;
  from: string;
  fromId: string;
  fromKind: VfxActorKind;
  x: number;
  y: number;
  tx: number;
  ty: number;
  target?: string;
  targetId?: string;
  targetKind?: VfxActorKind;
  dmg?: number; // the whole hit, the number on screen
  absorbedByShield?: number;
  hpDamage?: number; // what a player's strike really took from the monster, without the overkill
  reduced?: boolean; // defense and element together prevented at least 15%
  trueShare?: number; // fraction of damage bypassing defense, after mitigation
  burst?: { absorbedByShield?: number; dmg: number; hpDamage: number }; // ticks of one's own that this strike set off, apart from `dmg`
  hitTier?: HitTier; // of a player's strike on a monster, nothing else has one
  heals?: { x: number; y: number; amount: number }[];
  realm?: string;
  vfxTier?: 1 | 2 | 3 | 4; // how grand the cast looks, instead of what the realm gives
  radius?: number;
  guarded?: Record<string, number>; // sessionId to damage, for those in the zone who take less than `dmg`
  behind?: boolean; // struck the soft back of an armoured monster
  warningMs?: number;
  flightMs?: number;
}
