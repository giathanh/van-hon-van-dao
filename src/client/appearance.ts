import { APPEARANCE, PARTS, appearanceOf, type Appearance } from '../server/appearance';

/** Complete V4 figures, never a second layer on top of another outfit. */
export function figureSet(gender: string, saved: Partial<Appearance>): string {
  const base = gender === 'nữ' ? 'charf' : 'char';
  const choice = appearanceOf(saved);
  return PARTS.every(part => choice[part] === APPEARANCE[part][0])
    ? base : `appearance/${base}/${choice.hair}-${choice.face}-${choice.robe}`;
}
