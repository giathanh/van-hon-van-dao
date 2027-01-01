// The auto-farm button of the menu bar (issue #328).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = (path: string) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const bar = () => source('index.html').match(/<nav class="muc"[\s\S]*?<\/nav>/)![0];
const actions = (html: string) => [...html.matchAll(/data-do="(\w+)"/g)].map(m => m[1]);

test('only the bag, the auto-farm toggle and the menu stand on the map', () => {
  const [outside, inside] = bar().split('id="menu"');
  assert.deepEqual(actions(outside), ['bag', 'farm']);
  assert.match(outside, /data-do="farm" aria-pressed="false"/);
  assert.match(outside, /id="menu-nut" type="button" popovertarget="menu"/);
  assert.deepEqual(actions(inside), ['char', 'quest', 'shop', 'guild', 'settings', 'more']);
});

test('the buttons without words keep a name for screen readers, and show it to a mouse and the keyboard', () => {
  const css = source('src/client/hud.css');
  assert.deepEqual([...bar().matchAll(/class="nhan">([^<]+)</g)].map(m => m[1]), ['Túi đồ (B)', 'Treo máy (T)', 'Menu']);
  assert.match(css, /\.muc \.nhan\{[^}]*opacity:0/); // display:none would take the name away as well
  assert.match(css, /\.muc :focus-visible>\.nhan\{opacity:1\}/);
});

test('the button follows the auto-farm strip, which every start and stop goes through', () => {
  assert.match(source('src/client/hud.ts'), /auto\(a\?[^\n]*\{\n\s*\$\('treo-nut'\)\.setAttribute\('aria-pressed', String\(!!a\)\)/);
  // the look of a pressed button is the shared one; hover must not paint over it
  assert.match(source('src/client/hud.css'), /\.muc button\[aria-pressed=false\]:hover\{/);
});

test('the settings show whether the auto-farm runs, and follow the same button', () => {
  const panel = source('src/client/panel.ts');
  assert.match(panel, /const farming = \(\) => document\.getElementById\('treo-nut'\)!\.getAttribute\('aria-pressed'\) === 'true'/);
  assert.match(panel, /label: 'Bật', on: farming\(\)[^\n]*label: 'Tắt', on: !farming\(\)/);
  assert.match(panel, /new MutationObserver\([^\n]*'Treo máy'[^\n]*attributeFilter: \['aria-pressed'\]/);
});

test('a refused start says why on screen, not only in the chat', () => {
  assert.match(source('src/client/main.ts'), /this\.showToast\('Treo máy: ' \+ text\)/);
});

test('full screen sits by the minimap, not in the menu', () => {
  assert.doesNotMatch(bar(), /id="toan"/);
  assert.match(source('index.html'), /<aside class="phai"><button class="toan men" id="toan"/);
});
