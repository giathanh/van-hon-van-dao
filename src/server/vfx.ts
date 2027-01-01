/** Shared `vfx` message contract between WorldRoom and the client. */

export type VfxActorKind = 'player' | 'monster';

export type VfxSkill = 'normal' | 'q' | 'w' | 'e' | 'r' | 'artifact' | 'shot' | 'telegraph';

/** `dmg` and `hpDamage` as in VfxMessage, `x` and `y` where the monster stood. */
export type SideHit = { id: string; x: number; y: number; dmg: number; hpDamage: number };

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
  /** The other monsters the same strike landed on, each with its own numbers. At most SPLASH.targets - 1. */
  others?: SideHit[];
  hpDamage?: number; // what a player's strike really took from the monster, without the overkill
  heals?: { x: number; y: number; amount: number }[];
  realm?: string;
  radius?: number;
  guarded?: Record<string, number>; // sessionId to damage, for those in the zone who take less than `dmg`
  warningMs?: number;
  flightMs?: number;
}
