// The sects a player can join. No imports: the server and the client both read this file.

/** In the order of docs/story/factions (SEC-01 to SEC-09). The name itself is saved in state.sect. */
export const SECTS = ['Thiên Phong Kiếm Các', 'Huyết Nham Đao Môn', 'Phá Quân Thương Tông', 'Thiên Công Lô Phủ', 'Vạn Linh Ngự Thú Cốc',
  'Huyền Thuẫn Tông', 'Thanh Hà Dược Cốc', 'Thiên Cơ Lâu', 'Huyền Âm Các'] as const;
export type Sect = typeof SECTS[number];

/** Names saved before the world became Vạn Hồn Vấn Đạo. Keep them: a character that has not logged in since still carries one. */
export const OLD_SECTS: Record<string, Sect> = {
  'Cửu Tiêu Tông': 'Thiên Phong Kiếm Các', 'Huyền Đạo Tông': 'Huyền Thuẫn Tông', 'Vân Thiên Tông': 'Thanh Hà Dược Cốc',
  'Luyện Hồn Tông': 'Huyền Âm Các', 'Thiên Cơ Tông': 'Thiên Cơ Lâu',
};

/** Today's name of a saved sect; an unknown one is kept as it is. */
export const currentSect = (saved: string): string => (Object.hasOwn(OLD_SECTS, saved) ? OLD_SECTS[saved] : saved);

export const SECT_TASKS_PER_DAY = 20;
export const SECT_TASK_REWARD = 25;
export const SECT_CREDIT = 20;
export const sectTier = (credit: number) => credit >= 100 ? 2 : credit >= 40 ? 1 : 0;
export const sectRank = (credit: number) => ['Ngoại môn', 'Nội môn', 'Chân truyền'][sectTier(credit)];

// Four points per tier. No profile can raise one attribute without giving up another.
type School = { atk: number; hp: number; mp: number; task: string; item: string; amount: number };
export const SCHOOLS: Record<Sect, School> = {
  'Thiên Phong Kiếm Các': { atk: 4, hp: 0, mp: 0, task: 'Rèn kiếm cốt', item: 'Thú Cốt', amount: 3 },
  'Huyết Nham Đao Môn': { atk: 3, hp: 6, mp: 0, task: 'Khao quân', item: 'Rau Cải', amount: 5 },
  'Phá Quân Thương Tông': { atk: 2, hp: 12, mp: 0, task: 'Tiếp quân lương', item: 'Lúa', amount: 3 },
  'Thiên Công Lô Phủ': { atk: 2, hp: 0, mp: 8, task: 'Cấp dầu cho lò rèn', item: 'Bắp', amount: 2 },
  'Vạn Linh Ngự Thú Cốc': { atk: 1, hp: 12, mp: 4, task: 'Nuôi linh thú', item: 'Sữa Bò', amount: 1 },
  'Huyền Thuẫn Tông': { atk: 0, hp: 24, mp: 0, task: 'Tiếp tế trạm gác', item: 'Trứng Gà', amount: 2 },
  'Thanh Hà Dược Cốc': { atk: 0, hp: 12, mp: 8, task: 'Nấu dược thiện', item: 'Cà Rốt', amount: 3 },
  'Thiên Cơ Lâu': { atk: 1, hp: 0, mp: 12, task: 'Bày trận dưới nước', item: 'Linh Ngư', amount: 2 },
  'Huyền Âm Các': { atk: 0, hp: 0, mp: 16, task: 'Chuẩn bị trà dưỡng giọng', item: 'Sữa Dê', amount: 1 },
};
export function schoolOf(sect?: string) {
  const name = currentSect(sect ?? '');
  return Object.hasOwn(SCHOOLS, name) ? SCHOOLS[name as Sect] : undefined;
}
