// The flag of each sect. Drawn by design/co-tong-mon.py: run it again instead of editing the pictures.
import thienPhong from './co-tong-mon/thien-phong-kiem-cac.webp';
import huyetNham from './co-tong-mon/huyet-nham-dao-mon.webp';
import phaQuan from './co-tong-mon/pha-quan-thuong-tong.webp';
import thienCong from './co-tong-mon/thien-cong-lo-phu.webp';
import vanLinh from './co-tong-mon/van-linh-ngu-thu-coc.webp';
import huyenThuan from './co-tong-mon/huyen-thuan-tong.webp';
import thanhHa from './co-tong-mon/thanh-ha-duoc-coc.webp';
import thienCo from './co-tong-mon/thien-co-lau.webp';
import huyenAm from './co-tong-mon/huyen-am-cac.webp';
import { currentSect, type Sect } from '../server/sects';

const FLAGS: Record<Sect, string> = {
  'Thiên Phong Kiếm Các': thienPhong, 'Huyết Nham Đao Môn': huyetNham, 'Phá Quân Thương Tông': phaQuan,
  'Thiên Công Lô Phủ': thienCong, 'Vạn Linh Ngự Thú Cốc': vanLinh, 'Huyền Thuẫn Tông': huyenThuan,
  'Thanh Hà Dược Cốc': thanhHa, 'Thiên Cơ Lâu': thienCo, 'Huyền Âm Các': huyenAm,
};

/** The address of the flag of a saved sect, also under its old name. Nothing for a character without one. */
export function sectFlag(saved?: string): string | undefined {
  const name = currentSect(saved ?? '');
  return Object.hasOwn(FLAGS, name) ? FLAGS[name as Sect] : undefined;
}
