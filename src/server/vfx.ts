/** Shared `vfx` message contract between WorldRoom and the client. */

export type VfxActorKind = 'player' | 'monster';

export type VfxSkill = 'normal' | 'q' | 'w' | 'e' | 'r' | 'artifact' | 'shot' | 'telegraph';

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
  dmg?: number;
  realm?: string;
  radius?: number;
  warningMs?: number;
  flightMs?: number;
}
