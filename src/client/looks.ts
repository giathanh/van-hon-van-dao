// Who an NPC is on screen: the sprite on the map and the portrait of the same person in conversation.
// The portraits come from these very sprites or from a sheet of the same person, see design/chan-dung.py, so change both together.
export interface Look { art: string; face: string; realm: string }

export const LOOKS: Record<string, Look> = {
  'npc-truong': { art: 'npc3-sect-10', face: 'truong-thon', realm: 'Phàm nhân' },
  'npc-ly': { art: 'npc3-sect-12', face: 'diep-thanh-hoa', realm: 'Trúc Cơ' },
  'npc-thuong': { art: 'npc3-town-10', face: 'tho-ren', realm: 'Phàm nhân' },
  'npc-vuong': { art: 'donghua-nu-9', face: 'tan-hon', realm: 'Tàn hồn Hóa Thần' },
  'npc-laonong': { art: 'npc3-town-9', face: 'lao-nong', realm: 'Phàm nhân' },
  'npc-tudo': { art: 'anim-namcung-down-1', face: 'nam-cung-liet', realm: 'Nguyên Anh' },
  'npc-hongdiep': { art: 'anim-diepv-down-1', face: 'diep-vu', realm: 'Nguyên Anh' },
  'npc-liumi': { art: 'anim-liumy-down-1', face: 'tu-mi-nhi', realm: 'Kết Đan' },
  'npc-thanhthuy': { art: 'anim-thanhthuy2-down-1', face: 'thanh-loi', realm: 'Nguyên Anh' },
  'npc-thacsam': { art: 'anim-thacsen-down-1', face: 'cu-nham', realm: 'Hóa Thần' },
  'npc-thienvan': { art: 'anim-thienco-down-1', face: 'thien-co-tu', realm: 'Vấn Đỉnh' },
  'npc-chudat': { art: 'anim-chudat2-down-1', face: 'bach-kiem-sinh', realm: 'Anh Biến' },
  'npc-langthienhau': { art: 'anim-langhau-down-1', face: 'kim-giap-hau', realm: 'Anh Biến' },
  'npc-dontien': { art: 'anim-donthien2-down-1', face: 'anh-vo-tung', realm: 'Hóa Thần' },
  'npc-dieutichtuyet': { art: 'anim-tuyetvu-down-1', face: 'tuyet-vu-dao', realm: 'Hóa Thần' },
  'npc-vuonglam-end': { art: 'anim-lamnghich-down-1', face: 'lam-nghich', realm: 'Đạp Thiên' },
  // Minor people have one calm portrait.
  'npc-hualiquoc': { art: 'donghua-nu-7', face: 'ma-tieu-quy', realm: 'Hồn phách' },
  'npc-tontai': { art: 'npc-phu-01-7', face: 'ton-thai', realm: 'Kết Đan' },
  'npc-lynguyenphong': { art: 'npc-phu-03-3', face: 'ly-nguyen-phong', realm: 'Âm Hư' },
  'npc-thanhlam': { art: 'npc-phu-02-1', face: 'thanh-lam', realm: 'Kim Tôn' },
  'npc-trandao': { art: 'npc-pho-viem', face: 'tran-dao', realm: 'Hóa Thần' },
  'npc-chuongton': { art: 'npc-phu-04-2', face: 'chuong-ton', realm: 'Đại Thiên Tôn' },
  'npc-mocbangmi': { art: 'npc-phu-04-1', face: 'moc-bang-mi', realm: 'Vấn Đỉnh' },
  'npc-thatthai': { art: 'npc-phu-02-4', face: 'that-thai', realm: 'Thiên Tôn' },
  'npc-laonhan': { art: 'npc-phu-01-9', face: 'lao-nhan', realm: 'Không rõ' },
};
/** Speaks in the story without standing on a map: the walking Dao Anh wears the same peony, brown hair and white-pink robe. */
export const UYEN_NHI: Look = { art: 'anim-uyennhi-down-1', face: 'uyen-nhi', realm: 'Kết Đan' };
/** `id` is an NPC id or 'uyen-nhi'. */
export const lookOfSpeaker = (id: string): Look | undefined => (id === 'uyen-nhi' ? UYEN_NHI : Object.hasOwn(LOOKS, id) ? LOOKS[id] : undefined);
export const npcArt = (n: { id: string }): string => lookOfSpeaker(n.id)?.art ?? 'donghua-nu-10';

/** Mount on the map and in the panel, by the name kept in the save. */
export const MOUNT_ART: Record<string, string> = { 'Tiên Hạc': 'mount-crane', 'Cửu Vĩ Hồ Cưỡi': 'mount-fox', 'Hỏa Phượng Linh Cưỡi': 'mount-phoenix', 'Thái Cổ Lôi Long Cưỡi': 'mount-dragon' };
/** Icon of each pair of wings in the panel. On the map they show as a flying sword. */
export const WING_ICONS: Record<string, string> = { 'Băng Lam Chi Dực': 'mount4-5', 'Hỏa Diễm Chi Dực': 'mount4-6', 'Thất Thải Tiên Dực': 'mount2-14' };
/** Portrait of a Đạo Ảnh: its file carries the save name without accents, 'Kim Giáp Hầu' -> 'kim-giap-hau'. */
export const daoAnhFace = (id: string): string => id.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replaceAll(' ', '-');

export const MOUNT_MOTION: Record<string, { seat: number; hover: number; left: boolean; period: number; colour: number }> = {
  'mount-crane': { seat: 28, hover: 13, left: true, period: 780, colour: 0xd9fbff },
  'mount-fox': { seat: 23, hover: 0, left: true, period: 310, colour: 0xe0bc89 },
  'mount-phoenix': { seat: 31, hover: 16, left: true, period: 630, colour: 0xff8231 },
  'mount-dragon': { seat: 26, hover: 19, left: true, period: 940, colour: 0x90bcff },
};
export function mountMotion(art: string, phase: number, moving: boolean, calm: boolean, left = false) {
  const m = MOUNT_MOTION[art], wave = calm ? 0 : Math.sin(phase);
  const height = m.hover ? m.hover + wave * (moving ? 4 : 2) : moving ? 4 * Math.max(0, wave) : 0;
  const tilt = wave * (art === 'mount-dragon' ? 5 : moving ? 2 : 0.6);
  const lift = m.seat + height;
  return { height, lift, riderY: -lift, flipX: left !== m.left, angle: left ? -tilt : tilt };
}
