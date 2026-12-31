// What the skill bar, the boss bar and the hot keys promise must match the rules and the panel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { COOLDOWN_MS, SKILLS, SKILL_STATS } from '../dist-server/rules.js';
import { REALMS, realmOfLevel } from '../dist-server/stats.js';
import { KEY_ACTIONS } from '../src/client/keys.ts';
import { panelRoute } from '../src/client/panel-navigation.ts';
import { MONSTERS } from '../dist-server/world.js';
const source = (name: string) => fs.readFileSync(new URL(`../src/client/${name}`, import.meta.url), 'utf8');

test('every weapon has its own row of skill icons and every skill its numbers', () => {
  const rows = source('skill-icons.ts').match(/WEAPON_ROWS = \[(.+?)\]/)![1].split(',').map((x) => x.trim().slice(1, -1));
  assert.deepEqual([...rows].sort(), Object.keys(SKILLS).sort());
  for (const skills of Object.values(SKILLS)) assert.deepEqual(Object.keys(skills), Object.keys(SKILL_STATS));
  for (const [skill, s] of Object.entries(SKILL_STATS)) assert.ok(COOLDOWN_MS[skill] > 0 && (s.damage > 0 || s.healPct! > 0), skill);
});

test('every monster stands at a realm', () => {
  for (const m of MONSTERS) assert.ok(REALMS.includes(realmOfLevel(m.level)), m.name);
  assert.deepEqual([realmOfLevel(0), realmOfLevel(1), realmOfLevel(2), realmOfLevel(99)], [REALMS[0], REALMS[0], REALMS[1], REALMS.at(-1)]);
});

test('hot keys open the intended popup views', () => {
  const keys = Object.fromEntries([...source('keys.ts').matchAll(/key: '([^']+)', action: '([^']+)'/g)].map(([, key, action]) => [key, action]));
  const main = source('main.ts'), panel = source('panel.ts');
  const opened = Object.fromEntries([...main.matchAll(/case '([^']+)': this\.panel\.toggle\('([^']+)'\)/g)].map(([, action, tab]) => [action, tab]));
  for (const [key, link, section, view] of [
    ['C', 'Nhân vật', 'Nhân vật', 'Tổng quan'], ['B', 'Túi đồ', 'Túi đồ', 'Túi đồ'],
    ['L', 'Nhiệm vụ', 'Nhiệm vụ', 'Nhiệm vụ'], ['Q', 'Đạo Ảnh', 'Nhân vật', 'Ngoại hình'],
    ['Y', 'Chợ', 'Chợ', 'Sạp hàng'], ['U', 'Thư & bạn', 'Cộng đồng', 'Hộp thư'],
    ['O', 'Tông & bang', 'Cộng đồng', 'Tông & bang'], ['J', 'Phím tắt', 'Cài đặt', 'Phím tắt'],
  ] as const) {
    assert.equal(KEY_ACTIONS[key], keys[key], key);
    assert.equal(opened[KEY_ACTIONS[key]], link, key);
    assert.deepEqual(panelRoute(link), { section, view });
    assert.ok(panel.includes(`'${view}': async`), view);
  }
  assert.equal(opened.autoset, 'Treo máy');
});

