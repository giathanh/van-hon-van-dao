// Keys, what they do and how the interface talks about them. No Phaser or DOM at load time: test/keys.test.ts loads this file directly.

/** Phaser key name -> action. */
export const KEY_ACTIONS: Record<string, string> = { SPACE: 'normal', ONE: 'q', TWO: 'w', THREE: 'e', FOUR: 'r', FIVE: 'domain', SIX: 'soul1', SEVEN: 'soul2', G: 'artifact', H: 'pill', F: 'interact', V: 'outfit', X: 'meditate',
  T: 'farm', C: 'char', J: 'keys', B: 'bag', I: 'bag', E: 'bag', K: 'cultivate', L: 'quest', M: 'music', N: 'effects', Z: 'map', Y: 'market', U: 'mail', O: 'guild', Q: 'forms', ESC: 'escape' };

/** One line of the key list. Lines with `touch` also make up the guide on touch screens, under that name and without the key. */
export type KeyRow = { key: string; action?: string; text: string; touch?: string };
export const KEYS: KeyRow[] = [
  { key: 'W A S D', text: 'Di chuyển' }, { key: '↑ ← ↓ →', text: 'Di chuyển bằng phím mũi tên' },
  { key: 'Chuột trái', text: 'Đi tới chỗ bấm trên bản đồ, bấm vào người chơi khác để mở menu' },
  { key: 'Space', action: 'normal', text: 'Đánh thường (tới gần quái thì tự đánh)' },
  { key: '1', action: 'q', text: 'Chiêu 1' }, { key: '2', action: 'w', text: 'Chiêu 2' }, { key: '3', action: 'e', text: 'Chiêu 3, hồi khí huyết' }, { key: '4', action: 'r', text: 'Tuyệt kỹ' },
  { key: '5', action: 'domain', text: 'Mở Lĩnh Vực từ Thiên Tượng Cảnh', touch: 'Mở Lĩnh Vực' },
  { key: '6', action: 'soul1', text: 'Hồn kỹ thứ nhất', touch: 'Hồn kỹ thứ nhất' },
  { key: '7', action: 'soul2', text: 'Hồn kỹ thứ hai', touch: 'Hồn kỹ thứ hai' },
  { key: 'G', action: 'artifact', text: 'Dùng pháp bảo' }, { key: 'H', action: 'pill', text: 'Dùng đan dược (Hồi Xuân Đan)' },
  { key: 'F', action: 'interact', text: 'Nói chuyện, sang bản đồ khác', touch: 'Nói chuyện, sang bản đồ khác' },
  { key: 'V', action: 'outfit', text: 'Đổi tạo hình', touch: 'Đổi tạo hình' },
  { key: 'X', action: 'meditate', text: 'Thiền định: hồi khí huyết, linh lực, thêm ít tu vi', touch: 'Thiền định' },
  { key: 'T', action: 'farm', text: 'Bật hoặc tắt treo máy đánh quái', touch: 'Treo máy đánh quái' },
  { key: 'C', action: 'char', text: 'Nhân vật', touch: 'Nhân vật' },
  { key: 'B', action: 'bag', text: 'Túi đồ', touch: 'Túi đồ' },
  { key: 'I', action: 'bag', text: 'Túi đồ' }, { key: 'E', action: 'bag', text: 'Túi đồ' },
  { key: 'K', action: 'cultivate', text: 'Nhân vật > Tu luyện', touch: 'Tu luyện' },
  { key: 'L', action: 'quest', text: 'Nhiệm vụ', touch: 'Nhiệm vụ' },
  { key: 'Z', action: 'map', text: 'Bản đồ lớn', touch: 'Bản đồ lớn' },
  { key: 'Y', action: 'market', text: 'Khác > Chợ' }, { key: 'U', action: 'mail', text: 'Khác > Hộp thư' }, { key: 'O', action: 'guild', text: 'Tông bang' }, { key: 'Q', action: 'forms', text: 'Đạo Ảnh' },
  { key: 'M', action: 'music', text: 'Bật hoặc tắt nhạc', touch: 'Nhạc' },
  { key: 'N', action: 'effects', text: 'Đổi mức hiệu ứng: tự động, đầy đủ, gọn', touch: 'Mức hiệu ứng' },
  { key: 'J', action: 'keys', text: 'Cài đặt > Phím tắt' },
  { key: 'Esc', action: 'escape', text: 'Đóng bảng và hội thoại' },
];

/** The skill bar and its descriptions use the same labels as the shortcut guide. */
export const skillKey = (slot: string) => KEYS.find(row => row.action === slot)!.key;
export const skillTitle = (slot: string, name: string) => byDevice(`${skillKey(slot)} · ${name}`, name);

export const weaponDescription = (role: string, names: Record<string, string>, touch = isTouch()) =>
  role.replace(/\{([qwer])\}/g, (_, slot: string) => touch ? names[slot] : 'Chiêu ' + skillKey(slot));

const coarse = globalThis.matchMedia?.('(pointer:coarse)'); // the same query hud.css uses
export const isTouch = () => !!coarse?.matches;
/** Picks the wording for the device in hand. */
export const byDevice = (keyboard: string, touch: string) => (isTouch() ? touch : keyboard);
/** Runs now and again whenever the main pointer changes, as when a tablet gets a mouse. */
export function onDevice(draw: () => void) { draw(); coarse?.addEventListener('change', draw); }
