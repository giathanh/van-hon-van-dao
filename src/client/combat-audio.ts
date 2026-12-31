import type { VfxMessage } from '../server/vfx';

/** Check ownership and map at playback time, including after a delayed projectile lands. */
export function combatCue(v: VfxMessage, phase: 'release' | 'contact', mine: boolean, map?: string) {
  if (!mine || v.map !== map || v.skill === 'shot' || v.skill === 'telegraph') return;
  if (v.skill === 'e' || v.skill === 'artifact' || v.heals) return phase === 'release' ? 'heal' : undefined;
  if (phase === 'contact') {
    if (v.targetKind === 'monster' && v.targetId && (v.dmg ?? 0) > 0) return v.skill === 'r' ? 'heavy' : 'impact';
    return;
  }
  if (v.skill !== 'normal') return 'cast';
  switch (v.weapon) {
    case 'Kiếm': case 'Đao': case 'Thương': return 'blade';
    case 'Cung': return 'bow';
    case 'Quyền': return 'fist';
    default: return 'cast';
  }
}
