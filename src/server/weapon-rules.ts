// What sets the eight weapons apart in numbers, shared by server and client: no imports. Change a weapon here and nowhere else,
// then run design/mo-phong-vu-khi.ts. The effects of each skill (slow, drain, guard...) are in rules.ts.
export type WeaponRule = {
  role: string; // what the player reads before choosing
  reach: number; // of the plain attack, Q and W
  healPct: number; // `e`, percent of max health
  /** Percent of (power + bonus) each strike adds to its base damage. 0 strikes nobody. */
  scalePct: { normal: number; q: number; w: number; r: number };
};
export const ULT_REACH = 260; // `r`, the same for all
/** Provisional numbers (#374). Quạt heals the least because its `e` also gives spirit power back (#410). */
export const WEAPON_RULES: Record<string, WeaponRule> = {
  'Kiếm': { reach: 190, healPct: 18, scalePct: { normal: 90, q: 105, w: 105, r: 260 }, role: 'Đánh đều, dễ dùng. E giúp đòn trúng rút ngắn hồi chiêu.' },
  'Đao': { reach: 170, healPct: 18, scalePct: { normal: 80, q: 110, w: 100, r: 310 }, role: 'Dồn lực mạnh nhất, phải áp sát. R hút máu.' },
  'Trượng': { reach: 200, healPct: 24, scalePct: { normal: 76, q: 110, w: 115, r: 0 }, role: 'Hồi máu tốt nhất. R hồi máu cả đội, không gây sát thương.' },
  'Quyền': { reach: 150, healPct: 20, scalePct: { normal: 90, q: 105, w: 100, r: 270 }, role: 'Trâu, tầm ngắn nhất. Q làm chậm, W choáng, E giảm sát thương.' },
  'Cung': { reach: 240, healPct: 16, scalePct: { normal: 82, q: 95, w: 95, r: 260 }, role: 'Tầm xa nhất, đánh nhẹ hơn. E chạy nhanh.' },
  'Quạt': { reach: 200, healPct: 14, scalePct: { normal: 74, q: 95, w: 135, r: 250 }, role: 'Mạnh ở W. E hồi linh lực, hồi ít máu nhất.' },
  'Thương': { reach: 220, healPct: 16, scalePct: { normal: 79, q: 105, w: 100, r: 290 }, role: 'Tầm dài, R mạnh. W làm chậm, E che cả đội.' },
  'Bút': { reach: 210, healPct: 18, scalePct: { normal: 74, q: 100, w: 125, r: 270 }, role: 'Thiên về chiêu. Q trói, E hồi máu cho đồng đội.' },
};
export const weaponRule = (weapon: string): WeaponRule => Object.hasOwn(WEAPON_RULES, weapon) ? WEAPON_RULES[weapon] : WEAPON_RULES['Kiếm'];
