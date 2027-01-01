// Who an NPC is on screen: the sprite on the map and the portrait of the same person in conversation.
// The portraits come from these very sprites or from a sheet of the same person, see design/chan-dung.py, so change both together.
export interface Look { art: string; face: string; realm: string }

export const LOOKS: Record<string, Look> = {
  'npc-truong': { art: 'npc3-sect-10', face: 'truong-thon', realm: 'Phàm nhân' },
  'npc-ly': { art: 'npc3-sect-12', face: 'diep-thanh-hoa', realm: 'Ngưng Hồn' },
  'npc-thuong': { art: 'npc3-town-10', face: 'tho-ren', realm: 'Phàm nhân' },
  'npc-vuong': { art: 'donghua-nu-9', face: 'tan-hon', realm: 'Tàn hồn Luyện Phách' },
  'npc-laonong': { art: 'npc3-town-9', face: 'lao-nong', realm: 'Phàm nhân' },
  'npc-tudo': { art: 'anim-namcung-down-1', face: 'nam-cung-liet', realm: 'Luyện Phách' },
  'npc-hongdiep': { art: 'anim-diepv-down-1', face: 'diep-vu', realm: 'Luyện Phách' },
  'npc-liumi': { art: 'anim-liumy-down-1', face: 'tu-mi-nhi', realm: 'Ngưng Hồn' },
  'npc-thanhthuy': { art: 'anim-thanhthuy2-down-1', face: 'thanh-loi', realm: 'Luyện Phách' },
  'npc-thacsam': { art: 'anim-thacsen-down-1', face: 'cu-nham', realm: 'Luyện Phách' },
  'npc-thienvan': { art: 'anim-thienco-down-1', face: 'thien-co-tu', realm: 'Thông Mạch' },
  'npc-chudat': { art: 'anim-chudat2-down-1', face: 'bach-kiem-sinh', realm: 'Thông Mạch' },
  'npc-langthienhau': { art: 'anim-langhau-down-1', face: 'kim-giap-hau', realm: 'Thông Mạch' },
  'npc-dontien': { art: 'anim-donthien2-down-1', face: 'anh-vo-tung', realm: 'Luyện Phách' },
  'npc-dieutichtuyet': { art: 'anim-tuyetvu-down-1', face: 'tuyet-vu-dao', realm: 'Luyện Phách' },
  'npc-vuonglam-end': { art: 'anim-lamnghich-down-1', face: 'lam-nghich', realm: 'Chí Tôn' },
  // Minor people have one calm portrait.
  'npc-hualiquoc': { art: 'donghua-nu-7', face: 'ma-tieu-quy', realm: 'Hồn phách' },
  'npc-tontai': { art: 'npc-phu-01-7', face: 'ton-thai', realm: 'Ngưng Hồn' },
  'npc-lynguyenphong': { art: 'npc-phu-03-3', face: 'ly-nguyen-phong', realm: 'Hóa Linh' },
  'npc-thanhlam': { art: 'npc-phu-02-1', face: 'thanh-lam', realm: 'Động Hư' },
  'npc-trandao': { art: 'npc-pho-viem', face: 'tran-dao', realm: 'Luyện Phách' },
  'npc-chuongton': { art: 'npc-phu-04-2', face: 'chuong-ton', realm: 'Chí Tôn' },
  'npc-mocbangmi': { art: 'npc-phu-04-1', face: 'moc-bang-mi', realm: 'Thông Mạch' },
  'npc-thatthai': { art: 'npc-phu-02-4', face: 'that-thai', realm: 'Động Hư' },
  'npc-laonhan': { art: 'npc-phu-01-9', face: 'lao-nhan', realm: 'Không rõ' },
};
/** Speaks in the story without standing on a map: the walking Dao Anh wears the same peony, brown hair and white-pink robe. */
export const UYEN_NHI: Look = { art: 'anim-uyennhi-down-1', face: 'uyen-nhi', realm: 'Ngưng Hồn' };
/** `id` is an NPC id or 'uyen-nhi'. */
export const lookOfSpeaker = (id: string): Look | undefined => (id === 'uyen-nhi' ? UYEN_NHI : Object.hasOwn(LOOKS, id) ? LOOKS[id] : undefined);
export const npcArt = (n: { id: string }): string => lookOfSpeaker(n.id)?.art ?? 'donghua-nu-10';

/** Mount on the map and in the panel, by the name kept in the save. */
export const MOUNT_ART: Record<string, string> = { 'Tiên Hạc': 'mount-crane', 'Cửu Vĩ Hồ Cưỡi': 'mount-fox', 'Hỏa Phượng Linh Cưỡi': 'mount-phoenix', 'Thái Cổ Lôi Long Cưỡi': 'mount-dragon' };
/** Icon of each pair of wings in the panel. On the map they show as a flying sword. */
export const WING_ICONS: Record<string, string> = { 'Băng Lam Chi Dực': 'mount4-5', 'Hỏa Diễm Chi Dực': 'mount4-6', 'Thất Thải Tiên Dực': 'mount2-14' };
/** Portrait of a Đạo Ảnh: its file carries the save name without accents, 'Kim Giáp Hầu' -> 'kim-giap-hau'. */
export const daoAnhFace = (id: string): string => id.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replaceAll(' ', '-');
