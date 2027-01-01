// After pnpm run build, run node test/field-ui.ts with PostgreSQL and Playwright Chromium.
// One browser per turn and nine scripted SDK clients. Only the world clock is advanced.
import assert from 'node:assert/strict';
import { Client } from '@colyseus/sdk';
import { worldClock } from '../dist-server/clock.js';
import { launchChrome } from './chrome.ts';
import { boot, waitFor } from './helpers.ts';

let start = Date.parse('2027-01-01T21:00:00+07:00');
let now = start - 60_000;
worldClock.now = () => now;
const game = await boot();
const browser = await launchChrome({ light: true });
const bots: { leave(): Promise<unknown> }[] = [];
try {
  for (const mobile of [false, true]) {
    now = start - 60_000;
    for (let i = 0; i < 9; i++) {
      const { token } = await game.player();
      const room = await new Client(game.ws).joinOrCreate('world', { token });
      room.onMessage('*', () => {});
      room.send('battlefield', true);
      bots.push(room);
    }
    const hero = await game.player();
    const page = await browser.newPage({
      viewport: mobile ? { width: 812, height: 375 } : { width: 1280, height: 720 },
      isMobile: mobile, hasTouch: mobile,
    });
    page.setDefaultTimeout(90_000);
    await page.addInitScript(token => localStorage.setItem('cuutieu-token', token), hero.token);
    await page.goto('http://127.0.0.1:' + game.port);
    await page.locator('body.login-ready').waitFor();
    const resume = page.locator('#resume');
    if (mobile) await resume.tap(); else await resume.click();
    await page.waitForFunction(() => !document.body.classList.contains('login-bg') && document.getElementById('loading')?.hidden);
    const bar = page.getByRole('button', { name: /Huyết Sa · 21 giờ/ });
    const count = bots.length;
    for (const joining of [true, false, true]) {
      await bar.filter({ hasText: (joining ? count : count + 1) + ' người' }).waitFor();
      assert.match(await bar.innerText(), joining ? /\nGhi danh/ : /Hủy ghi danh/);
      if (mobile) await bar.tap(); else await bar.click();
    }
    await bar.filter({ hasText: 'Hủy ghi danh' }).waitFor();
    console.log(mobile ? 'touch' : 'mouse', 'join, withdraw, rejoin OK');
    now = start;
    const status = page.getByRole('button', { name: /Kiếm Các 0 – 0 Đao Môn · 15:00/ });
    await status.waitFor();
    assert.ok(await status.isDisabled());
    assert.match(await status.innerText(), /Bạn ở (Kiếm Các|Đao Môn) · Hạ địch/);
    const rect = await status.boundingBox();
    const size = page.viewportSize()!;
    assert.ok(rect && rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= size.width && rect.y + rect.height <= size.height);
    console.log(size.width, await status.innerText());
    now = start + 900_000;
    await page.getByRole('button', { name: /Kiếm Các .* Đao Môn ·/ }).waitFor({ state: 'hidden' });
    await waitFor(async () => (await hero.me()).state.battlefield?.draws === 1, 'draw saved', 90_000);
    console.log('scoreboard hidden and draw saved');
    await page.close();
    await Promise.all(bots.splice(0).map(room => room.leave()));
    start += 86_400_000;
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await Promise.all(bots.map(room => room.leave()));
  await game.close();
}
process.exit(process.exitCode ?? 0);
