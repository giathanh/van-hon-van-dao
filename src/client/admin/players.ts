import { confirmAction } from '../confirm-action';
import './players.css';
import { MUTE_MAX_MINUTES } from '../../server/moderation-rules';
import { icon } from './icons';
import type { AdminApi } from './sections';
import { actions, at, button, el, initialsAvatar } from './ui';

type User = {
  id: string; name: string | null; realm: string | null; layer: number | null; stones: string | null;
  createdAt: string; online: boolean; guest: boolean; admin: boolean; banned: boolean;
  mutedUntil: string | null; deleteAt: string | null;
};
type Page = { users: User[]; total: number; page: number; pageSize: number };
type Detail = {
  user: User; email: string | null; emailVerified: boolean; map: string | null; guild: string | null;
  reportCount: number; history: { action: string; createdAt: string; until: string | null; note: string }[];
};
const date = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
const filters = { all: 'Tất cả tài khoản', online: 'Trực tuyến', guest: 'Khách', sanctioned: 'Đang bị phạt', deleting: 'Chờ xóa' };

function badges(user: User) {
  const labels = el('div', '', 'badges');
  if (user.admin) labels.append(el('span', 'Quản trị', 'admin'));
  if (user.guest) labels.append(el('span', 'Khách', 'guest'));
  if (user.banned) labels.append(el('span', 'Đã khóa', 'banned'));
  if (user.mutedUntil) labels.append(el('span', 'Cấm chat', 'muted'));
  if (user.deleteAt) labels.append(el('span', 'Chờ xóa', 'deleting'));
  if (!labels.childElementCount) labels.append(el('span', 'Thường'));
  return labels;
}

function identity(user: User) {
  const label = el('span', '', 'identity');
  if (user.name) label.append(initialsAvatar(user.name), user.name);
  else {
    const avatar = el('span', '', 'avatar');
    avatar.append(icon('user'));
    const name = el('span', 'Chưa có nhân vật');
    name.append(el('small', '#' + user.id.slice(0, 8)));
    label.append(avatar, name);
  }
  return label;
}

function controls(api: AdminApi) {
  const form = el('form', '', 'directory-tools'), search = el('input'), select = el('select');
  search.type = 'search';
  search.maxLength = 254;
  search.placeholder = 'Tên nhân vật hoặc email';
  search.setAttribute('aria-label', search.placeholder);
  search.autocomplete = 'off';
  search.value = api.query.get('q') ?? '';
  select.setAttribute('aria-label', 'Lọc tài khoản');
  for (const [key, label] of Object.entries(filters)) select.add(new Option(label, key));
  select.value = api.query.get('filter') ?? 'all';
  const apply = (focus: string) => api.navigate(new URLSearchParams({ q: search.value.trim(), filter: select.value }), focus);
  form.onsubmit = event => { event.preventDefault(); apply('[type=search]'); };
  select.onchange = () => apply('select');
  const submit = el('button', 'Tìm', 'primary');
  submit.prepend(icon('search'));
  form.append(search, submit, select);
  return form;
}

function pager(api: AdminApi, { page, pageSize, total }: Page) {
  const start = (page - 1) * pageSize, pages = Math.max(1, Math.ceil(total / pageSize));
  const footer = el('footer');
  function go(next: number) {
    const query = new URLSearchParams(api.query);
    query.set('page', String(next));
    api.navigate(query, 'tbody button');
  }
  const prev = button('', 'prev', () => go(page - 1)), next = button('', 'next', () => go(page + 1));
  prev.setAttribute('aria-label', 'Trang trước');
  next.setAttribute('aria-label', 'Trang sau');
  prev.disabled = page <= 1;
  next.disabled = page >= pages;
  footer.append(el('span', `${start + 1}–${Math.min(start + pageSize, total)} / ${total} tài khoản`),
    prev, el('strong', `Trang ${page} / ${pages}`), next);
  return footer;
}

function penalties(api: AdminApi, user: User, dialog: HTMLDialogElement) {
  const group = el('div', '', 'actions');
  function act(action: string, body = {}) {
    dialog.close();
    api.act(action, { name: user.name, userId: user.id, ...body });
  }
  if (user.mutedUntil) group.append(button('Bỏ cấm chat', 'unmute', () => act('unmute')));
  else if (!user.admin) {
    const form = el('form'), minutes = el('input');
    minutes.type = 'number';
    minutes.required = true;
    minutes.min = '1';
    minutes.max = String(MUTE_MAX_MINUTES);
    minutes.value = '60';
    const label = el('label', 'Số phút');
    label.append(minutes);
    const mute = el('button', 'Cấm chat');
    mute.prepend(icon('mute'));
    form.append(label, mute);
    form.onsubmit = e => { e.preventDefault(); act('mute', { minutes: minutes.valueAsNumber }); };
    group.append(form);
  }
  if (user.banned) group.append(button('Mở khóa', 'unlock', () => act('unban')));
  else if (!user.admin) group.append(button('Khóa tài khoản', 'ban', () => {
    void confirmAction(`Khóa tài khoản của ${user.name}? Người chơi sẽ bị đăng xuất ngay.`, 'Khóa tài khoản', 'Hủy').then(ok => { if (ok) act('ban'); });
  }, 'danger'));
  return group;
}

