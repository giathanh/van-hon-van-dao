// Reloading a playing tab enters again without a tap (issue #327). Runs the login script of index.html against a stub page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const login = scripts.find(s => s.includes('function finishLogin'))!;
const lost = scripts.find(s => s.includes("'cuutieu-lost'"))!;
const HERO = { id: 'c1', name: 'Mộc Phong', gender: 'male', weapon: 'Kiếm' };

class Store {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, String(v)); }
  removeItem(k: string) { this.data.delete(k); }
}
function element() {
  const classes = new Set<string>(), made: Record<string, any> = {};
  const el: any = {
    children: [], style: {}, dataset: {}, value: '', textContent: '', hidden: false,
    classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c), contains: (c: string) => classes.has(c) },
    setAttribute() {}, append() {}, appendChild() {}, addEventListener() {}, focus() {}, click() {},
    querySelector: (q: string) => made[q] ??= element(),
    matches: () => false,
  };
  return el;
}

/** One page load of a tab: the stores outlive it, everything else starts again. */
async function load(local: Store, session: Store, answer: { status?: number; character?: object | null; hang?: boolean; meanwhile?: () => void } = {}, hash = '') {
  const elements = new Map<string, any>(), window = new EventTarget() as any, events: string[] = [];
  const $ = (id: string) => elements.get(id) ?? elements.set(id, element()).get(id);
  window.addEventListener('cuutieu-login', () => events.push('login'));
  const context = vm.createContext({
    window, localStorage: local, sessionStorage: session, Event, URLSearchParams, setTimeout,
    location: { hash, pathname: '/', search: '', reload() {} }, history: { replaceState() {} },
    document: { getElementById: $, createElement: element, querySelectorAll: () => [], addEventListener() {} },
    matchMedia: () => ({ matches: false }), confirm: () => true,
    addEventListener: window.addEventListener.bind(window),
    AbortSignal: { timeout: () => AbortSignal.timeout(1) },
    fetch: async (_url: string, init: { signal?: AbortSignal }) => {
      if (answer.hang) await new Promise((_, fail) => init.signal?.addEventListener('abort', () => fail(new Error('aborted'))));
      answer.meanwhile?.();
      const status = answer.status ?? 200;
      return { ok: status < 400, status, json: async () => status < 400 ? { character: answer.character === undefined ? HERO : answer.character, email: null } : { error: 'Lỗi máy chủ' } };
    },
  });
  vm.runInContext(login, context);
  vm.runInContext(lost, context);
  const hiddenForm = $('login').classList.contains('resuming');
  window.dispatchEvent(new Event('DOMContentLoaded'));
  await new Promise(done => setTimeout(done, 10));
  return { $, window, events, hiddenForm };
}

const playingTab = async () => {
  const local = new Store(), session = new Store();
  local.setItem('cuutieu-token', 't');
  const page = await load(local, session);
  assert.deepEqual(page.events, []); // the token alone does not enter: another tab may be playing
  page.$('resume').onclick();
  await new Promise(done => setTimeout(done, 10));
  assert.deepEqual(page.events, ['login']);
  return { local, session, page };
};

test('reloading a playing tab enters again, every time, without showing the form', async () => {
  const { local, session } = await playingTab();
  for (let i = 0; i < 3; i++) {
    const page = await load(local, session);
    assert.ok(page.hiddenForm);
    assert.deepEqual(page.events, ['login']);
  }
});

test('a new tab waits for a tap', async () => {
  const { local } = await playingTab();
  const page = await load(local, new Store());
  assert.equal(page.hiddenForm, false);
  assert.deepEqual(page.events, []);
  assert.equal(page.$('resume').textContent, 'Tiếp tục: Mộc Phong');
});

test('logging out, being pushed out or an ended token stop the automatic entry', async () => {
  for (const end of ['cuutieu-left', 'cuutieu-kicked']) {
    const { local, session, page } = await playingTab();
    page.window.dispatchEvent(new Event(end));
    if (end === 'cuutieu-kicked') assert.equal(local.getItem('cuutieu-token'), 't');
    assert.deepEqual((await load(local, session)).events, []);
  }
  const { local, session } = await playingTab();
  const page = await load(local, session, { status: 401 });
  assert.deepEqual(page.events, []);
  assert.equal(local.getItem('cuutieu-token'), null);
  assert.equal(session.getItem('cuutieu-resume'), null);
});

test('the reconnect button takes the character back after being pushed out', async () => {
  const { local, session, page } = await playingTab();
  page.window.dispatchEvent(new Event('cuutieu-kicked'));
  page.$('reconnect').onclick();
  assert.deepEqual((await load(local, session)).events, ['login']);
});

test('a temporary server error keeps the session and offers a retry', async () => {
  const { local, session } = await playingTab();
  const page = await load(local, session, { status: 503 });
  assert.deepEqual(page.events, []);
  assert.equal(page.$('login').classList.contains('resuming'), false);
  assert.equal(page.$('resume').hidden, false);
  assert.equal(page.$('resume').textContent, 'Tiếp tục: Mộc Phong');
  assert.equal(page.$('msg').textContent, 'Lỗi máy chủ');
  assert.deepEqual((await load(local, session)).events, ['login']);
});

test('a password reset link or another character under the token is not entered automatically', async () => {
  const { local, session } = await playingTab();
  const reset = await load(local, session, {}, '#reset=abc');
  assert.equal(reset.hiddenForm, false);
  assert.deepEqual(reset.events, []);
  const other = await load(local, session, { character: { ...HERO, id: 'c2' } });
  assert.deepEqual(other.events, []);
  assert.equal(other.$('login').classList.contains('resuming'), false);
});

test('a server that never answers gives the form back with a retry', async () => {
  const { local, session } = await playingTab();
  const page = await load(local, session, { hang: true });
  assert.equal(page.$('login').classList.contains('resuming'), false);
  assert.equal(page.$('resume').hidden, false);
  assert.equal(local.getItem('cuutieu-token'), 't');
});

test('a late rejection of the old token leaves a newer sign-in alone', async () => {
  const { local, session } = await playingTab();
  await load(local, session, { status: 401, meanwhile: () => local.setItem('cuutieu-token', 'newer') });
  assert.equal(local.getItem('cuutieu-token'), 'newer');
});