test('player menu actions open the matching form with the selected name', () => {
  const main = source('main.ts'), panel = source('panel.ts');
  assert.match(main, /panel\.writeTo\(name, 'mail'\)/);
  assert.match(main, /panel\.writeTo\(name, 'trade'\)/);
  assert.match(panel, /show\(what === 'mail' \? 'Hộp thư' : 'Giao dịch',[\s\S]*?to.value = name/);
  assert.match(panel, /addEventListener\('cuutieu-player',[\s\S]*?show\('Bạn bè',[\s\S]*?input.value = name/);
});

test('the pill tooltip names the panel that brews pills', () => {
  const tab = source('hud.ts').match(/'Luyện ở', '(.+?)'/)![1], panels = source('panel.ts');
  const start = panels.indexOf(`\n  '${tab}': async`);
  assert.ok(start >= 0, tab);
  assert.ok(panels.slice(start, panels.indexOf('\n  },', start)).includes('/life/alchemy/craft'), tab);
});

test('touch screens have no stick: the map itself takes the finger', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html + source('hud.css') + source('main.ts'), /joy|#stick/);
  assert.match(source('hud.css'), /body>canvas\{[^}]*touch-action:none/); // or the browser takes the drag for a scroll
});

test('panels put keyboard focus back after a rebuild', () => {
  assert.match(source('keep-focus.ts'), /export function keepFocus/);
  for (const file of ['panel.ts', 'fashion-panel.ts']) assert.match(source(file), /keepFocus\(/, file);
  assert.doesNotMatch(source('panel.ts'), /grid\.children\[i\] as HTMLElement\)\.focus/);
});

test('day and night change every HUD colour in the same frames, and not at all with reduced motion', () => {
  const css = source('hud.css'), night = css.match(/body\.dem\{([^}]+)\}/)![1];
  const changed = [...night.matchAll(/(--[a-z-]+):/g)].map((m) => m[1]);
  assert.ok(changed.length >= 8);
  const moving = css.match(/\nbody\{transition:([^}]+)\}/)![1];
  for (const name of changed) {
    assert.match(css, new RegExp(`@property ${name}\\{syntax:'<color>'`), name);
    assert.ok(moving.includes(`${name} `), name);
  }
  assert.doesNotMatch(css, /\.men,\.do,\.lam,\.bai\{transition/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{body,/);
});

test('on narrow mouse windows the boss bar and the idle strip move clear of the chat and the minimap', () => {
  const css = source('hud.css');
  const phone = '(pointer:coarse) and (orientation:landscape) and (max-height:560px)';
  assert.ok(css.includes(`@media${phone}{`));
  const start = css.indexOf(`@media(max-width:700px) and (not (${phone})){`);
  assert.ok(start >= 0, 'the narrow boss layout must leave phones held sideways alone');
  const narrow = css.slice(start, css.indexOf('\n}\n', start));
  assert.match(narrow, /\.boss\{left:10px;transform:none;width:min\(300px,calc\(100vw - 150px\)\)\}/);
  assert.match(narrow, /\.boss:not\(\[hidden\]\)~:is\(#chattoggle,#chat\)\{top:190px\}/);
  assert.match(narrow, /body:has\(\.boss:not\(\[hidden\]\)\) \.treo\{top:300px\}/);
  assert.match(narrow, /\.thoai:not\(\[hidden\]\)~#chat #chatlog\{display:none\}/);
  assert.equal(css.split('top:190px}').length, 2, 'no second copy of the rules outside that block');
});

test('on desktop the skill bar is exactly as tall as the menu bar and stands on the same line', () => {
  const css = source('hud.css'), start = css.indexOf('@media(min-width:1001px) and (min-height:561px){');
  const desktop = css.slice(start, css.indexOf('\n}\n', start));
  assert.match(desktop, /\.chieu,\.muc\{height:\d+px\}/);
  const bottom = (bar: string) => desktop.match(new RegExp(`\\n  \\.${bar}\\{bottom:(\\d+px)`))?.[1];
  assert.ok(bottom('chieu'));
  assert.equal(bottom('chieu'), bottom('muc'));
});

test('on a phone held sideways the chat is left, the skills are in the middle and the menu is right', () => {
  const css = source('hud.css'), start = css.indexOf('@media(pointer:coarse) and (orientation:landscape) and (max-height:560px){');
  const phone = css.slice(start, css.indexOf('\n}\n', start));
  assert.match(phone, /#chattoggle\{left:calc\(var\(--chat-r\) \+ 4px\);top:auto;bottom:var\(--chat-b\);[^@]*#chat\{left:var\(--chat-l\);right:auto;top:auto/);
  assert.match(phone, /\.chieu\{left:min\(50%,[^}]*transform:translateX\(-50%\)/);
  assert.match(phone, /\.muc\{left:auto;right:8px;bottom:8px/);
  // the quest strip stays in the map column, so it falls under the map
  assert.match(phone, /\.o-viec\{display:flex;flex-direction:column-reverse;margin-top:/);
  // panels: a column that leaves the menu free, after the rule that covers other touch screens
  const cover = css.indexOf('@media(pointer:coarse){#system{inset:8px;'), column = css.indexOf('#system{--rong:336px;');
  assert.ok(cover > 0 && column > cover);
});

test('the four panels open and close alike, and only by opacity and translate', () => {
  const css = source('hud.css'), four = ':is(#system,.to,.thoai,.ban-lon)';
  const rule = (selector: string) => css.slice(css.indexOf(`\n${selector}{`)).match(/\{([^}]*)\}/)![1];
  assert.equal(rule(four), 'transition:opacity .18s ease-out,translate .18s ease-out,display .18s allow-discrete');
  assert.match(rule(`${four}[hidden]`), /pointer-events:none;transition-duration:\.12s/); // a closing panel lets the press through to the map
  assert.ok(css.includes(`@starting-style{${four}:not([hidden]){`));
  assert.ok(css.includes(`@media(prefers-reduced-motion:reduce){${four}{transition:none}.nhun{animation:none}}`));
});

test('every enabled button dips on a press, the skill bar like the rest', () => {
  const css = source('hud.css'), html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /'pointerdown',e=>\{const b=e\.button===0&&e\.target\.closest\('button:not\(:disabled,\.tin\)'\)/);
  assert.match(css, /\.nhun\{translate:0;/); // translate:none would spread the clear layer over the whole panel
});

test('the login screen shows the live village backdrop without a fake player aura', () => {
  const css = source('hud.css'), main = source('main.ts'), lighting = source('lighting.ts');
  assert.match(css, /body\.login-bg>canvas\{[^}]*object-fit:cover/);
  assert.match(main, /this\.enterLoginBg\(\);[\s\S]*this\.enterLoginBg\(\);/);
  assert.match(main, /this\.exitLoginBg\(\);\s*this\.renderWorld\(me\.map,/);
  assert.match(main, /this\.lighting\.follow\(actors\);/);
  assert.match(lighting, /follow\(actors: Map<object, Actor>, self\?:/);
  assert.match(lighting, /else this\.aura\.setVisible\(false\)/);
});

test('the login backdrop stands still with reduced motion and stays covered until its art has loaded', () => {
  const css = source('hud.css'), main = source('main.ts');
  assert.match(main, /if \(!calm \|\| !this\.loginAt\.ms\) this\.loginAt = \{ ms: this\.clock\.now\(\), now \};\s*this\.life\.update\(this\.loginAt\.ms, this\.loginAt\.now, dt, ''\);\s*this\.sky\.update\(now, calm \? 0 : dt\);/);
  assert.match(main, /if \(streamed\(map\)\) \{[\s\S]*?this\.syncTiles\(centre\);/); // the backdrop asks for its ground on entering
  assert.match(main, /this\.tiles\.ready && this\.art\.has\('village\/building3-1'\)\) document\.body\.classList\.add\('login-ready'\)/);
  assert.match(main, /enterLoginBg\(\) \{[^}]*\}[^}]*classList\.remove\('login-ready'\)/); // a logout on another map covers the scene again
  assert.match(css, /#login::before\{[^}]*position:fixed;inset:0;z-index:-1;[^}]*radial-gradient/);
  assert.match(css, /body\.login-ready #login::before\{opacity:0\}/);
});

test('in small windows the four lines of the character frame end above the boss bar', () => {
  const css = source('hud.css'), start = css.indexOf('@media(max-width:1000px),(max-height:560px){\n  .minh{');
  assert.ok(start >= 0);
  const small = css.slice(start, css.indexOf('\n}\n', start));
  // the bar starts at 104px; the bars and paddings of the full size would end the frame at 109px
  assert.match(small, /\.than\{padding-block:4px 6px\}\.do\{height:13px;margin-top:3px;line-height:13px\}\.lt\{margin-top:2px;line-height:1\.15\}/);
  assert.match(small, /\.boss\{top:104px/);
});

test('private chat keeps the selected name outside the clipped native selector while typing', () => {
  const chat = source('chat.ts'), css = source('hud.css');
  assert.match(chat, /element\('chat-name'\)\.textContent = recipient\.hidden \? '' : friend\.value/);
  assert.match(css, /#chat-name\{[^}]*overflow-wrap:anywhere/);
  assert.match(css, /#chat-friend\{[^}]*width:100%;height:100%/);
});

test('a resting chat keeps its lines and hides the tabs and the input, but never while someone writes', () => {
  const css = source('hud.css'), hud = source('hud.ts');
  assert.match(css, /#chat:not\(\.mo,\.go\)>:not\(#chatlog,#emo\)\{display:none\}/); // .go is on while the input has the focus
  assert.match(css, /#chat:not\(\.mo,\.go\) #chatlog\{[^}]*pointer-events:none/); // the press opens the frame, not a name under the finger
  assert.match(hud, /mayRest\(\{ focused: chat\.contains\(document\.activeElement\)/);
  assert.match(hud, /chat\.addEventListener\('focusin', wakeChat\)/); // the keyboard reaches it too
});
