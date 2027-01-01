export const HERO = ['Nhân vật', 'Túi đồ', 'Tu luyện', 'Nhiệm vụ', 'Nông trại', 'Cửa hàng', 'Chợ', 'Cộng đồng', 'Cài đặt'] as const;
type Section = typeof HERO[number];

const SUBTABS = {
  'Nhân vật': ['Tổng quan', 'Trang bị', 'Kỹ năng', 'Hồn hoàn', 'Ngoại hình', 'Đồng hành'],
  'Nhiệm vụ': ['Nhiệm vụ', 'Hoạt động'],
  'Nông trại': ['Nông trại', 'Động phủ'],
  'Chợ': ['Sạp hàng', 'Đấu giá', 'Giao dịch', 'Nông sản'],
  'Cộng đồng': ['Hộp thư', 'Bạn bè', 'Tông & bang', 'Xếp hạng'],
  'Cài đặt': ['Treo máy', 'Âm thanh', 'Phím tắt', 'Tài khoản'],
} as const;
type Group = keyof typeof SUBTABS;
export type PanelView = Exclude<Section, Group> | typeof SUBTABS[Group][number];

export const HERO_ALIAS = {
  'Đạo Ảnh': 'Ngoại hình',
  'Thời trang': 'Ngoại hình',
  'Thú cưỡi': 'Đồng hành',
  'Hằng ngày': 'Hoạt động',
  'Thư & bạn': 'Hộp thư',
} as const satisfies Record<string, PanelView>;

export type PanelName = Section | PanelView | keyof typeof HERO_ALIAS;

export const panelTabs = (section: Section): readonly PanelView[] =>
  Object.hasOwn(SUBTABS, section) ? SUBTABS[section as Group] : [];

export function panelRoute(name: PanelName): { section: Section; view: PanelView } {
  const target = Object.hasOwn(HERO_ALIAS, name) ? HERO_ALIAS[name as keyof typeof HERO_ALIAS] : name;
  for (const section of HERO) {
    const tabs = panelTabs(section);
    if (section === target) return { section, view: tabs[0] ?? section as PanelView };
    const view = tabs.find(tab => tab === target);
    if (view) return { section, view };
  }
  throw new Error(`Unknown panel: ${name}`);
}
