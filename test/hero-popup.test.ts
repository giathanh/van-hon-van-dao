// The menu popup groups related views while preserving the existing entry points.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HERO, panelRoute, panelTabs } from '../src/client/panel-navigation.ts';

const source = (name: string) => fs.readFileSync(new URL(`../src/client/${name}`, import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the menu bar keeps its four shortcuts and the popup has nine sections', () => {
  const bar = html.match(/<nav class="muc men"[\s\S]*?<\/nav>/)![0];
  for (const action of ['char', 'bag', 'quest', 'farm']) assert.ok(bar.includes(`data-do="${action}"`), action);
  assert.match(html, /id="treo"[^>]*data-do="autoset"/);
  assert.doesNotMatch(bar, /data-do="cultivate"|id="sysopen"/);
  assert.doesNotMatch(html, /id="more"/);
  assert.match(html, /id="hoso-the"/);
  assert.deepEqual(HERO, ['Nhân vật', 'Túi đồ', 'Tu luyện', 'Nhiệm vụ', 'Nông trại', 'Cửa hàng', 'Chợ', 'Cộng đồng', 'Cài đặt']);
  assert.deepEqual(HERO.map(panelTabs), [
    ['Tổng quan', 'Trang bị', 'Ngoại hình', 'Đồng hành'], [], [],
    ['Nhiệm vụ', 'Hoạt động'], ['Nông trại', 'Động phủ'], [],
    ['Sạp hàng', 'Đấu giá', 'Giao dịch', 'Nông sản'],
    ['Hộp thư', 'Bạn bè', 'Tông & bang', 'Xếp hạng'], ['Treo máy', 'Âm thanh', 'Phím tắt', 'Tài khoản'],
  ]);
});

test('legacy names and section links open the intended views', () => {
  for (const [name, section, view] of [
    ['Đạo Ảnh', 'Nhân vật', 'Ngoại hình'], ['Thời trang', 'Nhân vật', 'Ngoại hình'],
    ['Thú cưỡi', 'Nhân vật', 'Đồng hành'], ['Hằng ngày', 'Nhiệm vụ', 'Hoạt động'],
    ['Chợ', 'Chợ', 'Sạp hàng'], ['Giao dịch', 'Chợ', 'Giao dịch'],
    ['Thư & bạn', 'Cộng đồng', 'Hộp thư'], ['Bạn bè', 'Cộng đồng', 'Bạn bè'],
    ['Tông & bang', 'Cộng đồng', 'Tông & bang'], ['Xếp hạng', 'Cộng đồng', 'Xếp hạng'],
    ['Treo máy', 'Cài đặt', 'Treo máy'], ['Âm thanh', 'Cài đặt', 'Âm thanh'],
    ['Phím tắt', 'Cài đặt', 'Phím tắt'], ['Tài khoản', 'Cài đặt', 'Tài khoản'],
    ['Động phủ', 'Nông trại', 'Động phủ'],
  ] as const) assert.deepEqual(panelRoute(name), { section, view }, name);
  for (const section of HERO) {
    for (const view of panelTabs(section)) assert.deepEqual(panelRoute(view), { section, view });
  }
});

test('gear, farm stock and activities render in their new views', () => {
  const panel = source('panel.ts');
  const view = (name: string) => panel.split(`\n  '${name}': async`)[1].split('\n  },')[0];
  assert.match(view('Trang bị'), /dropItems\(/);
  assert.doesNotMatch(view('Túi đồ'), /'Trang bị'|dropItems\(/);
  assert.match(view('Túi đồ'), /'Vật phẩm':[\s\S]*'Luyện đan':/);
  assert.doesNotMatch(view('Nông trại'), /Kho nông sản|\/farm\/sell/);
  assert.match(view('Nông sản'), /\/farm\/sell[\s\S]*Kho nông sản/);
  for (const kind of ['fish', 'herb', 'encounter']) assert.ok(view('Hoạt động').includes(`visitActivity('${kind}')`));
  assert.doesNotMatch(view('Hoạt động'), /\/extras\/(gather|cultivation\/encounter)/);
  assert.match(view('Động phủ'), /Dược viên/);
});

test('overview keeps titles and live currencies without duplicating the HUD bars', () => {
  const panel = source('panel.ts');
  assert.doesNotMatch(panel + source('hud.css'), /\.hoso-do|class="hoso-so"|el\('div', '', 'hoso-so'\)/);
  assert.match(panel, /'Danh hiệu'/);
  assert.match(panel, /data-live=stones/);
  assert.match(panel, /data-live=honor/);
});

test('the menu popup sits in the middle and phones swipe the tabs in one row', () => {
  const css = source('hud.css');
  assert.match(css, /#system\.hoso\{[^}]*left:50%;top:50%/);
  assert.match(css, /#system\.hoso \.hoso-the\{[^}]*margin-left:-8px;padding:8px;overflow:auto/);
  const narrow = css.slice(css.indexOf('@media(max-width:700px){'));
  assert.match(narrow, /#system\.hoso \.hoso-the\{[^}]*margin-inline:-8px;padding:8px;/);
  const phone = css.slice(css.lastIndexOf('@media(pointer:coarse) and (orientation:landscape) and (max-height:560px){'));
  assert.match(phone, /#system\.hoso \.hoso-the\{[^}]*flex-direction:row/);
  assert.match(phone, /#system\.hoso \.hoso-the\{[^}]*margin-inline:-8px;padding:8px;/);
  assert.match(phone, /overflow-x:auto/);
  assert.match(phone, /bottom:56px/);
});

test('every tab has one height, and a phone shows all tabs without swiping', () => {
  const css = source('hud.css');
  assert.match(css, /#system\.hoso\{[^}]*;height:min\(720px,calc\(100vh - 2\*var\(--le\)\)\)/);
  assert.doesNotMatch(css, /#system\.hoso[^{]*\{[^}]*min-height:min\(/); // a height that follows the content moves the tabs under the pointer
  const phone = css.slice(css.lastIndexOf('@media(pointer:coarse) and (orientation:landscape) and (max-height:560px){'));
  assert.match(phone, /#system\.hoso \.hoso-the button\{[^}]*min-width:0;flex:1 1 auto;flex-direction:column/);
});

test('closing the popup keeps its layout classes until reopened so it fades out in place', () => {
  const panel = source('panel.ts');
  const closeFn = panel.match(/const close = \(\) => \{([^}]+)\}/)?.[1] ?? '';
  assert.match(closeFn, /root\.hidden = true/);
  assert.doesNotMatch(closeFn, /classList\.remove/);
  assert.doesNotMatch(closeFn, /tabs\.hidden = true/);
  assert.match(panel, /onclick = close/);
  const toggleFn = panel.slice(panel.indexOf('toggle(tab: PanelName)'), panel.indexOf('pulse()'));
  assert.match(toggleFn, /close\(\)/);
  assert.doesNotMatch(toggleFn, /classList\.remove/);
});
