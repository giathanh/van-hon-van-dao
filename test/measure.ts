// Measures what a new player downloads and how smoothly the built game runs, on a PC screen and an emulated phone.
// Run: pnpm run measure        (how to read the numbers: docs/performance.md)
// Drives the installed Chrome over its DevTools protocol, so no package is needed. CHROME_PATH points to another Chromium.
// MEASURE_SECONDS shortens the FPS scenes while working on this file; numbers for the docs need the default 30.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { matchMaker } from '@colyseus/core';
import { boot, sleep, waitFor } from './helpers.ts';

const SECONDS = Number(process.env.MEASURE_SECONDS || 30);
const DEVICES = [
  { name: 'PC', width: 1920, height: 1080, dpr: 1, mobile: false, cpu: 1, mbps: 50, rtt: 20, avg: 60, low: 0 },
  { name: 'Điện thoại (giả lập)', width: 812, height: 375, dpr: 3, mobile: true, cpu: 4, mbps: 9, rtt: 165, avg: 45, low: 30 }, // the "Fast 4G" preset of DevTools
];

/** Average FPS, and the FPS of the slowest 5% of frames taken together. `gaps` are milliseconds between frames. */
function fps(gaps: number[]) {
  const mean = (list: number[]) => 1000 * list.length / list.reduce((a, b) => a + b, 0);
  return { avg: mean(gaps), low: mean([...gaps].sort((a, b) => b - a).slice(0, Math.ceil(gaps.length / 20))) };
}
assert.deepEqual(fps([...Array(19).fill(10), 50]), { avg: 1000 * 20 / 240, low: 20 });

const chromePath = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((p) => p && fs.existsSync(p));
assert.ok(chromePath, 'Chrome not found, set CHROME_PATH');

