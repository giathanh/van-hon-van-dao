// After pnpm run build: node test/field-video.ts (VIDEO_DIR changes where the raw recording goes).
// The clip attached to the pull request is the part printed at the end: ffmpeg -ss <from> -i <recording> -t <length> -c:v libvpx-vp9 -b:v 0 -crf 40 field.webm
// One Huyết Sa match between two automated Chromium sessions on opposite sides, with eight idle SDK clients to reach five a side.
// Staged on the server: the world clock, where the two stand before the match and the health of the one who falls.
// Signing up, walking and striking are mouse and keys.
import assert from 'node:assert/strict';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import type { Page } from 'playwright-core';
import { CAMPS, FIELD, POINT, RADIUS, SIDES, distance } from '../dist-server/battlefield.js';
import { worldClock } from '../dist-server/clock.js';
import { launchChrome } from './chrome.ts';
import { boot, sleep, waitFor } from './helpers.ts';

const size = { width: 960, height: 540 };
const start = Date.parse('2027-01-01T21:00:00+07:00'), end = start + 900_000;
let from = start - 180_000, since = Date.now();
worldClock.now = () => from + Date.now() - since; // runs in real time, so five seconds of respawn are five real seconds
const jump = (to: number) => { from = to; since = Date.now(); };

const game = await boot();
const browser = await launchChrome({ light: true });
const bots: { leave(): Promise<unknown> }[] = [];
const errors: string[] = [];

async function login(token: string, record = false) {
  const openedAt = Date.now();
  const page = await browser.newPage({ viewport: size,
    recordVideo: record ? { dir: process.env.VIDEO_DIR || '/tmp/field-video', size } : undefined });
  page.setDefaultTimeout(30_000);
  page.on('pageerror', e => errors.push(e.message));
  // Limit rendering work while two WebGL contexts and the video encoder share one machine.
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => frame(time => setTimeout(() => callback(time), 40));
  });
  await page.addInitScript(value => localStorage.setItem('cuutieu-token', value), token);
  await page.goto('http://127.0.0.1:' + game.port);
  await page.locator('body.login-ready #resume').click();
  await page.waitForFunction(() => !document.body.classList.contains('login-bg') && document.getElementById('loading')?.hidden);
  return { page, openedAt };
}
const board = (page: Page) => page.getByRole('button', { name: /Kiếm Các \d+ – \d+ Đao Môn/ });
async function signUp(page: Page) {
  await page.getByRole('button', { name: /Huyết Sa · 21 giờ.*người\s+Ghi danh/ }).click();
  await page.getByRole('button', { name: /Huyết Sa · 21 giờ.*Hủy ghi danh/ }).waitFor();
}

