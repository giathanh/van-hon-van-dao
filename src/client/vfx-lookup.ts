import type { VfxActorKind, VfxMessage } from '../server/vfx';

export function isOwnVfx(v: Pick<VfxMessage, 'fromKind' | 'fromId'>, sessionId?: string): boolean {
  return v.fromKind === 'player' && !!sessionId && v.fromId === sessionId;
}

export function vfxPlayer<P>(players: ReadonlyMap<string, P>, kind?: VfxActorKind, id?: string): P | undefined {
  return kind === 'player' && id ? players.get(id) : undefined;
}

export function vfxMonster<M>(monsters: ReadonlyMap<string, M>, kind?: VfxActorKind, id?: string): M | undefined {
  return kind === 'monster' && id ? monsters.get(id) : undefined;
}