// Runs in the page before its own scripts: one loop notes every frame and the first frame of each milestone.
const PROBE = `(() => {
  const m = window.__measure = { frames: [], backdropAt: 0, clickedAt: 0, playableAt: 0 };
  const tick = t => {
    m.frames.push(t);
    const on = c => document.body?.classList.contains(c);
    if (!m.backdropAt && on('login-ready')) m.backdropAt = performance.now();
    if (m.clickedAt && !m.playableAt && !on('login-bg')) m.playableAt = performance.now();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

type Sent = { url: string; bytes: number };
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'measure-chrome-'));
const { port, close } = await boot();
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
let failed = false;
try {
  const portFile = path.join(profile, 'DevToolsActivePort');
  const [debugPort, debugPath] = await waitFor(() => {
    const lines = fs.existsSync(portFile) ? fs.readFileSync(portFile, 'utf8').split('\n') : [];
    return lines[1] ? lines : undefined;
  }, 'Chrome', 20_000);
  const socket = new WebSocket(`ws://127.0.0.1:${debugPort}${debugPath}`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let lastId = 0;
  const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  const listeners = new Map<string, (method: string, params: any) => void>(); // by session
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data), call = waiting.get(m.id);
    if (!call) { listeners.get(m.sessionId)?.(m.method, m.params); return; }
    waiting.delete(m.id);
    if (m.error) call.reject(new Error(m.error.message)); else call.resolve(m.result);
  };
  const cdp = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((resolve, reject) => {
    waiting.set(++lastId, { resolve, reject }); socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
  });

  /** Opens the game with an empty cache and plays until the hero can be moved. */
  async function enter(device: typeof DEVICES[number]) {
    const { browserContextId } = await cdp('Target.createBrowserContext'); // a cache and a localStorage of its own
    const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId, width: device.width, height: device.height });
    const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
    const page = (method: string, params?: object) => cdp(method, params, sessionId);
    const run = async (expression: string) => {
      const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, returnByValue: true, userGesture: true });
      assert.ok(!exceptionDetails, `${expression}: ${exceptionDetails?.exception?.description}`);
      return result.value;
    };
    const files: Sent[] = [], open = new Map<string, string>(); let quietSince = Date.now();
    listeners.set(sessionId, (method, p) => {
      if (method === 'Network.requestWillBeSent' && p.request.url.startsWith('http')) open.set(p.requestId, p.request.url);
      else if ((method === 'Network.loadingFinished' || method === 'Network.loadingFailed') && open.has(p.requestId)) {
        if (p.encodedDataLength) files.push({ url: open.get(p.requestId)!, bytes: p.encodedDataLength });
        open.delete(p.requestId);
      } else return;
      quietSince = Date.now();
    });
    const settled = () => waitFor(() => !open.size && Date.now() - quietSince > 1500, 'the network to go quiet', 90_000);
    const total = () => ({ files: files.length, bytes: files.reduce((sum, f) => sum + f.bytes, 0) });
    const press = async (code: string, ms = 60) => {
      const key = { code, key: code.at(-1)!.toLowerCase(), windowsVirtualKeyCode: code.charCodeAt(3) };
      await page('Input.dispatchKeyEvent', { type: 'keyDown', ...key }); await sleep(ms);
      await page('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    };

    await page('Network.enable'); await page('Page.enable');
    await page('Emulation.setDeviceMetricsOverride', { width: device.width, height: device.height, deviceScaleFactor: device.dpr, mobile: device.mobile });
    if (device.mobile) await page('Emulation.setTouchEmulationEnabled', { enabled: true });
    await page('Emulation.setCPUThrottlingRate', { rate: device.cpu });
    await page('Network.emulateNetworkConditions', { offline: false, latency: device.rtt, downloadThroughput: device.mbps * 1e6 / 8, uploadThroughput: device.mbps * 1e6 / 8 });
    await page('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
    await page('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await waitFor(() => run('window.__measure?.backdropAt'), 'the login screen', 90_000);
    await settled();
    const login = total();
    await run(`document.getElementById('guest').click()`);
    await run(`__measure.clickedAt = performance.now(); document.getElementById('create').click()`);
    await waitFor(() => run('__measure.playableAt'), 'the village', 90_000);
    const [{ roomId }] = await matchMaker.query({ name: 'world' }), room: any = matchMaker.getLocalRoomById(roomId);
    const me: any = await waitFor(() => [...room.state.players.values()][0], 'the player');
    const from = me.x; await press('KeyD', 400);
    await waitFor(() => me.x > from, 'the hero to obey the keyboard');
    await settled();
    const village = total(), firstLoad = [...files];
    const times = await run(`({ form: performance.getEntriesByName('first-contentful-paint')[0].startTime, backdrop: __measure.backdropAt, playable: __measure.playableAt - __measure.clickedAt })`);
    const leave = async () => { // logs out first: the server keeps the place of a page that just closes for a while
      await run(`window.dispatchEvent(new Event('cuutieu-logout'))`);
      await waitFor(() => !room.state.players.size, 'the player to leave');
      await cdp('Target.disposeBrowserContext', { browserContextId }); listeners.delete(sessionId);
    };
    return { run, press, settled, total, room, me, login, village, firstLoad, times, leave };
  }

  const rows: any[] = [];
  let renderer = '';
  for (const device of DEVICES) {
    const game = await enter(device), { me, room } = game;
    const record = async () => {
      await game.run('__measure.frames.length = 0'); await sleep(SECONDS * 1000);
      const at: number[] = await game.run('__measure.frames');
      return fps(at.slice(1).map((t, i) => t - at[i]));
    };
    const idle = await record();

    Object.assign(me, { x: 450, y: 1000 }); // the rabbits outside the west gate; the client follows the server
    await sleep(1000); await game.settled(); await game.press('KeyT'); // auto-farm presses the same buttons as a player
    await sleep(3000);
    const alive = new Map<string, boolean>(); let kills = 0;
    const count = setInterval(() => room.state.monsters.forEach((m: any) => { if (alive.get(m.id) && !m.alive) kills++; alive.set(m.id, m.alive); }), 100);
    const fight = await record(); clearInterval(count);
    assert.ok(me.hp > 0 && kills > 0, `the fight did not go on: ${kills} kills, ${me.hp} health`);
    await game.press('KeyT');

    Object.assign(me, { x: 2200, y: 200 }); // next to the gate, instead of a long walk that downloads nothing
    await sleep(1000); await game.press('KeyF');
    await waitFor(() => me.map === 'sect', 'Thiên Phong Sơn'); await sleep(500); await game.settled();
    renderer = await game.run(`(() => { const gl = document.createElement('canvas').getContext('webgl'); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); })()`);
    rows.push({ device, idle, fight, kills, login: game.login, village: game.village, sect: game.total(), firstLoad: game.firstLoad, times: game.times });
    await game.leave();
  }

  const n = (x: number, digits = 1) => x.toLocaleString('vi', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const table = (head: string[], body: string[][]) => [head, head.map(() => '---'), ...body].map((r) => `| ${r.join(' | ')} |`).join('\n');
  const each = (label: string, cell: (r: any) => string) => [label, ...rows.map(cell)];
  const load = (at: string) => (r: any) => `${n(r[at].bytes / 1e6, 2)} MB, ${r[at].files} file`;
  const verdict = (scene: string) => (r: any) => {
    const { avg, low } = r[scene], ok = Math.round(avg) >= r.device.avg && Math.round(low) >= r.device.low;
    return `${n(avg)} / ${n(low)} FPS: **${ok ? 'đạt' : 'chưa đạt'}**`;
  };
  const commit = execFileSync('git', ['describe', '--always', '--dirty', '--exclude=*'], { encoding: 'utf8' }).trim();
  const { product } = await cdp('Browser.getVersion');
  console.log(`
- Commit: \`${commit}\`, ngày đo: ${new Date().toISOString().slice(0, 10)}
- Trình duyệt: ${product} (không cửa sổ), WebGL: ${renderer}
- Máy đo: ${os.cpus()[0].model}, ${os.cpus().length} nhân, ${Math.round(os.totalmem() / 2 ** 30)} GB RAM, ${os.type()} ${os.release()}

${table(['', ...rows.map((r) => r.device.name)], [
    each('Màn hình', ({ device: d }) => `${d.width}×${d.height}, tỉ lệ điểm ảnh ${d.dpr}`),
    each('Mạng giả lập', ({ device: d }) => `${d.mbps} Mbps, trễ ${d.rtt} ms`),
    each('Làm chậm CPU', ({ device: d }) => (d.cpu > 1 ? `${d.cpu} lần` : 'không')),
    each('Tải tới màn đăng nhập', load('login')),
    each('Tải tới khi vào Sương Khẩu (cộng dồn)', load('village')),
    each('Tải tới khi sang Thiên Phong Sơn (cộng dồn)', load('sect')),
    each('Mở trang tới lúc hiện form đăng nhập', (r) => `${n(r.times.form / 1000, 2)} giây`),
    each('Mở trang tới lúc hiện đủ nền làng sau form', (r) => `${n(r.times.backdrop / 1000, 2)} giây`),
    each('Bấm "Vào chơi" tới lúc điều khiển được', (r) => `${n(r.times.playable / 1000, 2)} giây`),
    each('Mức dự kiến (trung bình / 5% chậm nhất)', ({ device: d }) => `${d.avg} / ${d.low || 'không đặt'} FPS`),
    each(`Đứng yên ở Sương Khẩu, ${SECONDS} giây`, verdict('idle')),
    each(`Đánh quái liên tục, ${SECONDS} giây`, verdict('fight')),
    each('Quái hạ được trong lúc đo', (r) => String(r.kills)),
  ])}

Năm file nặng nhất trong lần tải đầu (tới khi vào Sương Khẩu):

${table(['File', 'Dung lượng'], [...rows[0].firstLoad].sort((a: Sent, b: Sent) => b.bytes - a.bytes).slice(0, 5).map((f: Sent) => [`\`${new URL(f.url).pathname}\``, `${n(f.bytes / 1e6, 2)} MB`]))}
`);
} catch (e) { failed = true; console.error(e); }
finally {
  const gone = new Promise((r) => chrome.once('exit', r)); chrome.kill(); await gone;
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await close();
}
process.exit(failed ? 1 : 0);
