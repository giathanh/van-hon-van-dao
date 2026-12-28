import { MUTE_MAX_MINUTES } from '../../server/moderation-rules';
import { icon } from './icons';

export interface AdminApi {
  get<T>(page: string): Promise<T>;
  act(action: string, body: Record<string, unknown>): void;
}

type Report = {
  id: string; target_name: string; reporter_name: string; reason: string; detail: string; created_at: string;
  chat: { channel: string; at: number; text: string }[];
};
type Sanction = { name: string; banned: boolean; muted_until: string | null };
type LogEntry = {
  admin_name: string; action: string; target_name: string; note: string; until_at: string | null; created_at: string;
};
const channels: Record<string, string> = { world: 'Thế giới', guild: 'Bang', friend: 'Riêng', mail: 'Thư' };
type Icon = Parameters<typeof icon>[0];
const actions: Record<string, [string, Icon]> = {
  mute: ['cấm chat', 'mute'], unmute: ['bỏ cấm chat', 'unmute'], ban: ['khóa', 'ban'],
  unban: ['mở khóa', 'unlock'], resolve: ['đóng báo cáo về', 'check'],
};
const clock = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const at = (value: string | number) => clock.format(new Date(value));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', css = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (css) node.className = css;
  return node;
}

function heading(title: string, count: number, limit: number) {
  const h = el('h2', title);
  h.append(el('span', count === limit ? `${count}+` : String(count)));
  return h;
}

function empty(text: string, symbol: Icon) {
  const p = el('p', text, 'empty');
  p.prepend(icon(symbol));
  return p;
}

function timestamp(created: string) {
  const time = el('time', at(created));
  time.dateTime = created;
  time.prepend(icon('clock'));
  return time;
}

function entry(name: string, report?: Report) {
  const article = el('article'), header = el('header');
  const words = name.normalize().trim().split(/\s+/);
  const initials = words.filter((_, i) => i === 0 || i === words.length - 1).map(word => [...word][0]).join('').toUpperCase();
  const avatar = el('span', initials, 'avatar');
  avatar.setAttribute('aria-hidden', 'true');
  header.append(avatar, el('h3', name));
  if (report) header.append(el('span', report.reason, 'reason'), timestamp(report.created_at));
  article.append(header);
  return article;
}

function button(label: string, symbol: Icon, run: () => void, css = '') {
  const b = el('button', label, css);
  b.prepend(icon(symbol));
  b.type = 'button';
  b.onclick = run;
  return b;
}

function ban(api: AdminApi, name: string, note = '') {
  if (window.confirm(`Khóa tài khoản của ${name}? Người chơi sẽ bị đăng xuất ngay.`)) api.act('ban', { name, note });
}

function transcript(lines: Report['chat']) {
  const chat = el('blockquote'), messages = el('div', '', 'messages');
  messages.tabIndex = 0;
  messages.setAttribute('role', 'region');
  messages.setAttribute('aria-label', 'Tin nhắn kèm báo cáo');
  const preview = 3;
  const toggle = el('button');
  toggle.type = 'button';
  function draw(expanded: boolean) {
    toggle.textContent = expanded ? 'Thu gọn' : `Xem tất cả ${lines.length} tin nhắn`;
    toggle.setAttribute('aria-expanded', String(expanded));
    messages.replaceChildren();
    for (const line of expanded ? lines : lines.slice(-preview)) {
      const p = el('p', line.text);
      p.prepend(el('small', `${channels[line.channel] ?? line.channel} · ${at(line.at)}`));
      messages.append(p);
    }
    messages.scrollTop = 0;
  }
  if (lines.length > preview) {
    toggle.onclick = () => draw(toggle.getAttribute('aria-expanded') !== 'true');
    chat.append(toggle);
  }
  draw(false);
  chat.append(messages);
  return chat;
}

