// node test/party-video.ts after build. Two independent browser sessions, both automated.
import assert from 'node:assert/strict';
import { matchMaker } from '@colyseus/core';
import { launchChrome } from './chrome.ts';
import { boot, sleep, waitFor } from './helpers.ts';

const game = await boot();
const browser = await launchChrome({ light: true });
async function login(token: string, record = false) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 },
    recordVideo: record ? { dir: '/tmp/party-video', size: { width: 960, height: 540 } } : undefined });
  page.setDefaultTimeout(90000);
  // Limit rendering work while two WebGL contexts and the video encoder share one machine.
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => frame(time => setTimeout(() => callback(time), 50));
  });
  await page.addInitScript(value => localStorage.setItem('cuutieu-token', value), token);
  await page.goto('http://127.0.0.1:' + game.port);
  await page.locator('body.login-ready #resume').click();
  await page.waitForFunction(() => !document.body.classList.contains('login-bg') && document.getElementById('loading')?.hidden);
  return page;
}

try {
  for (const weapon of ['Bút', 'Thương']) {
    const caster = await game.player({ weapon }), ally = await game.player();
    const { data: { party } } = await caster.post('/api/social/party/create');
    assert.equal((await caster.post('/api/social/party/invite', { name: ally.name })).status, 200);
    assert.equal((await ally.post('/api/social/party/join', { id: party.id })).status, 200);
    const target = await login(ally.token, true), source = await login(caster.token);
    const [{ roomId }] = await matchMaker.query({ name: 'world' });
    const world: any = matchMaker.getLocalRoomById(roomId);
    const players = [...world.state.players.values()];
    const a = players.find(p => p.name === caster.name), b = players.find(p => p.name === ally.name);
    assert.equal(a.weapon, weapon);
    a.x = b.x - 85;
    a.y = b.y;
    b.hp = 40; b.lastCombatAt = Date.now() + 30000;
    await sleep(1000);
    await source.keyboard.press('3');
    if (weapon === 'Bút') {
      await waitFor(() => b.brushHealUntil > 0, 'Hưu Môn');
      assert.equal(b.hp, 40 + Math.round(b.maxHp * 0.08));
      console.log(weapon, 'HP', b.hp);
      await sleep(1500);
    } else {
      await waitFor(() => b.partyGuard, 'Thiết Bích Trận');
      assert.equal(b.partyGuard.pct, 15);
      const shield = target.getByText(/Khiên đội.*giây/).first();
      await shield.waitFor({ state: 'visible', timeout: 3500 });
      console.log(weapon, await shield.innerText());
      await shield.waitFor({ state: 'hidden', timeout: 5500 });
    }
    for (const page of [source, target]) {
      await page.context().close();
      if (page === target) console.log(weapon, 'ally', await page.video()?.path());
    }
  }
} finally {
  await browser.close();
  await game.close();
}
process.exit(0);
