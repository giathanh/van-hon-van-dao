// Measures the FPS of a crowded fight on a real phone: 30 and 60 casting players around a boss (crowd-stage.ts), as MEASURE_CROWD does on this computer.
// Run: pnpm run build && PHONE_HOST=<address of this computer as the phone sees it> node test/measure-phone.ts
//   Over the cable of an iPhone that address is the 169.254.x.x one in `ifconfig`; else take the one of the shared Wi-Fi. Open the printed link and hold the phone sideways.
//   IPHONE=<identifier from `xcrun devicectl list devices`>   opens the link in its Safari by itself
//   MEASURE_CROWD=30,60  MEASURE_SECONDS=30  MEASURE_LEVEL=auto   as in measure.ts
//   PICTURE=FILE.jpg     also saves what the canvas of the phone shows; it costs frames, so take the numbers from a run without it
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import type { ServerResponse } from 'node:http';
import { matchMaker } from '@colyseus/core';
import { stageCrowd } from './crowd-stage.ts';
import { frontDoor } from './front-door.ts';
import { boot, sleep, waitFor } from './helpers.ts';

const { PHONE_HOST: host, IPHONE, PICTURE } = process.env;
if (!host) throw new Error('Set PHONE_HOST to the address of this computer that the phone can reach');
const SECONDS = Number(process.env.MEASURE_SECONDS || 30), CROWDS = (process.env.MEASURE_CROWD || '30,60').split(',').map(Number), LEVEL = process.env.MEASURE_LEVEL ?? 'auto';

// The page waits for one order at a time in a request that stays open, so that nothing but the game runs while it counts.
const PROBE = `(() => {
  localStorage.setItem('cuutieu-hieu-ung', ${JSON.stringify(LEVEL)});
  ${PICTURE ? `const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, o) { return get.call(this, kind, /webgl/.test(kind) ? { ...o, preserveDrawingBuffer: true } : o); };` : ''}
  let frames, hidden = false; const on = c => document.body?.classList.contains(c), wait = async f => { while (!f()) await new Promise(r => setTimeout(r, 100)); };
  requestAnimationFrame(function tick(t) { frames?.push(t); requestAnimationFrame(tick); });
  document.addEventListener('visibilitychange', () => { hidden ||= document.hidden; });
  const orders = {
    async play() {
      await wait(() => on('login-ready')); document.getElementById('guest').click(); await new Promise(r => setTimeout(r, 900)); document.getElementById('create').click();
      await wait(() => !on('login-bg')); return look();
    },
    look: () => look(),
    async record(ms) { frames = []; hidden = false; await new Promise(r => setTimeout(r, ms)); const at = frames; frames = undefined; return { at, hidden, ...look() }; },
    picture: () => [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0].toDataURL('image/jpeg', 0.85),
  };
  const look = () => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, sideways: matchMedia('(orientation:landscape)').matches, agent: navigator.userAgent });
  (async () => { let answer; for (;;) { const { order, value } = await (await fetch('/phone', { method: 'POST', body: JSON.stringify({ answer }) })).json(); try { answer = await orders[order](value); } catch (e) { answer = { error: String(e) }; } } })();
})()`;

const { port, close } = await boot();
let phone: ServerResponse | undefined, answered: ((answer: any) => void) | undefined;
const door = await frontDoor({ target: port, host, script: '/probe.js', extra: {
  '/probe.js': (_req, res) => { res.writeHead(200, { 'content-type': 'text/javascript' }).end(PROBE); },
  '/phone': (_req, res, body) => { phone = res; answered?.(JSON.parse(body).answer); answered = undefined; },
} });
/** Sends one order to the phone and waits for what it did. */
async function ask(order: string, value?: unknown, timeoutMs = 60_000): Promise<any> {
  const res = await waitFor(() => phone, 'the phone', timeoutMs); phone = undefined;
  const answer = new Promise<any>((resolve, reject) => { answered = resolve; setTimeout(() => reject(new Error(`the phone did not finish "${order}": is it locked?`)), timeoutMs).unref(); });
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ order, value }));
  const got = await answer; if (got?.error) throw new Error(got.error);
  return got;
}
const mean = (gaps: number[]) => 1000 * gaps.length / gaps.reduce((a, b) => a + b, 0);

let failed = false;
try {
  console.log('Open on the phone:', door.url);
  const open = (url: string) => { if (IPHONE) execFileSync('xcrun', ['devicectl', 'device', 'process', 'launch', '--device', IPHONE, '--payload-url', url, 'com.apple.mobilesafari'], { stdio: 'ignore' }); };
  open(door.url);
  let seen = await ask('play', undefined, 120_000);
  while (!seen.sideways) { console.log('Hold the phone sideways'); await sleep(2000); seen = await ask('look'); }
  const [{ roomId }] = await matchMaker.query({ name: 'world' }), room: any = matchMaker.getLocalRoomById(roomId), me: any = [...room.state.players.values()][0];
  await sleep(2000); await waitFor(door.quiet, 'the network to go quiet', 90_000);
  for (const people of CROWDS) {
    const end = stageCrowd(room, me, people);
    try {
      await sleep(4000); await waitFor(door.quiet, 'the skill art', 60_000);
      const { at, hidden, agent, ...screen } = await ask('record', SECONDS * 1000, SECONDS * 1000 + 30_000);
      const gaps = at.slice(1).map((t: number, i: number) => t - at[i]), slow = [...gaps].sort((a, b) => b - a);
      console.log(JSON.stringify({ crowd: people, level: LEVEL, seconds: SECONDS, avg: mean(gaps), low: mean(slow.slice(0, Math.ceil(gaps.length / 20))), worstGapMs: slow[0], under30Pct: 100 * gaps.filter((g: number) => g > 1000 / 30 + 1).length / gaps.length, ...screen, agent }));
      if (hidden || !screen.sideways || slow[0] > 2000) { failed = true; console.error('Not valid: the phone was locked, turned or left the page'); }
      if (PICTURE) fs.writeFileSync(PICTURE.replace(/(\.\w+)?$/, `-${people}$1`), Buffer.from((await ask('picture')).split(',')[1], 'base64'));
    } finally { end(); }
    await sleep(1500);
  }
} catch (e) { failed = true; console.error(e); }
door.close(); await close();
process.exit(failed ? 1 : 0);
