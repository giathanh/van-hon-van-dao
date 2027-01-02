import { confirmAction } from '../confirm-action';
import './announcement.css';
import { ANNOUNCEMENT_KINDS, ANNOUNCEMENT_MAX_LENGTH, type Announcement } from '../../server/moderation-rules';
import { icon } from './icons';
import type { AdminApi } from './sections';
import { at, button, el } from './ui';

const DURATIONS: [number, string][] = [
  [5, '5 phút'], [15, '15 phút'], [30, '30 phút'], [60, '1 giờ'], [180, '3 giờ'], [360, '6 giờ'],
  [720, '12 giờ'], [1440, '1 ngày'], [4320, '3 ngày'], [10080, '7 ngày'],
];
const kindName = (kind: string) => Object.hasOwn(ANNOUNCEMENT_KINDS, kind) ? ANNOUNCEMENT_KINDS[kind] : kind;

function preview(kind: string, text: string) {
  const box = el('div', '', 'announcement-preview ' + (Object.hasOwn(ANNOUNCEMENT_KINDS, kind) ? kind : ''));
  box.append(el('strong', kindName(kind)), el('p', text));
  return box;
}

function choice(caption: string, options: [string, string][], value: string) {
  const label = el('label', caption), select = el('select');
  for (const [key, name] of options) select.add(new Option(name, key));
  select.value = value;
  label.append(select);
  return { label, select };
}

function compose(api: AdminApi, root: HTMLElement, active: Announcement | null) {
  const form = el('form', '', 'announcement-form'), title = el('h2', 'Gửi thông báo mới');
  title.prepend(icon('megaphone'));
  const caption = el('label', 'Nội dung'), words = el('textarea'), count = el('small', '', 'count');
  words.required = true;
  words.maxLength = ANNOUNCEMENT_MAX_LENGTH;
  words.rows = 3;
  words.placeholder = 'Ví dụ: Máy chủ bảo trì lúc 22:00 tối nay, dự kiến 30 phút.';
  count.id = 'announcement-count';
  words.setAttribute('aria-describedby', count.id);
  const tidy = () => words.value.normalize('NFC').replace(/\s+/g, ' ').trim();
  const counted = () => {
    count.textContent = `${words.value.length}/${ANNOUNCEMENT_MAX_LENGTH}`;
    words.setCustomValidity(words.value && !tidy() ? 'Nhập nội dung thông báo' : '');
  };
  words.oninput = counted;
  counted();
  caption.append(words);
  const field = el('div');
  field.append(caption, count);
  const kind = choice('Loại', Object.entries(ANNOUNCEMENT_KINDS), 'general');
  const duration = choice('Thời hạn hiển thị', DURATIONS.map(([m, name]) => [String(m), name]), '60');
  const fields = el('div', '', 'fields');
  fields.append(kind.label, duration.label);
  const submit = el('button', 'Xem lại và gửi', 'primary');
  submit.type = 'submit';
  submit.setAttribute('aria-haspopup', 'dialog');
  submit.prepend(icon('arrow'));
  form.append(title, field, fields, submit);

  form.onsubmit = event => {
    event.preventDefault();
    const body = { text: tidy(), kind: kind.select.value, minutes: Number(duration.select.value) };
    const dialog = el('dialog', '', 'announcement-confirm'), heading = el('h2', 'Gửi thông báo toàn server?');
    heading.id = 'announcement-confirm-title';
    dialog.setAttribute('aria-labelledby', heading.id);
    const until = el('p', `Mọi người chơi sẽ thấy thông báo này đến khoảng ${at(Date.now() + body.minutes * 60_000)}.`, 'hint');
    dialog.append(heading, preview(body.kind, body.text), until);
    if (active && active.expiresAt > Date.now()) dialog.append(el('p', 'Thông báo đang hiển thị sẽ bị thay thế.', 'replace'));
    const actions = el('div', '', 'actions');
    const back = button('Sửa lại', 'prev', () => dialog.close());
    actions.append(back, button('Xác nhận gửi', 'check', () => {
      dialog.close();
      api.act('announcement', body);
    }, 'primary'));
    dialog.append(actions);
    dialog.onclose = () => dialog.remove();
    root.append(dialog);
    dialog.showModal();
    back.focus();
  };
  return form;
}

export async function announcements(api: AdminApi) {
  const { announcement } = await api.get<{ announcement: Announcement | null }>('announcement');
  const root = el('div', '', 'announcements');
  root.append(el('h2', 'Thông báo đang hiển thị'));
  if (announcement) {
    const article = el('article'), actions = el('div', '', 'actions');
    actions.append(el('span', `Hiển thị đến ${at(announcement.expiresAt)}`, 'hint'), button('Gỡ thông báo', 'close', () => {
      void confirmAction('Gỡ thông báo này khỏi màn hình của mọi người chơi?', 'Gỡ thông báo', 'Hủy').then(ok => { if (ok) api.act('announcement/remove', { id: announcement.id }); });
    }, 'danger'));
    article.append(preview(announcement.kind, announcement.text), actions);
    root.append(article);
  } else {
    const empty = el('p', 'Không có thông báo nào đang hiển thị.', 'empty');
    empty.prepend(icon('megaphone'));
    root.append(empty);
  }
  const forms = el('div', '', 'forms');
  forms.append(compose(api, root, announcement));
  root.append(forms);
  return root;
}
