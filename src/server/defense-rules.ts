// Provisional tuning for #396. Pure rules shared by monster creation, damage, the HUD and the simulations.
import { derivedStats, REALMS, realmOfLevel } from './stats.js';

export type Element = 'Vô' | 'Thủy' | 'Băng' | 'Hỏa' | 'Mộc' | 'Thổ' | 'Lôi' | 'Quang' | 'Ám' | 'Phong';
export type DamageType = 'Vật lý' | 'Hồn lực';
const weapons: Record<string, { type: DamageType; element: Element }> = {
  'Kiếm': { type: 'Vật lý', element: 'Phong' }, 'Đao': { type: 'Vật lý', element: 'Hỏa' },
  'Quyền': { type: 'Vật lý', element: 'Thổ' }, 'Thương': { type: 'Vật lý', element: 'Lôi' },
  'Cung': { type: 'Vật lý', element: 'Vô' }, 'Trượng': { type: 'Hồn lực', element: 'Mộc' },
  'Quạt': { type: 'Hồn lực', element: 'Ám' }, 'Bút': { type: 'Hồn lực', element: 'Quang' },
};
export const weaponDamage = (weapon: string) => Object.hasOwn(weapons, weapon) ? weapons[weapon] : weapons['Kiếm'];
export const weaponDamageText = (weapon: string) => {
  const { type, element } = weaponDamage(weapon);
  return `${type} · ${element}`;
};
export const truePct = (weapon: string, skill: string) => weapon === 'Kiếm' && skill === 'r' ? 20 : 0;
export const piercePct = (weapon: string, skill: string) => weapon === 'Thương' && (skill === 'normal' || skill === 'r') ? 40 : 0;

const beats: Partial<Record<Element, Element>> = { 'Thủy': 'Hỏa', 'Hỏa': 'Mộc', 'Mộc': 'Thổ', 'Thổ': 'Lôi', 'Lôi': 'Thủy' };
export function elementPct(a: Element, b: Element): number {
  if (a === 'Băng') a = 'Thủy';
  if (b === 'Băng') b = 'Thủy';
  if ((a === 'Quang' && b === 'Ám') || (a === 'Ám' && b === 'Quang')) return 110;
  if ((a === 'Phong' && b === 'Thổ') || (a === 'Thổ' && b === 'Phong')) return 105;
  return beats[a] === b ? 110 : beats[b] === a ? 90 : 100;
}

type Species = { name: string; boss: boolean; level: number };
type Shell = 'stone' | 'spirit' | 'boss' | 'plain';
const species = new Map<string, [Element, Shell?]>([
  ['Phong Điêu', ['Phong']], ['Huyễn Điệp', ['Mộc']], ['Sa Hạt', ['Thổ']],
  ['Nham Giáp Quy', ['Thổ', 'stone']], ['Huyết Nham Tích', ['Hỏa']],
  ['Hỏa Tích Dịch', ['Hỏa']], ['Viêm Giác Câu', ['Hỏa']],
  ['Sương Ưng', ['Băng']], ['Băng Giáp Tượng', ['Băng', 'stone']],
  ['U Hồn Quỷ Thị', ['Ám', 'spirit']], ['Thiên Cơ Khôi Lỗi', ['Thổ', 'stone']], ['Tà Tu Quỷ Thị', ['Ám']],
  ['Mộng Thủy Quái', ['Thủy']], ['Mộng Cốt Vương', ['Ám']],
  ['Thủ Đài Thạch Linh', ['Thổ', 'stone']], ['Cốt Ma', ['Ám']],
  ['Thiết Bối Hùng', ['Thổ', 'stone']], ['Lôi Vũ Ưng', ['Lôi']],
  ['Cổ Hồn Thủ Vực', ['Ám', 'spirit']], ['Cửu Vĩ Tàn Hồn', ['Quang']],
  ['Cổ Lôi Giao', ['Lôi']], ['Lôi Văn Thú', ['Lôi']],
]);
const shellOf = (m: Species): Shell => species.get(m.name)?.[1] ?? (m.boss ? 'boss' : 'plain');
// Inverse of the mean time multiplier: five physical weapons (one pierces), three spirit weapons.
const healthPct: Record<Shell, number> = { plain: 100, stone: 84, spirit: 89, boss: 90 };
export const defendedHp = (hp: number, m: Species) => Math.max(1, Math.round(hp * healthPct[shellOf(m)] / 100));

export type Defense = { armor: number; resistance: number; element: Element };
const strength = REALMS.map(realm => 100 + derivedStats(realm, 1, {}).power);
export function monsterDefense(m: Species): Defense {
  const shell = shellOf(m), element = species.get(m.name)?.[0] ?? 'Vô';
  // Tower floors are all for final-realm fighters. Other monsters use their own level.
  const k = m.name.startsWith('Tháp Linh tầng ') ? strength[strength.length - 1] : strength[REALMS.indexOf(realmOfLevel(m.level))];
  const both = shell === 'boss' ? Math.round(k / 9) : 0;
  return { armor: shell === 'stone' ? Math.round(k / 3) : both, resistance: shell === 'spirit' ? Math.round(k / 3) : both, element };
}

/** Fractions of the original blow. The true part bypasses defense and still receives elemental and tier multipliers. */
export function mitigation(weapon: string, skill: string, power: number, superCrit: boolean, defense: Defense, extraTruePct = 0) {
  const { type, element } = weaponDamage(weapon);
  const rating = type === 'Vật lý' ? defense.armor : defense.resistance;
  const effective = Math.max(0, rating) * (100 - piercePct(weapon, skill)) / 100 * (superCrit ? 0.5 : 1);
  const k = 100 + power, pure = Math.max(truePct(weapon, skill), extraTruePct) / 100;
  const retained = effective ? pure + (1 - pure) * k / (k + effective) : 1;
  return { factor: retained * elementPct(element, defense.element) / 100, trueShare: pure / retained };
}