async function showDetail(api: AdminApi, root: HTMLElement, id: string) {
  const dialog = el('dialog', '', 'player-detail'), title = el('header'), body = el('div', '', 'player-body');
  const close = button('', 'close', () => dialog.close());
  close.setAttribute('aria-label', 'Đóng');
  title.append(el('h2', 'Chi tiết người chơi'), close);
  body.setAttribute('role', 'status');
  body.textContent = 'Đang tải…';
  dialog.setAttribute('aria-label', 'Chi tiết người chơi');
  dialog.append(title, body);
  dialog.onclose = () => dialog.remove();
  root.append(dialog);
  dialog.showModal();
  try {
    const detail = await api.get<Detail>('users/' + encodeURIComponent(id));
    if (!dialog.open || !dialog.isConnected) return;
    const { user, email, emailVerified, map, guild, reportCount, history } = detail;
    const meta = el('dl');
    const add = (key: string, value: string) => meta.append(el('dt', key), el('dd', value));
    add('Email', email ? `${email} · ${emailVerified ? 'Đã xác nhận' : 'Chưa xác nhận'}` : 'Chưa gắn email');
    add('Ngày tạo', at(user.createdAt));
    add('Bản đồ', map ?? '—');
    add('Bang hội', guild ?? '—');
    add('Báo cáo đã nhận', String(reportCount));
    if (user.mutedUntil) add('Cấm chat đến', at(user.mutedUntil));
    if (user.deleteAt) add('Dự kiến xóa', at(user.deleteAt));
    body.replaceChildren(identity(user), badges(user), meta);
    if (user.name && (!user.admin || user.mutedUntil || user.banned)) body.append(penalties(api, user, dialog));
    body.append(el('h3', 'Lịch sử xử phạt'));
    if (!history.length) body.append(el('p', 'Chưa có lần xử phạt nào.'));
    for (const item of history) {
      const verb = Object.hasOwn(actions, item.action) ? actions[item.action][0] : item.action;
      const line = el('p', '', 'penalty');
      line.append(el('strong', verb.charAt(0).toUpperCase() + verb.slice(1)), el('time', at(item.createdAt)));
      if (item.until) line.append(el('span', 'Đến ' + at(item.until)));
      if (item.note) line.append(el('span', item.note));
      body.append(line);
    }
  } catch {
    body.textContent = 'Không thể tải thông tin người chơi. Đóng và tải lại danh sách để thử lại.';
  }
}

export async function players(api: AdminApi) {
  const result = await api.get<Page>('users?' + api.query);
  const { users, total, page, pageSize } = result;
  if (page > 1 && !users.length) {
    // A sanction can remove the last result from a filtered page.
    const query = new URLSearchParams(api.query);
    query.set('page', String(Math.max(1, Math.ceil(total / pageSize))));
    api.navigate(query);
    return el('div');
  }
  const root = el('div', '', 'directory'), heading = el('div', '', 'directory-heading'), title = el('h2', 'Người chơi');
  title.append(el('span', String(total)));
  heading.append(title, controls(api));
  root.append(heading);
  if (!users.length) {
    const empty = el('div', '', 'empty');
    empty.append(icon('users'), el('p', 'Không tìm thấy tài khoản phù hợp.'),
      button('Xóa bộ lọc', 'refresh', () => api.navigate(new URLSearchParams(), '[type=search]')));
    root.append(empty);
    return root;
  }
  const list = el('div', '', 'player-list'), scroll = el('div', '', 'table-scroll'), table = el('table');
  table.setAttribute('aria-label', 'Danh sách người chơi');
  const header = table.createTHead().insertRow();
  for (const caption of ['Nhân vật', 'Cảnh giới', 'Linh Thạch', 'Ngày tạo', 'Kết nối', 'Trạng thái']) {
    const th = el('th', caption);
    th.scope = 'col';
    header.append(th);
  }
  const tbody = table.createTBody();
  for (const user of users) {
    const row = tbody.insertRow(), open = el('button');
    open.setAttribute('aria-haspopup', 'dialog');
    open.append(identity(user));
    row.insertCell().append(open);
    const realm = row.insertCell();
    realm.textContent = user.realm ?? '—';
    if (user.layer !== null) realm.append(el('small', 'Tầng ' + user.layer));
    row.insertCell().textContent = user.stones === null ? '—' : BigInt(user.stones).toLocaleString('vi-VN');
    row.insertCell().textContent = date.format(new Date(user.createdAt));
    row.insertCell().append(el('span', user.online ? 'Trực tuyến' : 'Ngoại tuyến', user.online ? 'online' : 'offline'));
    row.insertCell().append(badges(user), icon('next'));
    row.onclick = () => {
      if (open.matches(':disabled') || root.querySelector('dialog[open]')) return;
      open.focus({ preventScroll: true });
      void showDetail(api, root, user.id);
    };
  }
  scroll.append(table);
  list.append(scroll, pager(api, result));
  root.append(list);
  return root;
}
