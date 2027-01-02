// The flag of each sect. Drawn by design/co-tong-mon.ts: run it again instead of editing the SVG files.
import thienPhong from './co-tong-mon/thien-phong-kiem-cac.svg';
import huyetNham from './co-tong-mon/huyet-nham-dao-mon.svg';
import phaQuan from './co-tong-mon/pha-quan-thuong-tong.svg';
import thienCong from './co-tong-mon/thien-cong-lo-phu.svg';
import vanLinh from './co-tong-mon/van-linh-ngu-thu-coc.svg';
import huyenThuan from './co-tong-mon/huyen-thuan-tong.svg';
import thanhHa from './co-tong-mon/thanh-ha-duoc-coc.svg';
import thienCo from './co-tong-mon/thien-co-lau.svg';
import huyenAm from './co-tong-mon/huyen-am-cac.svg';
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
