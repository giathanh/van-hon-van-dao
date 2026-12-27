// What the landing page says about regions, weapons and Đạo Ảnh. Names, skills and monsters come from the game's own tables,
// and the Record types make `pnpm run typecheck` fail when a region, weapon or Đạo Ảnh is added without a text here.
import { MAPS, MONSTERS } from '../server/world';
import { SKILLS } from '../server/rules';
import { DAO_ANH_NAMES } from '../server/dao-anh';

const images = import.meta.glob<string>('./img/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
export const image = (name: string): string => images[`./img/${name}.webp`];

/** The personal cave and the farm are not stops on the road between regions. */
type RegionId = Exclude<keyof typeof MAPS, 'cave' | 'nongtrai'>;
/** In the order the portals connect them. */
const REGION_TEXT: Record<RegionId, string> = {
  village: 'Ngôi làng nhỏ bên hồ sen, nơi mọi nhân vật bắt đầu. Dân làng có giờ giấc riêng: sáng ra đồng, tối thắp đèn.',
  sect: 'Núi của Thiên Phong Kiếm Các. Leo hết 81 bậc Kiếm Thê là đủ tư cách hỏi chuyện đệ tử trong các.',
  battlefield: 'Sa mạc lá đỏ, bên dưới là cả một tòa thành cổ bị cát vùi. Ở đây ai cũng có thể ra tay với bạn.',
  sea: 'Hẻm núi đá đỏ của Huyết Nham Đao Môn, nơi boss thế giới Cổ Lôi Giao xuất hiện. Người chơi được tự do giao đấu.',
  chutuoc: 'Thành của thợ rèn, lò Địa Hỏa chưa bao giờ tắt.',
  tuyetvuc: 'Vùng tuyết phía bắc, nơi dấu chân biến mất rất nhanh và sông băng biết phát ra tiếng.',
  thienvan: 'Thành phố cái gì cũng có giá, từ thẻ trận tới hồn hoàn.',
  lathien: 'Một giấc mộng làm từ ký ức cũ. Thấy người quen thì đừng gọi tên.',
  dongphugioi: 'Phế tích của một tông môn cháy từ ngàn năm trước, tới nay vẫn có người vào đào bới.',
  tiencuong: 'Thung lũng của lời hẹn giữa người và hồn thú, khắc trên một tảng đá ở cửa cốc.',
  dapthien: 'Điểm cuối của con đường. Dưới vực có tiếng gì đó đang gọi.',
};
export const REGIONS = (Object.keys(REGION_TEXT) as RegionId[]).map(id => {
  const foes = MONSTERS.filter(m => m.map === id), levels = foes.map(m => m.level);
  return {
    id, name: MAPS[id].name, text: REGION_TEXT[id], foes: [...new Set(foes.map(m => m.name))],
    levels: `Cấp ${Math.min(...levels)}–${Math.max(...levels)}`,
  };
});

/** Icon in public/assets/hud (the same ones as on the character screen) and where the skills come from. */
const WEAPON_INFO: Record<string, { icon: string; from: string }> = {
  'Kiếm': { icon: 'weapon4-0', from: 'Chiêu của Thiên Phong Kiếm Các' },
  'Đao': { icon: 'weapon4-1', from: 'Chiêu của Huyết Nham Đao Môn' },
  'Thương': { icon: 'weapon4-2', from: 'Chiêu của Phá Quân Thương Tông' },
  'Trượng': { icon: 'weapon4-3', from: 'Chiêu của Thanh Hà Dược Cốc' },
  'Quyền': { icon: 'icon-quyen', from: 'Chiêu của Huyền Thuẫn Tông' },
  'Cung': { icon: 'weapon4-4', from: 'Chiêu của những cung thủ tán tu' },
  'Quạt': { icon: 'weapon4-5', from: 'Chiêu của Huyền Âm Các' },
  'Bút': { icon: 'weapon4-6', from: 'Chiêu của Thiên Cơ Lâu' },
};
export const WEAPONS = Object.entries(WEAPON_INFO).map(([name, info]) => ({ name, ...info, skills: SKILLS[name] }));
export const SLOTS = [['normal', 'Đánh thường'], ['q', 'Chiêu 1'], ['w', 'Chiêu 2'], ['e', 'Chiêu 3, hồi máu'], ['r', 'Tuyệt chiêu']] as const;

const START = 'Có từ đầu', STONES = 'Mở bằng Linh Thạch';
const DAO_ANH_INFO: Record<keyof typeof DAO_ANH_NAMES, { art: string; how: string }> = {
  'Lâm Nghịch': { art: 'tan-mac', how: START },
  'Uyển Nhi': { art: 'tieu-chieu-nguyet', how: START },
  'Nam Cung Liệt': { art: 'ha-hau-liet', how: 'Cốt truyện, chương 2' },
  'Thanh Lôi': { art: 'to-van', how: 'Cốt truyện, chương 3' },
  'Thiên Cơ Tử': { art: 'van-hac', how: 'Cốt truyện, chương 4' },
  'Điệp Vũ': { art: 'lac-thanh-y', how: 'Cốt truyện, chương 5' },
  'Tử Mị Nhi': { art: 'tich-dao', how: STONES },
  'Bạch Kiếm Sinh': { art: 'lac-kinh-hong', how: STONES },
  'Tuyết Vũ Dao': { art: 'cam-van-khanh', how: STONES },
  'Ảnh Vô Tung': { art: 'ach', how: STONES },
  'Cự Nham': { art: 'ha-hau-tran', how: STONES },
  'Kim Giáp Hầu': { art: 'manh-kinh', how: STONES },
};
export const FIGURES = (Object.keys(DAO_ANH_INFO) as (keyof typeof DAO_ANH_NAMES)[])
  .map(id => ({ name: DAO_ANH_NAMES[id], ...DAO_ANH_INFO[id] }));
