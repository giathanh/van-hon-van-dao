import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import type { V4Preview } from '../src/client/v4-preview.ts';

const hook = registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.includes('/src/client/') && specifier.startsWith('.') && !specifier.endsWith('.ts')) specifier += '.ts';
  return next(specifier, context);
} });
const { mountHeroPreview } = await import('../src/client/hero-preview.ts');
hook.deregister();

test('only the latest hero selection may paint or report a decode failure', async t => {
  const images: Picture[] = [];
  class Picture {
    src = '';
    width = 940; height = 590;
    result = Promise.withResolvers<void>();
    decode() { images.push(this); return this.result.promise; }
  }
  let painted = '';
  const ctx = {
    clearRect() { painted = ''; }, drawImage(pic: Picture) { painted = pic.src; },
    fillText() {}, save() {}, restore() {}, translate() {}, scale() {},
  };
  const gender = Object.assign(new EventTarget(), { value: 'male' });
  const note = { textContent: '', hidden: true };
  const nodes: Record<string, unknown> = {
    preview: { getContext: () => ctx, setAttribute() {} }, gender,
    appearance: Object.assign(new EventTarget(), { append() {} }), 'appearance-note': note,
    weapons: Object.assign(new EventTarget(), { querySelector: () => null }),
  };
  class Select {
    value = '';
    add(option: { value: string }) { this.value ||= option.value; }
    append() {}
  }
  const document = { getElementById: (id: string) => nodes[id], querySelector: () => null, createElement: () => new Select() };
  class Option { value: string; constructor(_name: string, value: string) { this.value = value; } }
  const mocks = { document, Option, window: new EventTarget(), Image: Picture, devicePixelRatio: 1 };
  Object.assign(globalThis, mocks);
  t.after(() => { for (const key of Object.keys(mocks)) Reflect.deleteProperty(globalThis, key); });

  const preview = mountHeroPreview({ whenListed: () => Promise.resolve(), offers: () => true } as unknown as V4Preview)!;
  await setImmediate();
  images[0].result.resolve();
  await setImmediate();
  assert.equal(painted, 'assets/v4/char/idle-0.webp');

  function choose(value: string) {
    gender.value = value;
    gender.dispatchEvent(new Event('change'));
    return images.at(-1)!;
  }
  const slow = choose('female');
  assert.equal(painted, '');
  assert.equal(note.hidden, false);
  const obsolete = choose('male');
  const latest = choose('female');
  preview.refresh();
  assert.equal(images.length, 4);
  slow.result.resolve();
  await setImmediate();
  assert.equal(painted, '');
  latest.result.resolve();
  await setImmediate();
  obsolete.result.reject(new Error('stale decode'));
  await setImmediate();
  assert.equal(painted, 'assets/v4/charf/idle-0.webp');
  assert.equal(note.hidden, true);

  choose('male').result.reject(new Error('decode'));
  await setImmediate();
  assert.equal(painted, '');
  assert.equal(note.hidden, false);
  assert.match(note.textContent, /Không tải được/);
  preview.refresh();
  assert.equal(images.length, 6);
  images[5].result.resolve();
  await setImmediate();
  assert.equal(painted, 'assets/v4/char/idle-0.webp');
  assert.equal(note.hidden, true);
});
