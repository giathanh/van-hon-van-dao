import { FARM_PRICES } from './farm-rules.js';
import { DROP_GEAR } from './shop-rules.js';

export const MARKET_CATEGORIES = ['Nguyên liệu', 'Đan dược', 'Trang bị', 'Nông sản', 'Khác'] as const;

export function marketCategory(item: string): typeof MARKET_CATEGORIES[number] {
  if (Object.hasOwn(DROP_GEAR, item)) return 'Trang bị';
  if (Object.hasOwn(FARM_PRICES, item)) return 'Nông sản';
  if (/ (Đan|Hoàn)$/.test(item)) return 'Đan dược';
  if (['Linh Thảo', 'Linh Ngư', 'Thú Cốt'].includes(item) || item.startsWith('Mảnh ')) return 'Nguyên liệu';
  return 'Khác';
}