try {
  // Signing up first and last puts the two on opposite sides: splitSides keeps the order of single players.
  const heroes = [await game.player({ weapon: 'Kiếm' }), await game.player({ weapon: 'Đao' })];
  const { page: killer } = await login(heroes[0].token), { page: victim, openedAt } = await login(heroes[1].token, true);
  const [{ roomId }] = await matchMaker.query({ name: 'world' });
  const world: any = matchMaker.getLocalRoomById(roomId);
  const everyone = () => [...world.state.players.values()] as any[];
  const [a, b] = heroes.map(h => everyone().find(p => p.name === h.name));
  a.x -= 90;
  b.x += 90;
  for (const page of [killer, victim]) await page.getByRole('button', { name: 'Bỏ qua' }).click(); // the tutorial covers the middle of the field
  await sleep(1500);

  const clipFrom = Date.now();
  await signUp(killer);
  const marching: (() => void)[] = [];
  for (let i = 0; i < 8; i++) {
    const room = await new Client(game.ws).joinOrCreate<any>('world', { token: (await game.player()).token });
    room.onMessage('*', () => {});
    room.send('battlefield', true);
    bots.push(room);
    marching.push(() => { // a few steps, so that the bots do not stand on top of each other
      const p = world.state.players.get(room.sessionId), camp = CAMPS[SIDES.indexOf(p.banner)], row = i % 4;
      room.send('move', { x: camp.x + (row % 2 ? 45 : -45), y: camp.y - 80 + row * 53 });
    });
  }
  await signUp(victim);
  await waitFor(() => world.signups.size === 10, 'ten signed up');
  const homes = new Map(everyone().map(p => [p.name, [p.map, p.x, p.y, p.maxHp]]));
  jump(start - 3000);

  // Entering: both are on the field, on opposite sides, and the page names the side in words.
  await Promise.all([killer, victim].map(page => board(page).waitFor()));
  assert.ok(everyone().every(p => p.map === FIELD));
  const sides = [a, b].map(p => SIDES.indexOf(p.banner)), [mine, theirs] = sides;
  assert.deepEqual([...sides].sort(), [0, 1]);
  for (const side of [0, 1]) assert.equal(everyone().filter(p => p.banner === SIDES[side]).length, 5);
  for (const [i, page] of [killer, victim].entries()) assert.match(await board(page).innerText(), new RegExp(`\\nBạn ở ${SIDES[sides[i]]} · `));
  console.log('entered:', (await board(victim).innerText()).replace('\n', ' | '));
  for (let i = 0; i < 10; i++) { marching.forEach(step => step()); await sleep(60); }

  // Walking: the killer with the D key, the other with clicks on the ground (they go round the obstacles) and then the A key.
  // The killer stops outside the point, so only a kill can give that side points.
  const hold = async (page: Page, key: string, there: () => boolean) => {
    await page.keyboard.down(key);
    await waitFor(there, 'walked by key', 20_000);
    await page.keyboard.up(key);
  };
  const leaveCamp = async (until: number) => {
    await waitFor(async () => {
      if (b.x <= 1040) return true;
      await victim.mouse.click(300, size.height / 2);
      await sleep(150);
    }, 'walked by mouse', 20_000);
    await hold(victim, 'a', () => b.x <= until);
  };
  assert.equal(mine, 0, 'the killer starts on the left');
  assert.ok(distance(a, CAMPS[mine]) < RADIUS && distance(b, CAMPS[theirs]) < RADIUS);
  await Promise.all([hold(killer, 'd', () => a.x >= POINT.x - RADIUS - 70), leaveCamp(POINT.x - 20)]);
  await sleep(700);
  console.log('met at', Math.round(a.x), Math.round(b.x));
  assert.ok(distance(a, b) < 190 && distance(a, POINT) > RADIUS);

  // Fighting: both strike with Space and 1 until one falls. The health is staged, or 8,000 would take half a minute.
  b.hp = 1000;
  assert.equal(world.fieldScore[mine], 0);
  const fallen = waitFor(() => b.hp <= 0, 'one is down', 30_000);
  let over = false;
  const strike = async (page: Page) => {
    for (let i = 0; !over; i++) await page.keyboard.press(i % 4 === 3 ? '1' : 'Space', { delay: 60 }).then(() => sleep(440));
  };
  const blows = Promise.all([killer, victim].map(strike));
  try { await fallen; } finally { over = true; }
  const downAt = worldClock.now();
  assert.equal(world.fieldScore[mine], 5);
  assert.ok(a.hp > 0 && a.hp < 8000, 'the other one struck back');
  await blows;
  console.log('down: killer HP', a.hp, 'score', world.fieldScore.join('–'));
  await Promise.all([killer, victim].map(page => board(page).filter({ hasText: /Kiếm Các 5 – / }).waitFor()));
  await board(victim).filter({ hasText: /Hồi sinh sau [1-5]s/ }).waitFor();
  console.log('fallen player sees:', (await board(victim).innerText()).replace('\n', ' | '));
  assert.ok(!/Hồi sinh/.test(await board(killer).innerText()));

  // Respawning: no earlier than five seconds, at most one server tick late, at full health in the camp of that side.
  await waitFor(() => b.hp > 0, 'respawn', 8000);
  const wait = worldClock.now() - downAt;
  assert.ok(wait > 4900 && wait < 6300, 'respawn took ' + wait);
  assert.deepEqual([b.hp, b.x, b.y], [8000, CAMPS[theirs].x, CAMPS[theirs].y]);
  await board(victim).filter({ hasText: 'Hạ địch +5' }).waitFor();
  console.log('respawned after', wait, 'ms');
  await sleep(1000);

  // The killer takes the point, which pays one point every five seconds. Then the other comes back and contests it: after the jump
  // of the clock every tick would pay a side that holds it alone.
  await hold(killer, 'd', () => a.x >= POINT.x - 40);
  await waitFor(() => world.fieldScore[mine] > 5, 'the point pays', 7000);
  await leaveCamp(POINT.x + 60);
  assert.ok([a, b].every(p => distance(p, POINT) < RADIUS));

  // The end: the last seconds run down, then everybody is back where they stood and the scoreboard is gone.
  jump(end - 4000);
  await board(victim).filter({ hasText: /· 0:0[1-3]/ }).waitFor();
  const score = world.fieldScore.join(' – ');
  for (const page of [killer, victim]) assert.ok((await board(page).innerText()).includes(`Kiếm Các ${score} Đao Môn`));
  await Promise.all([killer, victim].map(page => board(page).waitFor({ state: 'hidden' })));
  assert.equal(everyone().length, 10);
  for (const p of everyone()) assert.deepEqual([p.map, p.x, p.y, p.maxHp, p.banner], [...homes.get(p.name)!, '']);
  const result = `Huyết Sa ${score.replaceAll(' ', '')} · ${SIDES[mine]} thắng`;
  for (const page of [killer, victim]) await page.getByText(result).first().waitFor();
  const records = await Promise.all(heroes.map(h => waitFor(async () => (await h.me()).state.battlefield, 'record')));
  assert.deepEqual(records.map(r => [r.wins, r.losses, !!r.medal]), [[1, 0, true], [0, 1, false]]);
  console.log('ended:', result);
  await sleep(3000);
  const clipTo = Date.now();
  // Still there: a late packet of a page must not have pushed anybody.
  for (const p of everyone()) assert.deepEqual([p.map, p.x, p.y], homes.get(p.name)!.slice(0, 3));
  assert.deepEqual(errors, []);
  await victim.context().close();
  console.log('recording:', await victim.video()?.path(), 'clip from', (clipFrom - openedAt) / 1000, 's, length', (clipTo - clipFrom) / 1000, 's');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await Promise.all(bots.map(room => room.leave()));
  await game.close();
}
process.exit(process.exitCode ?? 0);
