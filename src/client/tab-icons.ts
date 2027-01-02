// Line icons of the popup tabs, drawn in the colour of their label. One path each, on a 24x24 grid.
import type { PanelName } from './panel-navigation';

/** The tabs that the bag and the shop draw from their own data. */
export const SHELVES = ['Vật phẩm', 'Luyện đan'] as const;
export const COUNTERS = ['Trang phục', 'Trang bị', 'Đồ rơi', 'Vật phẩm', 'Thú cưỡi'] as const;

const BAG = 'M6 8h12l2 12H4zM9 8a3 3 0 0 1 6 0', SHIELD = 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z', ROBE = 'M8 4l4 2 4-2 5 4-3 3v9H6v-9L3 8z';
const PAW = 'M12 20c-4 0-6-2-5-5s3-4 5-4 4 1 5 4-1 5-5 5zM5 9v1M9 5v1M15 5v1M19 9v1';

export const TAB_ICONS: Partial<Record<PanelName | typeof SHELVES[number] | typeof COUNTERS[number], string>> = {
  'Tổng quan': 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-5 4-7 8-7s7 2 8 7',
  'Trang bị': SHIELD,
  'Kỹ năng': 'M13 2L5 14h6l-1 8 8-12h-6z',
  'Hồn hoàn': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  'Ngoại hình': ROBE,
  'Đồng hành': PAW,
  'Tu luyện': 'M12 21c5 0 8-3 9-7-4 0-7 1-9 7zM12 21c-5 0-8-3-9-7 4 0 7 1 9 7zM12 21c-3-4-3-10 0-15 3 5 3 11 0 15z',
  'Chính tuyến': 'M5 3h10l4 4v14H5zM9 11h6M9 15h6',
  'Hằng ngày': 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M2 12h2M20 12h2',
  'Hoạt động': 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  'Tông môn': 'M3 9l9-6 9 6M5 9v11M19 9v11M3 20h18M10 20v-6h4v6',
  'Bang hội': 'M6 21V3M6 4h12l-3 4 3 4H6',
  'Tổ đội': 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-4 2-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M17 14c3 0 4 2 4 6',
  'Quầy chiến công': 'M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 13l-2 8 5-3 5 3-2-8',
  'Tài khoản': 'M14 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 10l-7 7v4h4v-3h3v-3h2v-4',
  'Âm thanh': 'M4 9v6h4l5 5V4L8 9zM17 9c1 2 1 4 0 6M20 6c2 4 2 8 0 12',
  'Treo máy': 'M4 20L18 6l2-3-3 2L3 19zM20 20L6 6 4 3l3 2 14 14M15 18l3-3M6 15l3 3',
  'Phím tắt': 'M3 7h18v10H3zM7 11h1M11 11h1M15 11h1M8 14h8',
  'Giao diện': 'M3 4h18v13H3zM12 17v3M8 20h8M3 8h18M9 8v9',
  'Nông trại': 'M12 21V9M12 13c-5 0-7-3-7-7 5 0 7 3 7 7zM12 10c0-4 2-6 7-7 0 4-2 7-7 7z',
  'Chợ': 'M4 11v9h16v-9M3 10l2-6h14l2 6zM9 20v-5h6v5',
  'Xếp hạng': 'M4 20v-7h5v7M9 20V6h6v14M15 20v-10h5v10M3 20h18',
  'Bạn bè': 'M12 20C5 15 3 12 3 9a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 3-2 6-9 11z',
  'Hộp thư': 'M3 6h18v13H3zM3 7l9 7 9-7',
  'Vật phẩm': BAG,
  'Luyện đan': 'M5 9h14v4a7 7 0 0 1-14 0zM8 19l-1 2M16 19l1 2M9 6c0-2 2-1 2-3M14 6c0-2 2-1 2-3',
  'Trang phục': ROBE,
  'Đồ rơi': 'M12 3l8 6-8 12L4 9zM4 9h16M9 9l3 12 3-12',
  'Thú cưỡi': PAW,
};

/** The icon of a tab, or nothing when it has none. Decoration: the label beside it says the same. */
export function tabIcon(name: string): SVGSVGElement | '' {
  const d = TAB_ICONS[name as keyof typeof TAB_ICONS];
  if (!d) return '';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', d); svg.append(path);
  return svg;
}
