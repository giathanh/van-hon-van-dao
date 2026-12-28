// The menu popup (issue #277): every tab in one window, old shortcuts, and the items that left the old panels.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = (name: string) => fs.readFileSync(new URL(`../src/client/${name}`, import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the menu bar keeps Nhân vật, Túi đồ and Nhiệm vụ, and every tab lives in the popup', () => {
  const bar = html.match(/<nav class="muc men"[\s\S]*?<\/nav>/)![0];
  assert.match(bar, /data-do="char"/);
  assert.match(bar, /data-do="bag"/);
  assert.match(bar, /data-do="quest"/);
  assert.doesNotMatch(bar, /data-do="cultivate"/);
  assert.doesNotMatch(bar, /id="sysopen"/);
  assert.doesNotMatch(html, /id="more"/);
  assert.match(html, /id="hoso-the"/);
  const panel = source('panel.ts');
  const tabs = panel.match(/const HERO = \[([^\]]+)\]/)![1];
  for (const name of ['Nhân vật', 'Túi đồ', 'Nhiệm vụ', 'Tu luyện', 'Ngoại hình', 'Đồng hành', 'Hằng ngày', 'Động phủ', 'Nông trại', 'Cửa hàng', 'Chợ', 'Thư & bạn', 'Tông & bang', 'Xếp hạng', 'Treo máy', 'Phím tắt', 'Tài khoản'])
    assert.match(tabs, new RegExp(`'${name}'`));
});

test('character shortcuts open the matching tab of the popup', () => {
  const main = source('main.ts'), panel = source('panel.ts');
  assert.match(main, /case 'char': this\.panel\.toggle\('Nhân vật'\)/);
  assert.match(main, /case 'bag': this\.panel\.toggle\('Túi đồ'\)/);
  assert.match(main, /case 'quest': this\.panel\.toggle\('Nhiệm vụ'\)/);
  assert.match(main, /case 'cultivate': this\.panel\.toggle\('Tu luyện'\)/);
  assert.match(main, /case 'forms': this\.panel\.toggle\('Đạo Ảnh'\)/);
  assert.match(panel, /'Đạo Ảnh': 'Ngoại hình'/);
  for (const tab of ['Nhân vật', 'Túi đồ', 'Nhiệm vụ', 'Tu luyện', 'Ngoại hình', 'Đồng hành'])
    assert.ok(panel.includes(`'${tab}': async`) || panel.includes(`'${tab}': async (`), tab);
});

test('titles, beasts, looks and mounts left the old panels', () => {
  const panel = source('panel.ts');
  const daily = panel.slice(panel.indexOf("'Hằng ngày': async"), panel.indexOf("'Tu luyện': async"));
  const cave = panel.slice(panel.indexOf("'Động phủ': async"), panel.indexOf("'Nông trại': async"));
  assert.doesNotMatch(daily, /achievements/);
  assert.doesNotMatch(cave, /\/life\/beasts/);
  assert.match(panel, /\/extras\/equipment\/enhance/);
  assert.match(panel, /\/life\/alchemy\/craft/);
  assert.match(panel, /\/progression\/tribulation/);
  assert.match(panel, /\/progression\/daoanh\/activate/);
  assert.match(panel, /renderWardrobe/);
  assert.match(panel, /\/life\/beasts\/feed/);
});

test('the menu popup sits in the middle and phones swipe the tabs in one row', () => {
  const css = source('hud.css');
  assert.match(css, /#system\.hoso\{[^}]*left:50%;top:50%/);
  const phone = css.slice(css.lastIndexOf('@media(pointer:coarse) and (orientation:landscape) and (max-height:560px){'));
  assert.match(phone, /#system\.hoso \.hoso-the\{[^}]*flex-direction:row/);
  assert.match(phone, /overflow-x:auto/);
  assert.match(phone, /bottom:56px/);
});

test('closing the popup keeps its layout classes until reopened so it fades out in place', () => {
  const panel = source('panel.ts');
  const closeFn = panel.match(/const close = \(\) => \{([^}]+)\}/)?.[1] ?? '';
  assert.match(closeFn, /root\.hidden = true/);
  assert.doesNotMatch(closeFn, /classList\.remove/);
  assert.doesNotMatch(closeFn, /tabs\.hidden = true/);
  assert.match(panel, /onclick = close/);
  const toggleFn = panel.slice(panel.indexOf('toggle(tab: string)'), panel.indexOf('pulse()'));
  assert.match(toggleFn, /close\(\)/);
  assert.doesNotMatch(toggleFn, /classList\.remove/);
});
