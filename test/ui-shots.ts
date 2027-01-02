// Plays the built game on several window sizes, takes pictures and reports controls that cannot be used.
// Run: pnpm run build && node test/ui-shots.ts [size ...]      (how to use it: .claude/skills/check-ui/SKILL.md)
//   --out DIR      where the pictures and report.md go (default: ui-shots in the temp folder of the computer)
//   --rich         an equipped character with money, items and gear instead of a new guest
//   --scene FILE   after entering the village, runs the default export of FILE (type Scene below) instead of the usual tour
//   --pair BEFORE AFTER [size/label ...]   puts the pictures of two runs side by side
// TEST_DIST=<other checkout>/dist-server plays another build, for example the one before a change.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { matchMaker } from '@colyseus/core';
import { launchChrome } from './chrome.ts';
import { boot, sleep, waitFor } from './helpers.ts';

const SIZES: Record<string, { width: number; height: number; dpr: number; touch: boolean }> = {
  pc: { width: 1440, height: 900, dpr: 1, touch: false },
  laptop: { width: 1280, height: 620, dpr: 1, touch: false },
  window: { width: 900, height: 600, dpr: 1, touch: false },
  'window-tall': { width: 640, height: 800, dpr: 1, touch: false },
  tablet: { width: 1024, height: 768, dpr: 1, touch: true },
  'tablet-tall': { width: 768, height: 1024, dpr: 1, touch: true },
  phone: { width: 812, height: 375, dpr: 2, touch: true },
  'phone-small': { width: 667, height: 375, dpr: 2, touch: true },
  'phone-bars': { width: 798, height: 275, dpr: 2, touch: true }, // the browser still shows its address bar
};
const AT_ONCE = 3; // more windows than this slow each other down until the login screen times out

const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, rich: { type: 'boolean' }, scene: { type: 'string' }, pair: { type: 'boolean' } } });
const out = path.resolve(opt.out ?? path.join(os.tmpdir(), 'ui-shots'));

/** What a scene can do. `me` and `room` are the live server objects: set me.x, me.map or me.hp instead of walking there. */
export type Stage = {
  size: string; touch: boolean; me: any; room: any;
  run: (expression: string) => Promise<any>;
  shot: (label: string) => Promise<void>;
  /** A real click or touch in the middle of the first element that matches. */
  tap: (selector: string) => Promise<void>;
  /** A key by its code: KeyD, Digit1, Space, Escape. */
  press: (code: string, ms?: number) => Promise<void>;
  /** Adds a line to the problems of this size. */
  problem: (text: string) => void;
  page: (method: string, params?: object) => Promise<any>;
};
export type Scene = (stage: Stage) => Promise<void>;

/** Controls inside `root` whose middle belongs to something else. Those scrolled out of the panel do not count. */
const covered = (root: string) => `[...document.querySelectorAll('${root} :is(button,select,input,a[href])')].flatMap(e => {
  const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, rows = e.closest('#sysrows,#systabs')?.getBoundingClientRect();
  if (r.width < 2 || !e.checkVisibility({ visibilityProperty: true }) || x < 0 || y < 0 || x > innerWidth || y > innerHeight || rows && (y < rows.top || y > rows.bottom)) return [];
  const top = document.elementFromPoint(x, y);
  return !top || e.contains(top) || top.closest('${root}') ? [] : [(e.getAttribute('aria-label') || e.textContent.trim() || e.id).slice(0, 30) + (/^(CANVAS|BODY|HTML)$/.test(top.tagName) ? ' is cut off or scrolled out of sight' : ' is under ' + (top.closest('#system')?.id || top.closest('[id]')?.id || top.tagName))];
})`;
/** Controls that must be seen whole without scrolling. */
const cutOff = (ids: string[]) => `${JSON.stringify(ids)}.flatMap(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.width && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth ? [] : [id + ' ends at ' + Math.round(r.bottom) + ' of ' + innerHeight + ' px'] })`;

