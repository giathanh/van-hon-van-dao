/** Story stages in increasing order. The monster scale remains 1..20. */
export const STAGES = ['Khai Hồn', 'Ngưng Hồn', 'Luyện Phách', 'Thông Mạch', 'Hóa Linh', 'Quy Nguyên', 'Thiên Tượng', 'Động Hư', 'Chí Tôn'] as const;
export const REALMS: string[] = [...STAGES];
export const TOP_LAYER = 9;
export const LEGACY_REALMS = ['Ngưng Khí', 'Trúc Cơ', 'Kết Đan', 'Nguyên Anh', 'Hóa Thần', 'Anh Biến', 'Vấn Đỉnh', 'Âm Hư', 'Dương Thực', 'Khuy Niết', 'Tịnh Niết', 'Toái Niết', 'Không Niết', 'Không Linh', 'Không Huyền', 'Không Kiếp', 'Kim Tôn', 'Thiên Tôn', 'Đại Thiên Tôn', 'Đạp Thiên'];
// For each monster level (old realm), its stage and inclusive layer interval.
export const BANDS = [
  [1, 1, 9],
  [2, 1, 4], [2, 5, 9], [3, 1, 4], [3, 5, 9], [4, 1, 4], [4, 5, 9],
  [5, 1, 3], [5, 4, 6], [5, 7, 9], [6, 1, 3], [6, 4, 6], [6, 7, 9],
  [7, 1, 3], [7, 4, 6], [7, 7, 9], [8, 1, 4], [8, 5, 9], [9, 1, 8], [9, 9, 9],
] as const;

export function combatLevel(realm: string, layer = 1) {
  const stage = REALMS.indexOf(realm) + 1;
  return Math.max(1, BANDS.findIndex(([r, start, end]) => r === stage && layer >= start && layer <= end) + 1);
}
export function bridgeLayer(crossed: number) {
  return crossed >= 9 ? TOP_LAYER : Math.min(8, 1 + crossed);
}
export function stageOf(old: { realm: string; cultivation?: number; layer?: number; bridge?: number }): { realm: number; layer: number } {
  const stage = REALMS.indexOf(old.realm) + 1;
  if (stage) {
    const layer = old.layer ?? 1;
    if (!Number.isInteger(layer) || layer < 1 || layer > TOP_LAYER) throw new RangeError('Tầng không hợp lệ');
    return { realm: stage, layer };
  }
  const i = LEGACY_REALMS.indexOf(old.realm);
  if (!BANDS[i]) throw new RangeError('Cảnh giới không hợp lệ');
  const [realm, first, last] = BANDS[i];
  const cultivation = Math.max(0, old.cultivation ?? 0);
  let fraction = cultivation / (60_000 + i * 35_000);
  if (i === 0) {
    let layer = old.layer ?? 1;
    if (old.layer === undefined) while (layer < 15 && cultivation >= 250 * layer * (layer + 1)) layer++;
    fraction = (layer - 1) / 15;
  } else if (realm === STAGES.length) {
    return { realm, layer: first === last ? last : Math.min(last, bridgeLayer(Math.max(0, Math.floor(old.bridge ?? 0)))) };
  }
  return { realm, layer: Math.min(last, first + Math.floor(Math.max(0, fraction) * (last - first + 1))) };
}

/** Interpolate between combat levels. At R1 each bucket covers up to two of the former 15 layers. */
export function baseStats(realm: string, layer: number) {
  const i = combatLevel(realm, layer) - 1;
  if (!i) {
    const steps = Math.ceil(layer * 15 / TOP_LAYER) - 1;
    return { maxHp: 120 + steps * 12, maxMp: 80, power: 2 + steps * 2 };
  }
  const [, start, end] = BANDS[i];
  const rank = i + (layer - start) / (end - start + 1);
  return { maxHp: 288 + Math.round(rank * 80), maxMp: 80 + Math.round(rank * 40), power: 2 + Math.round(rank * 30) };
}
