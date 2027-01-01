// Which skills strike several monsters at once, where, and whom. Shared by server and client: the client draws the very zone the server strikes in.
// Pure. Everything to tune is in SPLASH and SKILL_AREAS; after a change run design/mo-phong-roi-do.ts.
import { DOMAIN } from './domain-rules.js';
type Point = { x: number; y: number };
export type Area =
  | { shape: 'circle'; around: 'caster' | 'target'; radius: number }
  | { shape: 'line'; length: number; width: number }; // from the caster through the target

/** `targets`: most monsters one cast strikes, the main one included. `sidePct`: what each of the others takes, percent of the same strike.
 *  `campPayPct`: Linh Thạch, cultivation and drop chance of a camp monster, so a crowded camp with splash stays within 120% of hunting today. Provisional (#397). */
export const SPLASH = { targets: 5, sidePct: 60, campPayPct: 28 };
/** By weapon and skill. What is not here strikes one monster. R of Kiếm and Đao is one by design, R of Trượng heals. */
export const SKILL_AREAS: Record<string, { w?: Area; r?: Area }> = {
  'Kiếm': { w: { shape: 'circle', around: 'caster', radius: 140 } },
  'Đao': { w: { shape: 'circle', around: 'caster', radius: 140 } },
  'Trượng': { w: { shape: 'circle', around: 'target', radius: 180 } },
  'Quyền': { w: { shape: 'circle', around: 'caster', radius: 140 } },
  'Cung': { w: { shape: 'circle', around: 'target', radius: 160 } },
  'Quạt': { w: { shape: 'circle', around: 'target', radius: 170 }, r: { shape: 'circle', around: 'target', radius: 170 } },
  'Thương': { r: { shape: 'line', length: 320, width: 90 } },
  'Bút': { w: { shape: 'circle', around: 'target', radius: 170 }, r: { shape: 'circle', around: 'target', radius: 170 } },
};
/** `grow`: the caster stands in their own Lĩnh Vực, so the hit area is DOMAIN.areaPct larger. */
export const AREA_GROW = 1 + DOMAIN.areaPct / 100;
export function skillArea(weapon: string, skill: string, grow = false): Area | undefined {
  const area = (skill === 'w' || skill === 'r') && Object.hasOwn(SKILL_AREAS, weapon) ? SKILL_AREAS[weapon][skill] : undefined;
  if (!area || !grow) return area;
  return area.shape === 'circle' ? { ...area, radius: area.radius * AREA_GROW }
    : { ...area, length: area.length * AREA_GROW, width: area.width * AREA_GROW };
}

/** An area laid on the map. `x`, `y`: the middle of a circle, or the start of a line, which runs along `angle` (radians). */
export type StrikeZone = Point & ({ shape: 'circle'; radius: number } | { shape: 'line'; angle: number; length: number; width: number });
export function strikeZone(area: Area, caster: Point, target: Point): StrikeZone {
  if (area.shape === 'line') return { ...area, x: caster.x, y: caster.y, angle: Math.atan2(target.y - caster.y, target.x - caster.x) };
  const { x, y } = area.around === 'caster' ? caster : target;
  return { shape: 'circle', x, y, radius: area.radius };
}
const SLACK = 1e-6; // a monster right on the edge is in, whatever the rounding of a slanted line
export function inZone(zone: StrikeZone, p: Point): boolean {
  const dx = p.x - zone.x, dy = p.y - zone.y;
  if (zone.shape === 'circle') return Math.hypot(dx, dy) <= zone.radius + SLACK;
  const cos = Math.cos(zone.angle), sin = Math.sin(zone.angle), along = dx * cos + dy * sin, aside = Math.abs(dy * cos - dx * sin);
  return along >= -SLACK && along <= zone.length + SLACK && aside <= zone.width / 2 + SLACK;
}

/** Everybody one cast strikes: the main target first, in the zone or not, then the others in the zone, those nearest to its middle (or start) first. */
export function strikeTargets<T extends Point>(weapon: string, skill: string, caster: Point, main: T, others: Iterable<T>, grow = false): T[] {
  const area = skillArea(weapon, skill, grow); if (!area) return [main];
  const zone = strikeZone(area, caster, main), side: { mob: T; distance: number }[] = [];
  for (const mob of new Set(others)) if (mob !== main && inZone(zone, mob)) side.push({ mob, distance: Math.hypot(mob.x - zone.x, mob.y - zone.y) });
  side.sort((a, b) => a.distance - b.distance);
  return [main, ...side.slice(0, SPLASH.targets - 1).map(s => s.mob)];
}
/** Percent of the strike for the target at this place of strikeTargets(). */
export const strikeSharePct = (index: number) => index ? SPLASH.sidePct : 100;

/** Whether a strike aimed at another monster may also land on this one. Bosses and event monsters only once the player has struck them as the
 *  main target: a splash never opens that fight, for somebody passing by, for the auto-farm with bosses off or for the auto-strike. */
export const splashMayHit = (mob: { boss: boolean; event: boolean }, struckBefore: boolean) => struckBefore || !(mob.boss || mob.event);

/** What the skill sheet says, '' for a skill that strikes one monster. */
export function areaText(weapon: string, skill: string, grow = false): string {
  const area = skillArea(weapon, skill, grow); if (!area) return '';
  const n = (x: number) => String(Math.round(x));
  const where = area.shape === 'line' ? `trên đường thẳng dài ${n(area.length)}, rộng ${n(area.width)}` : `trong bán kính ${n(area.radius)} quanh ${area.around === 'caster' ? 'bạn' : 'mục tiêu'}`;
  return `Tối đa ${SPLASH.targets} quái ${where}, mỗi con ngoài mục tiêu chính chịu ${SPLASH.sidePct}%${grow ? ', rộng thêm 20% trong Lĩnh Vực' : ''}`;
}