const tour: Scene = async ({ run, shot, tap, problem }) => {
  const sideways: boolean = await run(`matchMedia('(pointer:coarse) and (orientation:landscape) and (max-height:560px)').matches`);
  await shot('world');
  if (!await run(`document.querySelector('#viec b')?.checkVisibility({ visibilityProperty: true }) && document.querySelector('#viec b').textContent.trim()`)) problem('world: missing current quest');
  if (await run(`(() => {
    const guide = document.getElementById('onboarding');
    if (!guide.checkVisibility({ visibilityProperty: true })) return false;
    const a = guide.getBoundingClientRect(), b = document.getElementById('minh').getBoundingClientRect();
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  })()`)) problem('world: onboarding overlaps the character panel');
  for (const text of await run(covered('#hud'))) problem(`world: ${text}`);
  const names = (selector: string): Promise<string[]> => run(`[...document.querySelectorAll('${selector}')].map(b => b.dataset.section || b.dataset.tab || b.firstChild.textContent)`);
  const sections = await names('#muc [data-section]');
  assert.ok(sections.length, 'the menu bar opens no popup: were its ids renamed?');
  await tap('#menu-nut'); await shot('menu');
  for (const text of await run(covered('#muc'))) problem(`menu: ${text}`);
  await tap('#menu-nut');
  if (await run(`document.querySelector('#menu').matches(':popover-open')`)) problem('a second press leaves the menu open');
  const hidden = (text: string) => / is under sys/.test(text);
  for (const [i, section] of sections.entries()) {
    // on a phone held sideways an open popup lies over the menu bar, and has to be closed first
    if ((await run(covered('#muc'))).some(hidden)) await tap('#sysclose');
    if (await run(`!!document.querySelector('#menu [data-section="${section}"]')`)) await tap('#menu-nut');
    await tap(`#muc [data-section="${section}"]`); // from the popup before where the bar is in reach while one is open
    if (await run(`document.getElementById('system').hidden || document.getElementById('sysname').textContent !== ${JSON.stringify(section)}`)) { problem(`${section}: its button did not open it`); await run(`document.querySelector('#muc [data-section="${section}"]').click()`); await sleep(900); }
    const tabs = await names('#systabs button'), tops = new Set<number>();
    for (const [j, tab] of (tabs.length ? tabs : ['']).entries()) {
      if (j) { await run(`document.querySelectorAll('#systabs button')[${j}].click()`); await sleep(700); }
      await shot(`panel-${i + 1}-${j + 1}`);
      for (const text of await run(covered('#system'))) problem(`${section} > ${tab}: ${text}`);
      for (const text of await run(covered('#muc'))) if (!sideways || !hidden(text)) problem(`${section} > ${tab}, menu bar: ${text}`);
      if (await run(`(e => e.scrollWidth > e.clientWidth + 1)(document.getElementById('sysrows'))`)) problem(`${section} > ${tab}: wider than the popup`);
      tops.add(await run(`Math.round((document.querySelector('#systabs button')?.getBoundingClientRect().top ?? 0) + document.getElementById('systabs').scrollTop)`));
    }
    if (tops.size > 1) problem(`${section}: its tabs jump: ${[...tops].join(', ')} px`);
  }
  await run(`document.getElementById('sysclose').click()`); await sleep(400);
  await run(`document.querySelector('.ban-do').click()`); await sleep(1000);
  await shot('map');
  for (const text of await run(covered('#ban-lon'))) problem(`map: ${text}`);
};

const chrome = await launchChrome({ light: true });
let failed = false;
try {
  if (opt.pair) await pair(positionals); else await shoot(positionals.length ? positionals : Object.keys(SIZES));
} catch (e) { failed = true; console.error(e); }
finally { await chrome.close(); }
process.exit(failed ? 1 : 0);