function sanctionForm(api: AdminApi, action: 'mute' | 'ban') {
  const form = el('form', '', action), mute = action === 'mute', title = mute ? 'Cấm chat' : 'Khóa tài khoản';
  const h = el('h2', title), fields = el('div', '', 'fields');
  h.prepend(icon(action));
  form.append(h, fields);
  function field(key: string, caption: string, placeholder: string) {
    const label = el('label', caption), input = el('input');
    input.name = key;
    input.required = key !== 'note';
    input.placeholder = placeholder;
    label.append(input);
    (key === 'note' ? form : fields).append(label);
    return input;
  }
  const target = field('name', 'Tên nhân vật', 'Tên nhân vật');
  target.maxLength = 24;
  target.pattern = '.*\\S.*';
  const minutes = mute ? field('minutes', 'Số phút', '60') : null;
  if (minutes) {
    minutes.type = 'number';
    minutes.min = '1';
    minutes.max = String(MUTE_MAX_MINUTES);
  }
  const note = field('note', 'Ghi chú (không bắt buộc)', 'Lý do xử phạt');
  note.maxLength = 200;
  const submit = el('button', title, mute ? 'primary' : 'danger');
  submit.prepend(icon(action));
  submit.type = 'submit';
  form.append(submit);
  form.onsubmit = event => {
    event.preventDefault();
    const name = target.value.trim();
    if (minutes) api.act('mute', { name, minutes: minutes.valueAsNumber, note: note.value });
    else ban(api, name, note.value);
  };
  return form;
}

export const sections = {
  'Báo cáo': async (api: AdminApi): Promise<HTMLElement> => {
    const { reports } = await api.get<{ reports: Report[] }>('reports');
    const root = el('div', '', 'reports');
    root.append(heading('Báo cáo đang chờ', reports.length, 50));
    if (!reports.length) root.append(empty('Không có báo cáo nào đang chờ xử lý.', 'inbox'));
    for (const report of reports) {
      const name = report.target_name;
      const article = entry(name, report), reporter = el('p', '', 'reporter');
      reporter.append(icon('user'), 'Người báo cáo: ', el('strong', report.reporter_name));
      article.append(reporter);
      if (report.detail) article.append(el('p', report.detail, 'detail'));
      if (report.chat.length) article.append(transcript(report.chat));
      const group = el('div', '', 'actions');
      group.append(
        button('Cấm chat 1 giờ', 'mute', () => api.act('mute', { name, minutes: 60 })),
        button('Cấm chat 1 ngày', 'mute', () => api.act('mute', { name, minutes: 1440 })),
        button('Khóa tài khoản', 'ban', () => ban(api, name), 'danger'),
        button('Đã xử lý', 'check', () => api.act('resolve', { id: report.id }), 'primary'),
      );
      article.append(group);
      root.append(article);
    }
    return root;
  },
  'Xử phạt': async (api: AdminApi): Promise<HTMLElement> => {
    const { sanctions } = await api.get<{ sanctions: Sanction[] }>('sanctions');
    const root = el('div', '', 'sanctions'), forms = el('div', '', 'forms');
    forms.append(sanctionForm(api, 'mute'), sanctionForm(api, 'ban'));
    root.append(forms, heading('Đang bị phạt', sanctions.length, 100));
    if (!sanctions.length) root.append(empty('Không có người chơi nào đang bị phạt.', 'shield'));
    for (const { name, banned, muted_until } of sanctions) {
      const article = entry(name), group = el('div', '', 'actions');
      if (banned) {
        article.append(el('p', 'Đã khóa tài khoản'));
        group.append(button('Mở khóa', 'unlock', () => api.act('unban', { name })));
      }
      if (muted_until) {
        article.append(el('p', `Cấm chat đến ${at(muted_until)}`));
        group.append(button('Bỏ cấm chat', 'unmute', () => api.act('unmute', { name })));
      }
      article.append(group);
      root.append(article);
    }
    return root;
  },
  'Nhật ký': async (api: AdminApi): Promise<HTMLElement> => {
    const { log } = await api.get<{ log: LogEntry[] }>('log');
    const root = el('div', '', 'log'), history = el('div', '', 'history');
    root.append(el('h2', 'Nhật ký quản trị'));
    root.append(log.length ? history : empty('Chưa có thao tác quản trị nào.', 'history'));
    for (const item of log) {
      const [verb, symbol] = Object.hasOwn(actions, item.action) ? actions[item.action] : [item.action, 'history'] as const;
      const article = el('article'), body = el('div'), header = el('header'), title = el('h3');
      title.append(el('strong', item.admin_name), ` ${verb} `, el('strong', item.target_name));
      header.append(title, timestamp(item.created_at));
      body.append(header);
      if (item.until_at) body.append(el('p', `Đến ${at(item.until_at)}`));
      if (item.note) body.append(el('p', item.note));
      article.append(icon(symbol), body);
      history.append(article);
    }
    return root;
  },
};
