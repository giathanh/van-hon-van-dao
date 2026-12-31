import { schoolOf, sectTier } from './sects.js';

export const REALMS = ['Ngưng Khí', 'Trúc Cơ', 'Kết Đan', 'Nguyên Anh', 'Hóa Thần', 'Anh Biến', 'Vấn Đỉnh', 'Âm Hư', 'Dương Thực', 'Khuy Niết', 'Tịnh Niết', 'Toái Niết', 'Không Niết', 'Không Linh', 'Không Huyền', 'Không Kiếp', 'Kim Tôn', 'Thiên Tôn', 'Đại Thiên Tôn', 'Đạp Thiên'];
export const BONUS_CAP = 120; // attack from everything except gear
export const PIECE_ATK_CAP = 120; // the best piece in shop-rules.ts; anything above it is bad data
export const PIECE_HP_CAP = 900; // the same for armor
export const BASE_SPEED = 240; // px per second
export type CultivationBonus = { atk: number; hp: number; mp: number };
const points = (atk: number, hp: number, mp: number): CultivationBonus => ({ atk, hp, mp });
// One attack point trades for 10 HP or 5 MP, see docs/choices.md.
export const YI_JING: Record<string, CultivationBonus> = {
  'Sinh Tử': points(8, 0, 0), 'Nhân Quả': points(4, 20, 10), 'Chân Giả': points(2, 0, 30), 'Luân Hồi': points(2, 60, 0),
  'Sát Lục': points(7, 10, 0), 'Cấm Chế': points(0, 80, 0), 'Thời Gian': points(0, 0, 40), 'Không Gian': points(0, 40, 20),
};
export const ORIGINS: Record<string, CultivationBonus> = {
  'Kim': points(5, 10, 0), 'Mộc': points(0, 60, 0), 'Thủy': points(0, 0, 30), 'Hỏa': points(5, 0, 5),
  'Thổ': points(2, 40, 0), 'Lôi': points(5, 4, 3), 'Sinh Tử': points(0, 30, 15), 'Nhân Quả': points(2, 0, 20), 'Thái Sơ': points(2, 20, 10),
};
export const VALID_YI_JING = Object.keys(YI_JING);
export const VALID_ORIGINS = Object.keys(ORIGINS);
export const MOUNT_SPEED_PCT = 50;

export function cultivationBonus(state: any): CultivationBonus {
  const result = points(0, 0, 0);
  if (VALID_YI_JING.includes(state?.yiJing)) Object.assign(result, YI_JING[state.yiJing]);
  if (Array.isArray(state?.origins)) {
    const valid = new Set<string>(state.origins.filter((o: string) => VALID_ORIGINS.includes(o)));
    for (const name of [...valid].slice(0, 3)) {
      const origin = ORIGINS[name];
      result.atk += origin.atk; result.hp += origin.hp; result.mp += origin.mp;
    }
  }
  return result;
}
export const BEAST_MAX_LEVEL = 21;

const clamp = (value: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(value) || 0)));

export const TITLE_BONUSES: Record<string, { atk?: number; hp?: number; mp?: number }> = {
  'Sơ Nhập Tiên Đồ': { hp: 5 },
  'Trảm Yêu Giả': { atk: 3 },
  'Dược Sư': { mp: 10 },
  'Chiến Thần': { atk: 6 },
  'Đạo Tâm Kiên Định': { hp: 15, mp: 10 },
  'Cổ Thần Chi Thể': { hp: 30, atk: 3 },
  'Đạp Thiên Giả': { hp: 50, mp: 20, atk: 8 },
};

export function titleBonus(state: any): { atk: number; hp: number; mp: number } {
  const b = typeof state?.title === 'string' && Object.hasOwn(TITLE_BONUSES, state.title) ? TITLE_BONUSES[state.title] : undefined;
  return { atk: b?.atk ?? 0, hp: b?.hp ?? 0, mp: b?.mp ?? 0 };
}

