// The shop (issue #195): what the game itself sells for Linh Thạch. Shared by server and client, so the button and the API refuse for the same reason.
// Also the pieces monsters drop (issue #217): which monster drops what is in drops.ts.
// Fashion keeps its prices in fashion-rules.ts, mounts and wings in extras.ts.
import { BANDS, REALMS } from './realms.js';
import { viNumber } from './vi-format.js';

/** Worst to best. A slot holds one piece, so the shop, the forge and a dropped piece only ever replace it with a better grade. The shop sells up to Địa phẩm, the rest only drops. */
export const GRADES = ['Phàm Khí', 'Linh Khí', 'Huyền phẩm', 'Địa phẩm', 'Thiên phẩm', 'Bảo Khí', 'Linh Bảo', 'Thánh Khí', 'Thần Khí', 'Đạo Khí'];
export const GEAR_SLOTS = { weapon: 'Vũ khí', armor: 'Giáp', boots: 'Giày', ring: 'Nhẫn' } as const;
export type GearSlot = keyof typeof GEAR_SLOTS;
export type Piece = { name: string; grade: string; plus: number; atk?: number; hp?: number };
/** Enhancing adds one level, and one attack, at a time up to this level. */
export const GEAR_MAX_PLUS = 10;
/** Spirit stones for the next level of a piece that is at `plus`. */
export const enhanceCost = (plus: number) => (plus + 1) * 50;
export type DropGear = { slot: GearSlot; name: string; grade: string; realm: string; atk?: number; hp?: number };
export type Gear = DropGear & { price: number };

const set = (id: string, grade: string, realm: string, price: number, pieces: Record<GearSlot, { name: string; atk?: number; hp?: number }>): Record<string, Gear> =>
  Object.fromEntries(Object.entries(pieces).map(([slot, piece]) => [`${slot}-${id}`, { slot: slot as GearSlot, grade, realm, price, ...piece }]));

export const GEAR: Record<string, Gear> = {
  ...set('linh', 'Linh Khí', 'Khai Hồn', 150, {
    weapon: { name: 'Tiên Kiếm', atk: 15 }, armor: { name: 'Tiên Giáp', hp: 80 }, boots: { name: 'Đạp Vân Ngoa', atk: 2 }, ring: { name: 'Tụ Linh Giới', atk: 8 } }),
  ...set('huyen', 'Huyền phẩm', 'Ngưng Hồn', 800, {
    weapon: { name: 'Huyền Quang Binh', atk: 22 }, armor: { name: 'Huyền Quang Giáp', hp: 160 }, boots: { name: 'Huyền Quang Ngoa', atk: 4 }, ring: { name: 'Huyền Quang Giới', atk: 12 } }),
  ...set('dia', 'Địa phẩm', 'Ngưng Hồn', 2500, {
    weapon: { name: 'Địa Mạch Binh', atk: 30 }, armor: { name: 'Địa Mạch Giáp', hp: 280 }, boots: { name: 'Địa Mạch Ngoa', atk: 8 }, ring: { name: 'Địa Mạch Giới', atk: 16 } }),
};

const dropSet = (theme: string, grade: string, realm: string, weapon: number, armor: number, boots: number, ring: number): Record<string, DropGear> => {
  const pieces: DropGear[] = [
    { slot: 'weapon', name: `${theme} Binh`, grade, realm, atk: weapon }, { slot: 'armor', name: `${theme} Giáp`, grade, realm, hp: armor },
    { slot: 'boots', name: `${theme} Ngoa`, grade, realm, atk: boots }, { slot: 'ring', name: `${theme} Giới`, grade, realm, atk: ring }];
  return Object.fromEntries(pieces.map((x) => [x.name, x]));
};
/** By name, because a dropped piece lies in the bag as an item of that name until it is worn: the market, auctions and trades move it like any other item.
 *  One grade for every three realms after Ngưng Hồn. */
export const DROP_GEAR: Record<string, DropGear> = {
  ...dropSet('Xích Sa', 'Thiên phẩm', 'Luyện Phách', 40, 360, 11, 22),
  ...dropSet('Viêm Sương', 'Bảo Khí', 'Thông Mạch', 52, 450, 15, 29),
  ...dropSet('Vạn Tượng', 'Linh Bảo', 'Hóa Linh', 66, 550, 19, 37),
  ...dropSet('Diêu Quang', 'Thánh Khí', 'Quy Nguyên', 82, 660, 24, 46),
  ...dropSet('Thái Hằng', 'Thần Khí', 'Thiên Tượng', 100, 780, 29, 56),
  ...dropSet('Khởi Nguyên', 'Đạo Khí', 'Chí Tôn', 120, 900, 35, 68),
};
/** A spare piece breaks into one shard of its grade; this many shards make a piece of the player's choice, so bad luck ends. */
export const SHARDS_PER_PIECE = 3;
export const shardOf = (grade: string) => `Mảnh ${grade}`;

/** Two Linh Thảo earn 25 Linh Thạch as a sect task, so one must cost more than 12. No pill that raises tu vi: that would sell realms. */
export const SUPPLIES: Record<string, { price: number; daily: number }> = {
  'Hồi Xuân Đan': { price: 50, daily: 10 },
  'Linh Thảo': { price: 15, daily: 20 },
  'Linh Ngư': { price: 15, daily: 10 },
};

/** Gating stays on the original monster scale, including grades unlocked mid-stage. */
const GRADE_LEVEL = [1, 1, 2, 3, 4, 7, 10, 13, 16, 19];
export const gearLayer = (gear: DropGear) => BANDS[(GRADE_LEVEL[GRADES.indexOf(gear.grade)] ?? 1) - 1][1];
export const gearNeed = (gear: DropGear) => gear.realm + (gearLayer(gear) > 1 ? ' tầng ' + gearLayer(gear) : '');

/** -1 for an empty slot, 0 for anything unknown. */
export const gradeRank = (piece?: { grade?: string } | null) => (piece ? Math.max(0, GRADES.indexOf(piece.grade ?? '')) : -1);
export const realmReached = (realm: string, need: string) => REALMS.indexOf(realm) >= REALMS.indexOf(need);
/** Why this piece cannot be had, or '' when only the price is left. */
export function gearRefusal(gear: DropGear, realm: string, worn?: Piece | null, layer = 1): string {
  if (worn?.name === gear.name) return `Đã có ${gear.name}`;
  if (gradeRank(worn) >= gradeRank(gear)) return `${worn!.name} đang đeo không kém hơn`;
  if (!realmReached(realm, gear.realm) || (realm === gear.realm && layer < gearLayer(gear))) return `Cần đạt cảnh giới ${gearNeed(gear)}`;
  return '';
}
/** The piece as it is worn: the enhancement of the old one carries over. */
export function pieceOf(gear: DropGear, plus = 0): Piece {
  const { name, grade, atk, hp } = gear;
  return { name, grade, plus, ...(atk && { atk }), ...(hp && { hp }) };
}

/** What was bought on `day`; withDefaults() starts a new one every day. */
export type ShopDay = { day: string; bought: Record<string, number> };
export const leftToday = (id: string, shop: ShopDay) => Math.max(0, SUPPLIES[id].daily - (shop.bought[id] ?? 0));
export const stonesShort = (price: number, stones: number) => (stones < price ? `Còn thiếu ${viNumber(price - stones)} Linh Thạch` : '');
