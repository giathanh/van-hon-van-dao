import { icon } from './icons';

type Icon = Parameters<typeof icon>[0];
export const actions: Record<string, [string, Icon]> = {
  mute: ['cấm chat', 'mute'], unmute: ['bỏ cấm chat', 'unmute'], ban: ['khóa', 'ban'],
  unban: ['mở khóa', 'unlock'], resolve: ['đóng báo cáo về', 'check'],
  announce: ['gửi thông báo', 'megaphone'], unannounce: ['gỡ thông báo', 'close'],
  donate_on: ['bật', 'check'], donate_off: ['tắt', 'close'],
};
const clock = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
export const at = (value: string | number) => clock.format(new Date(value));

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', css = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (css) node.className = css;
  return node;
}

export function button(label: string, symbol: Icon, run: () => void, css = '') {
  const b = el('button', label, css);
  b.prepend(icon(symbol));
  b.type = 'button';
  b.onclick = run;
  return b;
}

export function initialsAvatar(name: string) {
  const words = name.normalize().trim().split(/\s+/);
  const initials = words.filter((_, i) => i === 0 || i === words.length - 1).map(word => [...word][0]).join('').toUpperCase();
  const avatar = el('span', initials, 'avatar');
  avatar.setAttribute('aria-hidden', 'true');
  return avatar;
}