export function beastBonus(state: any): { atk: number; hp: number } {
  if (!Array.isArray(state?.beasts) || !state?.activeBeast) return { atk: 0, hp: 0 };
  const beast = state.beasts.find((b: any) => b?.name === state.activeBeast);
  if (!beast) return { atk: 0, hp: 0 };
  const extraLv = Math.max(0, Math.min(BEAST_MAX_LEVEL - 1, Math.floor(Number(beast.level) || 1) - 1));
  const stageBonus = beast.stage === 'Tiến hóa' ? 8 : beast.stage === 'Trưởng thành' ? 4 : 0;
  return { atk: extraLv * 2 + stageBonus, hp: extraLv * 15 + stageBonus * 5 };
}

/** Bonus percent on monster kill rewards from guild level (above level 1). */
export const guildBonusPct = (guildLevel: number) => guildLevel > 1 ? Math.min(50, (Math.floor(guildLevel) - 1) * 5) : 0;

/** Bonus percent on monster kill rewards from party members on the same map. */
export const partyBonusPct = (sameMapCount: number) => sameMapCount > 1 ? Math.min(40, (Math.floor(sameMapCount) - 1) * 10) : 0;

/** Attack from the worn pieces and their enhancement. It stays outside BONUS_CAP, so a better piece always counts (issue #202). */
export function gearBonus(state: any): number {
  let bonus = 0;
  for (const slot of ['weapon', 'armor', 'boots', 'ring']) {
    const item = state?.equipment?.[slot];
    bonus += clamp(item?.atk, PIECE_ATK_CAP) + clamp(item?.plus, 10);
  }
  return bonus;
}

/** Damage bonus computed on the server: gear, plus yi jing, origins, body stars, active beast and title up to BONUS_CAP. */
export function computeBonus(state: any): number {
  let bonus = cultivationBonus(state).atk;
  bonus += clamp(state?.bodyStar, 9) * 4;
  bonus += titleBonus(state).atk;
  bonus += (schoolOf(state?.sect)?.atk ?? 0) * sectTier(state?.sectContribution);
  bonus += beastBonus(state).atk;
  return gearBonus(state) + Math.min(BONUS_CAP, bonus);
}

/** The single source of combat numbers for join, reload and breakthroughs. */
export function derivedStats(realm: string, layer: number, state: any) {
  const r = Math.max(0, REALMS.indexOf(realm));
  // Ngưng Khí grows 12 HP per layer up to 288; later realms continue from there with 80 each.
  const realmHp = r === 0 ? 120 + (layer - 1) * 12 : 288 + r * 80;
  const title = titleBonus(state);
  const beast = beastBonus(state), cultivation = cultivationBonus(state);
  const school = schoolOf(state?.sect), tier = sectTier(state?.sectContribution);
  return {
    maxHp: realmHp + clamp(state?.equipment?.armor?.hp, PIECE_HP_CAP) + clamp(state?.bodyStar, 9) * 50 + title.hp + beast.hp + cultivation.hp + (school?.hp ?? 0) * tier,
    maxMp: 80 + r * 40 + title.mp + cultivation.mp + (school?.mp ?? 0) * tier,
    power: r * 30 + layer * 2,
    bonus: computeBonus(state),
    speed: BASE_SPEED * (1 + (state?.activeMount ? MOUNT_SPEED_PCT / 100 : 0) + (state?.activeWing ? 0.15 : 0)),
  };
}

/** The realm a monster of this level stands at: one level, one realm. */
export const realmOfLevel = (level: number) => REALMS[Math.max(0, Math.min(REALMS.length, Math.floor(level)) - 1)];
/** The realm a visitor of this map should have, that of its weakest monster, or '' where there are none. Advice only: no gate checks it. */
export function realmOfMap(map: string, monsters: Iterable<{ map: string; level: number }>): string {
  let least = Infinity;
  for (const m of monsters) if (m.map === map) least = Math.min(least, m.level);
  return least === Infinity ? '' : realmOfLevel(least);
}
export const isBelow = (realm: string, need: string) => REALMS.indexOf(realm) < REALMS.indexOf(need);
