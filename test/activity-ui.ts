// Run with node test/activity-ui.ts after building the game.
import assert from 'node:assert/strict';
import { launchChrome } from './chrome.ts';
import { boot, waitFor } from './helpers.ts';
import { ACTIVITY_SPOTS } from '../dist-server/activity-spots.js';

const game = await boot();
const browser = await launchChrome({ light: true });
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({ viewport: mobile ? { width: 812, height: 375 } : { width: 1280, height: 720 }, isMobile: mobile, hasTouch: mobile });
    for (const spot of ACTIVITY_SPOTS.filter(s => s.id === 'bank' || s.id === 'west')) {
      const hero = await game.player({ x: spot.x, y: spot.y }, { inventory: {} });
      const page = await context.newPage();
      await page.addInitScript(token => localStorage.setItem('cuutieu-token', token), hero.token);
      await page.goto('http://127.0.0.1:' + game.port);
      await page.locator('#resume').click();
      await page.waitForFunction(() => !document.body.classList.contains('login-bg') && document.getElementById('loading')?.hidden);
      const button = page.locator('#goi');
      await button.waitFor({ state: 'visible', timeout: 8000 });
      assert.match(await button.innerText(), spot.kind === 'fish' ? /Thả câu/i : /Hái Linh Thảo/i);
      const response = page.waitForResponse(r => r.url().endsWith('/extras/gather/' + spot.kind), { timeout: 8000 });
      if (mobile) await button.tap(); else await page.keyboard.press('KeyF');
      assert.equal((await response).status(), 200);
      await waitFor(async () => (await hero.me()).state.inventory[spot.kind === 'fish' ? 'Linh Ngư' : 'Linh Thảo'] > 0, 'item');
      console.log(mobile ? 'tap' : 'F', spot.kind, 'OK');
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
  await game.close();
}
process.exit(0);
