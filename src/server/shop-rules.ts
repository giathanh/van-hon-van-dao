// The shop (issue #195): what the game itself sells for Linh Thạch. Shared by server and client, so the button and the API refuse for the same reason.
// Fashion keeps its prices in fashion-rules.ts, mounts and wings in extras.ts.
import { REALMS } from './stats.js';

/** Worst to best. A slot holds one piece, so the shop and the forge only ever replace it with a better grade. */
export const GRADES = ['Phàm Khí', 'Linh Khí', 'Huyền phẩm', 'Địa phẩm'];
export const GEAR_SLOTS = { weapon: 'Vũ khí', armor: 'Giáp', boots: 'Giày', ring: 'Nhẫn' } as const;
export type GearSlot = keyof typeof GEAR_SLOTS;
export type Piece = { name: string; grade: string; plus: number; atk?: number; hp?: number };
export type Gear = { slot: GearSlot; name: string; grade: string; realm: string; price: number; atk?: number; hp?: number };

const set = (id: string, grade: string, realm: string, price: number, pieces: Record<GearSlot, { name: string; atk?: number; hp?: number }>): Record<string, Gear> =>
  Object.fromEntries(Object.entries(pieces).map(([slot, piece]) => [`${slot}-${id}`, { slot: slot as GearSlot, grade, realm, price, ...piece }]));

export const GEAR: Record<string, Gear> = {
  ...set('linh', 'Linh Khí', 'Ngưng Khí', 150, {
    weapon: { name: 'Tiên Kiếm', atk: 15 }, armor: { name: 'Tiên Giáp', hp: 80 }, boots: { name: 'Đạp Vân Ngoa', atk: 2 }, ring: { name: 'Tụ Linh Giới', atk: 8 } }),
  ...set('huyen', 'Huyền phẩm', 'Trúc Cơ', 800, {
    weapon: { name: 'Huyền Quang Binh', atk: 22 }, armor: { name: 'Huyền Quang Giáp', hp: 160 }, boots: { name: 'Huyền Quang Ngoa', atk: 4 }, ring: { name: 'Huyền Quang Giới', atk: 12 } }),
  ...set('dia', 'Địa phẩm', 'Kết Đan', 2500, {
    weapon: { name: 'Địa Mạch Binh', atk: 30 }, armor: { name: 'Địa Mạch Giáp', hp: 280 }, boots: { name: 'Địa Mạch Ngoa', atk: 8 }, ring: { name: 'Địa Mạch Giới', atk: 16 } }),
};

/** Two Linh Thảo earn 25 Linh Thạch as a sect task, so one must cost more than 12. No pill that raises tu vi: that would sell realms. */
export const SUPPLIES: Record<string, { price: number; daily: number }> = {
  'Hồi Xuân Đan': { price: 50, daily: 10 },
  'Linh Thảo': { price: 15, daily: 20 },
  'Linh Ngư': { price: 15, daily: 10 },
};

/** -1 for an empty slot, 0 for anything unknown. */
export const gradeRank = (piece?: { grade?: string } | null) => (piece ? Math.max(0, GRADES.indexOf(piece.grade ?? '')) : -1);
export const realmReached = (realm: string, need: string) => REALMS.indexOf(realm) >= REALMS.indexOf(need);
/** Why this piece cannot be had, or '' when only the price is left. */
export function gearRefusal(gear: Gear, realm: string, worn?: Piece | null): string {
  if (worn?.name === gear.name) return `Đã có ${gear.name}`;
  if (gradeRank(worn) >= gradeRank(gear)) return `${worn!.name} đang đeo không kém hơn`;
  if (!realmReached(realm, gear.realm)) return `Cần đạt cảnh giới ${gear.realm}`;
  return '';
}
/** The piece as it is worn: the enhancement of the old one carries over. */
export function pieceOf(gear: Gear, plus = 0): Piece {
  const { name, grade, atk, hp } = gear;
  return { name, grade, plus, ...(atk && { atk }), ...(hp && { hp }) };
}

/** What was bought on `day`; withDefaults() starts a new one every day. */
export type ShopDay = { day: string; bought: Record<string, number> };
export const leftToday = (id: string, shop: ShopDay) => Math.max(0, SUPPLIES[id].daily - (shop.bought[id] ?? 0));
export const stonesShort = (price: number, stones: number) => (stones < price ? `Còn thiếu ${(price - stones).toLocaleString('vi')} Linh Thạch` : '');
