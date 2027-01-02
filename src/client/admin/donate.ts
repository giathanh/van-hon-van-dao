import { confirmAction } from '../confirm-action';
import './donate.css';
import type { AdminApi } from './sections';
import { button, el } from './ui';

export async function donate(api: AdminApi) {
  const { enabled } = await api.get<{ enabled: boolean }>('donate');
  const root = el('div', '', 'donate'), article = el('article');
  article.append(
    el('p', enabled ? 'Trang Ủng hộ đang bật.' : 'Trang Ủng hộ đang tắt.', 'state'),
    el('p', enabled
      ? 'Người chơi thấy liên kết Ủng hộ và mở được trang /donate.'
      : 'Liên kết Ủng hộ đang ẩn, trang /donate chỉ báo tạm đóng.', 'hint'),
    enabled
      ? button('Tắt trang Ủng hộ', 'close', () => {
        void confirmAction('Tắt trang Ủng hộ? Người chơi sẽ không thấy thông tin nhận tiền nữa.', 'Tắt trang Ủng hộ', 'Hủy').then(ok => { if (ok) api.act('donate', { enabled: false }); });
      }, 'danger')
      : button('Bật trang Ủng hộ', 'check', () => api.act('donate', { enabled: true }), 'primary'),
  );
  root.append(el('h2', 'Trang Ủng hộ'), article);
  return root;
}
