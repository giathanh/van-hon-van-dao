/** One popup each, opened from the menu bar of the HUD. */
export const HERO = ['Nhân vật', 'Túi đồ', 'Nhiệm vụ', 'Cửa hàng', 'Tông bang', 'Cài đặt', 'Khác'] as const;
export type Section = typeof HERO[number];

/** The tabs of a popup. The bag and the shop draw their own row of tabs, from their own data. */
const SUBTABS = {
  'Nhân vật': ['Tổng quan', 'Trang bị', 'Kỹ năng', 'Hồn hoàn', 'Ngoại hình', 'Đồng hành', 'Tu luyện'],
  'Nhiệm vụ': ['Chính tuyến', 'Hằng ngày', 'Hoạt động'],
  'Tông bang': ['Tông môn', 'Bang hội', 'Tổ đội', 'Quầy chiến công'],
  'Cài đặt': ['Tài khoản', 'Âm thanh', 'Treo máy', 'Phím tắt', 'Giao diện'],
  'Khác': ['Nông trại', 'Chợ', 'Xếp hạng', 'Bạn bè', 'Hộp thư'],
} as const;
type Group = keyof typeof SUBTABS;
type Tab = typeof SUBTABS[Group][number];

/** A second row, under two of the tabs of Khác. */
const INNER = {
  'Nông trại': ['Nông trại', 'Động phủ'],
  'Chợ': ['Sạp hàng', 'Đấu giá', 'Giao dịch', 'Nông sản'],
} as const;
type Parent = keyof typeof INNER;
export type PanelView = Exclude<Section, Group> | Exclude<Tab, Parent> | typeof INNER[Parent][number];

export const HERO_ALIAS = {
  'Đạo Ảnh': 'Ngoại hình',
  'Thời trang': 'Ngoại hình',
  'Thú cưỡi': 'Đồng hành',
  'Thư & bạn': 'Hộp thư',
  'Luyện đan': 'Túi đồ',
} as const satisfies Record<string, PanelView>;

export type PanelName = Section | Tab | PanelView | keyof typeof HERO_ALIAS;
export type Route = { section: Section; tab: Tab | Section; view: PanelView };

export const panelTabs = (section: Section): readonly Tab[] =>
  Object.hasOwn(SUBTABS, section) ? SUBTABS[section as Group] : [];
export const innerTabs = (tab: Tab | Section): readonly PanelView[] =>
  Object.hasOwn(INNER, tab) ? INNER[tab as Parent] : [];

export function panelRoute(name: PanelName): Route {
  const target = Object.hasOwn(HERO_ALIAS, name) ? HERO_ALIAS[name as keyof typeof HERO_ALIAS] : name;
  for (const section of HERO) {
    const tabs = panelTabs(section);
    if (section === target && !tabs.length) return { section, tab: section, view: section as PanelView };
    for (const tab of section === target ? tabs.slice(0, 1) : tabs) {
      const inner = innerTabs(tab), view = inner.find(name => name === target);
      if (view || tab === target || section === target) return { section, tab, view: view ?? inner[0] ?? tab as PanelView };
    }
  }
  throw new Error(`Unknown panel: ${name}`);
}
