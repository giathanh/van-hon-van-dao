// What sets the eight weapons apart in numbers, shared by server and client: no imports. Change a weapon here and nowhere else,
// then run design/mo-phong-vu-khi.ts. The effects of each skill (slow, drain, guard...) are in rules.ts.
export type WeaponRule = {
  role: string; // {slot} is rendered as a skill name or shortcut in the preview
  reach: number; // of the plain attack, Q and W
  healPct: number; // `e`, percent of max health
  /** Percent of (power + bonus) each strike adds to its base damage. 0 strikes nobody. */
  scalePct: { normal: number; q: number; w: number; r: number };
};
export const ULT_REACH = 260; // `r`, the same for all
/** Provisional numbers (#374). W of Trượng, Quạt and Bút lands over time on monsters (damage-over-time.ts), which is slower when repeated:
 *  their coefficients are higher for it (#395). Quạt heals the least because its `e` also gives spirit power back (#410). */
export const WEAPON_RULES: Record<string, WeaponRule> = {
  'Kiếm': { reach: 190, healPct: 18, scalePct: { normal: 90, q: 105, w: 105, r: 260 }, role: 'Đánh đều, dễ dùng. {e} giúp đòn trúng rút ngắn hồi chiêu.' },
  'Đao': { reach: 170, healPct: 18, scalePct: { normal: 80, q: 110, w: 100, r: 310 }, role: 'Dồn lực mạnh nhất, phải áp sát. {r} hút máu.' },
  'Trượng': { reach: 200, healPct: 24, scalePct: { normal: 86, q: 110, w: 135, r: 0 }, role: 'Hồi máu tốt nhất. {w} gây độc. {r} hồi máu cả đội, không gây sát thương.' },
  'Quyền': { reach: 150, healPct: 20, scalePct: { normal: 90, q: 105, w: 100, r: 270 }, role: 'Trâu, tầm ngắn nhất. {q} làm chậm, {w} choáng, {e} giảm sát thương.' },
  'Cung': { reach: 240, healPct: 16, scalePct: { normal: 82, q: 95, w: 95, r: 260 }, role: 'Tầm xa nhất, đánh nhẹ hơn. {e} chạy nhanh.' },
  'Quạt': { reach: 200, healPct: 14, scalePct: { normal: 85, q: 95, w: 140, r: 240 }, role: '{w} gây chảy máu, {r} kích nổ. {e} hồi linh lực, hồi ít máu nhất.' },
  'Thương': { reach: 220, healPct: 16, scalePct: { normal: 79, q: 105, w: 100, r: 290 }, role: 'Tầm dài, {r} mạnh. {w} làm chậm, {e} che cả đội.' },
  'Bút': { reach: 210, healPct: 18, scalePct: { normal: 85, q: 105, w: 130, r: 270 }, role: '{q} trói, {w} đánh dính tử khí, {e} hồi máu cho đồng đội.' },
};
export const weaponRule = (weapon: string): WeaponRule => Object.hasOwn(WEAPON_RULES, weapon) ? WEAPON_RULES[weapon] : WEAPON_RULES['Kiếm'];
