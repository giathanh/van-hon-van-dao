// Run with node test/party-video.ts. A browser and an SDK client play on a disposable server.
import assert from 'node:assert/strict';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { launchChrome } from './chrome.ts';
import { boot, sleep, waitFor } from './helpers.ts';

const game = await boot();
const browser = await launchChrome({ light: true });
try {
  const caster = await game.player({ weapon: 'Bút' }), ally = await game.player();
  const { data: { party } } = await caster.post('/api/social/party/create');
  assert.equal((await caster.post('/api/social/party/invite', { name: ally.name })).status, 200);
  assert.equal((await ally.post('/api/social/party/join', { id: party.id })).status, 200);
  const room = await new Client(game.ws).joinOrCreate('world', { token: caster.token });
  room.onMessage('*', () => {});
  const world: any = matchMaker.getLocalRoomById(room.roomId);
  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, recordVideo: { dir: '/tmp/party-video', size: { width: 960, height: 540 } } });
  const page = await context.newPage();
  await page.addInitScript(token => localStorage.setItem('cuutieu-token', token), ally.token);
  await page.goto('http://127.0.0.1:' + game.port);
  await page.locator('#resume').click();
  await page.waitForFunction(() => !document.body.classList.contains('login-bg') && document.getElementById('loading')?.hidden);
  const a = world.state.players.get(room.sessionId);
  const b = [...world.state.players.values()].find(p => p.name === ally.name);
  a.x = b.x - 85;
  b.hp = 40; b.lastCombatAt = Date.now() + 15000;
  await sleep(1000);
  room.send('skill', 'e');
  await waitFor(() => b.brushHealUntil > 0, 'Hưu Môn');
  assert.ok(b.hp > 40);
  await sleep(5200);
  a.weapon = 'Thương';
  room.send('skill', 'e');
  const shield = page.getByText(/Khiên đội.*giây/).first();
  await shield.waitFor({ state: 'visible', timeout: 3500 });
  console.log(await shield.innerText());
  await shield.waitFor({ state: 'hidden', timeout: 5500 });
  await sleep(500);
  await room.leave();
  await context.close();
  console.log(await page.video()?.path());
} finally {
  await browser.close();
  await game.close();
}
process.exit(0);
