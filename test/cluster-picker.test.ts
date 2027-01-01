import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';

test('the picker only links ready peers, drops stale links on failure and retries', async t => {
  const origin = 'https://one.test';
  const rows = ['full', 'online', 'maintenance', 'unknown', 'full'].map((status, i) => ({
    status, id: 's' + (i + 1), origin: i ? 'https://peer' + i + '.test' : origin,
  }));
  const summary = { textContent: '' };
  const picker = { hidden: true, open: false, querySelector: () => summary,
    setAttribute(key: string) { if (key === 'open') this.open = true; } };
  class Link {
    href?: string;
    rel?: string;
    attrs = new Map<string, string>();
    setAttribute(key: string, value: string) { this.attrs.set(key, value); }
  }
  const links = { children: [] as Link[], textContent: '',
    replaceChildren(...children: Link[]) { this.children = children; } };
  const elements: Record<string, unknown> = { clusters: picker, 'cluster-links': links, login: { style: {} } };
  const document = Object.assign(new EventTarget(), {
    querySelector: () => ({ content: 's1' }), getElementById: (id: string) => elements[id], createElement: () => new Link(),
  });
  const window = new EventTarget();
  Object.assign(globalThis, { document, window, location: { origin, search: '?secret', hash: '#secret' } });
  t.after(() => { for (const key of ['document', 'window', 'location']) Reflect.deleteProperty(globalThis, key); });
  t.mock.timers.enable({ apis: ['setInterval'] });
  let offline = false;
  const load = t.mock.method(globalThis, 'fetch', async () => {
    if (offline) throw new Error('offline');
    return Response.json(rows);
  });
  const { mountClusterPicker } = await import('../src/client/cluster-picker.ts');
  mountClusterPicker();
  await setImmediate();
  const [url, options] = load.mock.calls[0].arguments;
  assert.equal(url, '/api/cluster/list');
  assert.equal(options?.credentials, 'omit');
  assert.equal(options?.redirect, 'error');
  assert.equal(picker.hidden, false);
  assert.equal(picker.open, true);
  assert.match(summary.textContent, /S1 · Đã đầy/);
  assert.equal(links.children[0].attrs.get('aria-current'), 'page');
  assert.deepEqual(links.children.filter(a => a.href).map(a => [a.href, a.rel]), [['https://peer1.test/', 'noreferrer noopener']]);
  for (const a of links.children.slice(2)) assert.equal(a.attrs.get('aria-disabled'), 'true');
  offline = true;
  window.dispatchEvent(new Event('cuutieu-join-error'));
  await setImmediate();
  assert.match(links.textContent, /Đang thử lại/);
  offline = false;
  rows[0].status = 'online';
  t.mock.timers.tick(15_000);
  await setImmediate();
  assert.match(summary.textContent, /S1 · Sẵn sàng/);
});
