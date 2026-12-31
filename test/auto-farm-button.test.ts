// The auto-farm button of the menu bar (issue #328).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = (path: string) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the menu bar has an auto-farm toggle right after Nhiệm vụ', () => {
  const bar = source('index.html').match(/<nav class="muc men"[\s\S]*?<\/nav>/)![0];
  assert.deepEqual([...bar.matchAll(/data-do="(\w+)"/g)].map(m => m[1]), ['char', 'bag', 'quest', 'farm']);
  assert.match(bar, /data-do="farm" aria-pressed="false"/);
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

test('on a phone the menu folds behind a tab on its left, and full screen sits by the minimap', () => {
  const html = source('index.html'), css = source('src/client/hud.css');
  assert.doesNotMatch(html.match(/<nav class="muc men"[\s\S]*?<\/nav>/)![0], /id="toan"/);
  assert.match(html, /<aside class="phai"><button class="toan men" id="toan"/);
  assert.match(css, /\.muc\.gon>:not\(\.thu\)\{display:none\}/);
});

test('a phone held sideways fits the four buttons on one row', () => {
  assert.match(source('src/client/hud.css'), /\.muc\{left:auto;right:8px;bottom:8px;display:grid;grid-template-columns:repeat\(4,34px\)/);
});
