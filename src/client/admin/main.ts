import './admin.css';
import { icon } from './icons';
import { sections, type AdminApi } from './sections';

type Tab = keyof typeof sections;
const key = 'van-hon-admin-token';
const base = '/api/moderation/admin/';
const entry = document.getElementById('entry')!, workspace = document.getElementById('workspace')!;
const login = document.querySelector<HTMLFormElement>('#login')!, submit = login.querySelector<HTMLButtonElement>('[type=submit]')!;
const password = login.querySelector<HTMLInputElement>('#password')!, reveal = document.getElementById('reveal')!;
const notice = document.getElementById('notice')!, status = document.getElementById('status')!;
const content = document.querySelector<HTMLFieldSetElement>('#content')!;
const nav = document.querySelector('nav')!, refresh = document.querySelector<HTMLButtonElement>('#refresh')!;
let query = new URLSearchParams();
let current: Tab = 'Báo cáo', version = 0;

function showPassword(visible: boolean) {
  password.type = visible ? 'text' : 'password';
  reveal.setAttribute('aria-label', visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
  reveal.replaceChildren(icon(visible ? 'hide' : 'eye'));
}
reveal.onclick = () => showPassword(password.type === 'password');
login.onreset = () => showPassword(false);
showPassword(false);
login.querySelector('#email')!.before(icon('mail'));
password.before(icon('lock'));
submit.append(icon('arrow'));
refresh.prepend(icon('refresh'));
document.getElementById('logout')!.prepend(icon('logout'));

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, token: string, body?: object): Promise<T> {
  const headers = new Headers();
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (body) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, { headers, method: body ? 'POST' : 'GET', body: JSON.stringify(body), cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new ApiError(response.status, data.error);
  return data;
}

const message = (error: unknown) => error instanceof ApiError ? error.message : 'Không thể kết nối với máy chủ. Vui lòng thử lại.';

function clearView() {
  version++;
  query = new URLSearchParams();
  workspace.hidden = true;
  content.replaceChildren();
  status.textContent = '';
  login.reset();
}

// A document restored from history must not reuse a previous admin's records or action handlers.
window.addEventListener('pagehide', clearView);
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});

function logout(reason = '') {
  clearView();
  sessionStorage.removeItem(key);
  entry.hidden = false;
  notice.textContent = reason;
  login.querySelector('input')!.focus();
}

function feedback(text: string, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
  if (error) status.scrollIntoView({ block: 'nearest' });
}

function busy(saving: boolean) {
  content.disabled = saving;
  for (const button of nav.querySelectorAll('button')) button.disabled = saving;
}

async function act(token: string, action: string, body: object) {
  const id = version;
  busy(true);
  feedback('Đang thực hiện…');
  try {
    const result = await request<{ message: string }>(base + action, token, body);
    if (id === version) await load(token, current, result.message);
  } catch (error) {
    if (id !== version) return;
    busy(false);
    if (error instanceof ApiError && error.status === 401) return logout(message(error));
    // A protected target and a revoked admin both return 403. Recheck access via the active list.
    if (error instanceof ApiError && error.status === 403) return load(token, current, message(error), true);
    feedback(message(error), true);
  }
}

async function load(token: string, tab: Tab, result = '', failed = false) {
  const id = ++version;
  if (current !== tab) query = new URLSearchParams();
  current = tab;
  busy(false);
  for (const button of nav.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
    const selected = button.dataset.tab === tab;
    button.setAttribute('aria-pressed', String(selected));
  }
  content.replaceChildren();
  feedback('Đang tải…');
  refresh.disabled = true;
  content.setAttribute('aria-busy', 'true');
  const api: AdminApi = {
    query,
    async navigate(next, focus) {
      if (id !== version || content.disabled) return;
      const restoreFocus = document.activeElement?.matches('select, :focus-visible');
      query = next;
      await load(token, tab);
      if (focus && restoreFocus && version === id + 1 && document.activeElement === document.body) {
        content.querySelector<HTMLElement>(focus)?.focus();
      }
    },
    async get<T>(page: string) {
      try {
        return await request<T>(base + page, token);
      } catch (error) {
        // Details can be fetched after the main section has finished rendering.
        if (id === version && error instanceof ApiError && [401, 403].includes(error.status)) logout(message(error));
        throw error;
      }
    },
    act: (action, body) => { if (id === version && !content.disabled) void act(token, action, body); },
  };
  try {
    const view = await sections[tab](api);
    if (id !== version) return;
    // Only store a login once the server has authorized an admin read.
    sessionStorage.setItem(key, token);
    entry.hidden = true;
    workspace.hidden = false;
    content.append(view);
    feedback(result, failed);
  } catch (error) {
    if (id !== version) return;
    if (workspace.hidden) return logout(message(error));
    feedback([result, message(error)].filter(Boolean).join('. '), true);
  } finally {
    if (id === version) {
      refresh.disabled = false;
      content.setAttribute('aria-busy', 'false');
    }
  }
}

async function enter(saved?: string) {
  const id = version;
  submit.disabled = true;
  notice.textContent = 'Đang kiểm tra quyền quản trị…';
  try {
    const token = saved ?? (await request<{ token: string }>('/api/auth/login', '', Object.fromEntries(new FormData(login)))).token;
    if (id !== version) return;
    login.reset();
    await load(token, 'Báo cáo');
  } catch (error) {
    notice.textContent = message(error);
  } finally {
    submit.disabled = false;
  }
}

login.onsubmit = event => {
  event.preventDefault();
  if (!submit.disabled) void enter();
};
document.getElementById('logout')!.onclick = () => logout();
function openTab(tab: Tab) {
  const token = sessionStorage.getItem(key);
  if (token) void load(token, tab);
  else logout();
}
const tabIcons: Partial<Record<Tab, Parameters<typeof icon>[0]>> = {
  'Tổng quan': 'chart', 'Báo cáo': 'flag', 'Người chơi': 'users', 'Xử phạt': 'shield', 'Thông báo': 'megaphone', 'Ủng hộ': 'heart', 'Nhật ký': 'history',
};
for (const tab of Object.keys(sections) as Tab[]) {
  const button = document.createElement('button');
  button.dataset.tab = tab;
  button.append(icon(tabIcons[tab] ?? 'inbox'), tab);
  button.onclick = () => { if (tab !== current) openTab(tab); };
  nav.insertBefore(button, refresh);
}
refresh.onclick = () => openTab(current);
const saved = sessionStorage.getItem(key);
if (saved) void enter(saved);