async function shoot(sizes: string[]) {
  for (const size of sizes) assert.ok(Object.hasOwn(SIZES, size), `unknown size ${size}, choose from: ${Object.keys(SIZES).join(', ')}`);
  const scene: Scene = opt.scene ? (await import(pathToFileURL(path.resolve(opt.scene)).href)).default : tour;
  const game = await boot(), rows: { size: string; problems: string[]; notes: string; crash?: string }[] = [];
  const loadout = opt.rich && (await import(pathToFileURL(path.resolve(process.env.TEST_DIST || 'dist-server', 'demo.js')).href)).testLoadout;

  async function play(size: string) {
    const { width, height, dpr, touch } = SIZES[size], problems: string[] = [], dir = path.join(out, size);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const row: typeof rows[number] = { size, problems, notes: '' }; rows.push(row);
    const context = await chrome.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile: touch, hasTouch: touch });
    const tab = await context.newPage(), session = await context.newCDPSession(tab);
    const page = (method: string, params?: object): Promise<any> => session.send(method as any, params as any);
    const run = async (expression: string) => {
      const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, returnByValue: true, userGesture: true, awaitPromise: true });
      assert.ok(!exceptionDetails, `${expression.slice(0, 120)}: ${exceptionDetails?.exception?.description}`);
      return result.value;
    };
    tab.on('pageerror', (e) => problems.push(`page error: ${e.stack ?? e.message}`));
    tab.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    const shot = async (label: string) => { await tab.screenshot({ type: 'jpeg', quality: 85, path: path.join(dir, `${label}.jpg`) }); };
    const tap = async (selector: string) => {
      const at = await run(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`);
      await (touch ? tab.touchscreen.tap(at.x, at.y) : tab.mouse.click(at.x, at.y));
      await sleep(900);
    };
    const press = (code: string, ms = 60) => tab.keyboard.press(code, { delay: ms });
    try {
      let name = `Shot ${size}`;
      if (loadout) {
        const hero = await game.player({ realm: fs.existsSync(path.resolve(process.env.TEST_DIST || 'dist-server', 'realms.js')) ? 'Ngưng Hồn' : 'Kết Đan', layer: 5, cultivation: 900, spirit_stones: 123456 }, { ...loadout, inventory: { 'Linh Thảo': 12, 'Ngưng Khí Đan': 3, 'Thú Cốt': 7, 'Hồi Xuân Đan': 20 } });
        name = hero.name; await tab.addInitScript(`localStorage.setItem('cuutieu-token', ${JSON.stringify(hero.token)})`);
      }
      await tab.goto(`http://127.0.0.1:${game.port}/`, { waitUntil: 'commit' });
      await waitFor(() => run(`document.body?.classList.contains('login-ready')`), 'the login screen', 60_000); await sleep(600);
      if (loadout) { await waitFor(() => run(`!document.getElementById('resume').hidden`), 'the button to go on playing'); await run(`document.getElementById('resume').click()`); }
      else {
        await shot('login');
        for (const text of await run(cutOff(['signin', 'guest']))) problems.push(`login: ${text}`);
        await run(`document.getElementById('guest').click()`); await sleep(900);
        await shot('create');
        for (const text of await run(cutOff(['create']))) problems.push(`create: ${text}`);
        await run(`document.getElementById('name').value = ${JSON.stringify(name)}; document.getElementById('create').click()`);
      }
      await waitFor(() => run(`!document.body.classList.contains('login-bg')`), 'the village', 60_000); await sleep(4000);
      const [{ roomId }] = await matchMaker.query({ name: 'world' }), room: any = matchMaker.getLocalRoomById(roomId);
      const me: any = await waitFor(() => [...room.state.players.values()].find((p: any) => p.name === name), `${name} in the room`);
      const [w, h] = await run(`(() => { const r = document.querySelector('body>canvas').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] })()`);
      row.notes = w < width || h < height ? `the world fills ${w}x${h} of ${width}x${height}` : '';
      await scene({ size, touch, me, room, run, shot, tap, press, page, problem: (text) => problems.push(text) });
    } catch (e) { row.crash = (e as Error).message; await shot('stopped-here').catch(() => {}); }
    finally {
      await run(`window.dispatchEvent(new Event('cuutieu-logout'))`).catch(() => {}); // the server keeps the place of a page that just closes, and saves it later
      await sleep(500); await context.close();
    }
  }

  const queue = [...sizes];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let size = queue.shift(); size; size = queue.shift()) await play(size); }));

  rows.sort((a, b) => sizes.indexOf(a.size) - sizes.indexOf(b.size));
  const lines = ['| Size | Result | Note |', '|---|---|---|', ...rows.map((r) => `| ${r.size} ${SIZES[r.size].width}x${SIZES[r.size].height} | ${r.problems.length ? `${r.problems.length} problems` : r.crash ? 'NOT ASSESSED' : 'ok'} | ${r.crash ? `stopped: ${r.crash}` : r.notes} |`)];
  for (const r of rows.filter((r) => r.problems.length)) lines.push('', `**${r.size}**`, ...[...new Set(r.problems)].map((p) => `- ${p}`));
  const skipped = Object.keys(SIZES).filter((s) => !sizes.includes(s));
  if (skipped.length) lines.push('', `Not run: ${skipped.join(', ')}`);
  if (opt.scene) lines.push('', 'The usual tour (panels, map) did not run: --scene took its place.');
  fs.writeFileSync(path.join(out, 'report.md'), lines.join('\n') + '\n');
  console.log(`${lines.join('\n')}\n\nPictures: ${out}`);
  failed ||= rows.some((r) => r.crash || r.problems.length);
  await game.close(); // after the report: the server may complain while its database goes away
}

/** Before and after in one picture each, drawn by Chrome itself. */
async function pair([before, after, ...wanted]: string[]) {
  assert.ok(before && after, 'usage: --pair BEFORE AFTER [size/label ...]');
  const all = fs.readdirSync(after, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4).split(path.sep).join('/'));
  const both = (wanted.length ? wanted : all).filter((f) => {
    const missing = [before, after].filter((dir) => !fs.existsSync(path.join(dir, `${f}.jpg`)));
    if (missing.length) { console.log(`no pair for ${f}: not in ${missing.join(', ')}`); failed ||= wanted.length > 0; }
    return !missing.length;
  });
  assert.ok(both.length, 'no picture is in both folders');
  fs.mkdirSync(out, { recursive: true });
  const tab = await chrome.newPage();
  for (const f of both) {
    const src = [before, after].map((dir) => `data:image/jpeg;base64,${fs.readFileSync(path.join(dir, `${f}.jpg`), 'base64')}`);
    const png = await tab.evaluate<string>(`(async () => {
      const pics = await Promise.all(${JSON.stringify(src)}.map(async s => { const i = new Image(); i.src = s; await i.decode(); return i }));
      const w = Math.min(1000, Math.max(...pics.map(p => p.width))), h = Math.max(...pics.map(p => p.height * w / p.width)), c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = w * 2 + 12; c.height = h + 34; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000'; x.font = '22px sans-serif';
      pics.forEach((p, i) => { x.fillText(['Before', 'After'][i], i * (w + 12) + 4, 25); x.drawImage(p, i * (w + 12), 34, w, p.height * w / p.width) });
      return c.toDataURL('image/png').split(',')[1] })()`);
    const file = path.join(out, `${f.replace('/', '-')}.png`); fs.writeFileSync(file, Buffer.from(png, 'base64')); console.log(file);
  }
}
