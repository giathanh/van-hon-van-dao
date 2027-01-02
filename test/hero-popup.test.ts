// The menu popup groups related views while preserving the existing entry points.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HERO, innerTabs, panelRoute, panelTabs } from '../src/client/panel-navigation.ts';
import { COUNTERS, SHELVES, TAB_ICONS } from '../src/client/tab-icons.ts';

const source = (name: string) => fs.readFileSync(new URL(`../src/client/${name}`, import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the menu bar opens seven popups, each with its own tabs', () => {
  const bar = html.match(/<nav class="muc"[\s\S]*?<\/nav>/)![0];
  assert.deepEqual([...bar.matchAll(/data-section="([^"]+)"/g)].map(m => m[1]).sort(), [...HERO].sort());
  assert.deepEqual(HERO, ['Nhân vật', 'Túi đồ', 'Nhiệm vụ', 'Cửa hàng', 'Tông bang', 'Cài đặt', 'Khác']);
  assert.doesNotMatch(html, /id="more"|id="hoso-the"/);
  assert.deepEqual(HERO.map(panelTabs), [
    ['Tổng quan', 'Trang bị', 'Kỹ năng', 'Hồn hoàn', 'Ngoại hình', 'Đồng hành', 'Tu luyện'], [],
    ['Chính tuyến', 'Hằng ngày', 'Hoạt động'], [],
    ['Tông môn', 'Bang hội', 'Tổ đội', 'Quầy chiến công'],
    ['Tài khoản', 'Âm thanh', 'Treo máy', 'Phím tắt', 'Giao diện'],
    ['Nông trại', 'Chợ', 'Xếp hạng', 'Bạn bè', 'Hộp thư'],
  ]);
  assert.deepEqual(innerTabs('Nông trại'), ['Nông trại', 'Động phủ']);
  assert.deepEqual(innerTabs('Chợ'), ['Sạp hàng', 'Đấu giá', 'Giao dịch', 'Nông sản']);
  // the button of a popup does something in the game
  const main = source('main.ts');
  for (const [, action, section] of bar.matchAll(/data-do="(\w+)" data-section="([^"]+)"/g)) assert.ok(main.includes(`case '${action}': this.panel.toggle('${section}')`), section);
});

test('names, links and tabs open the intended views', () => {
  for (const [name, section, tab, view] of [
    ['Đạo Ảnh', 'Nhân vật', 'Ngoại hình', 'Ngoại hình'], ['Thời trang', 'Nhân vật', 'Ngoại hình', 'Ngoại hình'],
    ['Thú cưỡi', 'Nhân vật', 'Đồng hành', 'Đồng hành'], ['Tu luyện', 'Nhân vật', 'Tu luyện', 'Tu luyện'],
    ['Nhiệm vụ', 'Nhiệm vụ', 'Chính tuyến', 'Chính tuyến'], ['Túi đồ', 'Túi đồ', 'Túi đồ', 'Túi đồ'],
    ['Khác', 'Khác', 'Nông trại', 'Nông trại'], ['Động phủ', 'Khác', 'Nông trại', 'Động phủ'],
    ['Chợ', 'Khác', 'Chợ', 'Sạp hàng'], ['Giao dịch', 'Khác', 'Chợ', 'Giao dịch'],
    ['Thư & bạn', 'Khác', 'Hộp thư', 'Hộp thư'], ['Luyện đan', 'Túi đồ', 'Túi đồ', 'Túi đồ'], ['Tông bang', 'Tông bang', 'Tông môn', 'Tông môn'],
  ] as const) assert.deepEqual(panelRoute(name), { section, tab, view }, name);
  for (const section of HERO) for (const tab of panelTabs(section)) {
    const inner = innerTabs(tab);
    assert.deepEqual(panelRoute(tab), { section, tab, view: inner[0] ?? tab });
    for (const view of inner) assert.deepEqual(panelRoute(view), { section, tab, view });
  }
});

test('gear, quests, farm stock, guild and activities render in their own views', () => {
  const panel = source('panel.ts');
  const view = (name: string) => panel.split(`\n  '${name}': async`)[1].split(/\n  \},|\],\n  '/)[0];
  for (const section of HERO) for (const tab of panelTabs(section)) for (const name of innerTabs(tab).length ? innerTabs(tab) : [tab]) assert.ok(panel.includes(`\n  '${name}': async`), name);
  assert.match(view('Trang bị'), /dropItems\(/);
  assert.doesNotMatch(view('Túi đồ'), /'Trang bị'|dropItems\(/);
  assert.match(view('Túi đồ'), /'Vật phẩm':[\s\S]*'Luyện đan':/);
  assert.match(view('Chính tuyến'), /\/progression\/story\/claim/);
  assert.match(view('Hằng ngày'), /\/social\/sect\/task[\s\S]*\/extras\/checkin[\s\S]*weekly\(\)[\s\S]*handIn\(/);
  assert.doesNotMatch(view('Nông trại'), /Kho nông sản|\/farm\/sell/);
  assert.match(view('Nông sản'), /\/farm\/sell[\s\S]*Kho nông sản/);
  for (const kind of ['fish', 'herb', 'encounter']) assert.ok(view('Hoạt động').includes(`visitActivity('${kind}')`));
  assert.doesNotMatch(view('Hoạt động'), /\/extras\/(gather|cultivation\/encounter)/);
  assert.match(view('Động phủ'), /Dược viên/);
  assert.match(view('Tông môn'), /\/social\/sect\/join/);
  assert.match(view('Quầy chiến công'), /\/extras\/fashion\/honor/);
});

test('overview keeps titles and live currencies without duplicating the HUD bars', () => {
  const panel = source('panel.ts');
  assert.doesNotMatch(panel + source('hud.css'), /\.hoso-do|class="hoso-so"|el\('div', '', 'hoso-so'\)/);
  assert.match(panel, /'Danh hiệu'/);
  assert.match(panel, /paintPurse/); // spirit stones stand in the header of every popup
  assert.match(panel, /data-live=honor/);
});

test('a popup has one height for every tab, keeps its tabs beside the view, and covers the menu bar only on a phone', () => {
  const css = source('hud.css');
  assert.match(css, /#system\.hoso\{--tren:\d+px;--duoi:\d+px;--cao:min\(640px,calc\(100dvh - var\(--tren\) - var\(--duoi\)\)\);[^}]*left:50%;[^}]*height:var\(--cao\)/);
  assert.doesNotMatch(css, /#system\.hoso[^{]*\{[^}]*min-height:min\(/); // a height that follows the content moves the tabs under the pointer
  assert.match(css, /#systabs\{grid-area:2\/1;/);
  assert.match(css, /#system\.hoso #sysrows\{grid-area:2\/2;/);
  assert.match(html, /<nav id="systabs"[^>]*><\/nav>\s*<div id="sysrows"/); // outside the list that scrolls
  const phone = css.slice(css.lastIndexOf('@media(pointer:coarse) and (orientation:landscape) and (max-height:560px){'));
  assert.match(phone, /#system\.hoso\{[^}]*right:calc\(\(100vw - var\(--rong\)\)\/2\);bottom:8px/);
});

test('a message floats over the view, goes by itself when the action worked, and keeps clear of the item column', () => {
  const css = source('hud.css'), panel = source('panel.ts');
  assert.match(css, /#sysstatus\.cho\{visibility:hidden\}/);
  assert.match(css, /#system:has\(\.tui-than\) #sysstatus\{margin-right:calc\(var\(--ta\)/);
  assert.match(panel, /readingTime/);
});

test('every tab of the column has an icon', () => {
  for (const name of [...HERO.flatMap(panelTabs), ...SHELVES, ...COUNTERS]) assert.ok(name in TAB_ICONS, name);
});

test('closing the popup keeps its layout classes until reopened so it fades out in place', () => {
  const panel = source('panel.ts');
  const closeFn = panel.match(/const close = \(\) => \{([^}]+)\}/)?.[1] ?? '';
  assert.match(closeFn, /root\.hidden = true/);
  assert.doesNotMatch(closeFn, /classList\.remove/);
  assert.match(panel, /onclick = close/);
  const toggleFn = panel.slice(panel.indexOf('toggle(tab: PanelName)'), panel.indexOf('pulse()'));
  assert.match(toggleFn, /close\(\)/);
  assert.doesNotMatch(toggleFn, /classList\.remove/);
});

test('a quest has a bright button only when its reward can be taken, and never one that is off', () => {
  const panel = source('panel.ts'), part = (from: string, to: string) => panel.split(from)[1].split(to)[0];
  for (const view of [part("'Chính tuyến': async", "'Hằng ngày': async"), part("'Hằng ngày': async", "'Hoạt động': async")]) assert.doesNotMatch(view, /\boff:|\bwhy:/);
  assert.match(part("'Chính tuyến': async", "'Hằng ngày': async"), /story\.claimable \? \[\{ label: 'Nhận thưởng chương'/);
  const ids = [...fs.readFileSync(new URL('../src/server/daily-quests.ts', import.meta.url), 'utf8').matchAll(/\{ id: '(\w+)'/g)].map(m => m[1]);
  const places = part('const DAILY_PLACES', '};');
  assert.deepEqual(ids.filter(id => !places.includes(`${id}: `)), ['hunt']); // every other daily quest leads somewhere
});

test('a card never draws a button that is off: the reason stands in its place', () => {
  const panel = source('panel.ts'), choices = panel.split('const choices = ')[1].split('\n  };')[0], card = panel.split('const renderCard = ')[1].split('\n  };')[0];
  assert.match(choices, /filter\(a => a\.off\)\.map\(a => a\.why \|\| a\.label\)[\s\S]*filter\(a => !a\.off\)\.map\(a => actionButton/);
  assert.match(card, /choices\(actions, card\.title\)[\s\S]*choices\(card\.actions, card\.title\)/);
});

test('each skill is one card that holds its own next steps', () => {
  assert.match(source('skill-panel.ts'), /return \{ title, text, tag: [^\n]*skill: \[slot, weapon\][^\n]*, steps \};/);
  assert.match(source('panel.ts'), /for \(const step of card\.steps \?\? \[\]\)[\s\S]{0,400}reasons\(\[step\.action!\]/); // a step that cannot be paid says what is missing
});

test('the price on the enhance button is the one the server takes', () => {
  const server = (name: string) => fs.readFileSync(new URL(`../src/server/${name}`, import.meta.url), 'utf8');
  assert.match(server('shop-rules.ts'), /enhanceCost = \(plus: number\) => \(plus \+ 1\) \* 50;/);
  assert.match(server('extras.ts'), /spendStones\(c, enhanceCost\(item\.plus\)\)/);
  assert.match(source('panel.ts'), /enhanceCost\(piece\.plus\)/);
});
