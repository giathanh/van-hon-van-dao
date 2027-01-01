// Run after pnpm run build, with PostgreSQL and Playwright Chromium installed.
// Spawn on the giver's map to exercise the final approach without replaying every portal.
import assert from 'node:assert/strict';
import { CHAPTERS } from '../dist-server/story.js';
import { NPCS } from '../dist-server/world.js';
import { launchChrome } from './chrome.ts';
import { boot } from './helpers.ts';

const game = await boot();
try {
  const browser = await launchChrome({ light: true });
  try {
    for (const [i, ch] of CHAPTERS.entries()) {
      const chapter = i + 1;
      const npc = NPCS.find(n => n.id === ch.giver)!;
      const hero = await game.player({ map: npc.map, x: npc.x - 140, y: npc.y }, { story: { chapter } });
      const page = await browser.newPage({ viewport: { width: 812, height: 375 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await page.addInitScript(token => localStorage.setItem('cuutieu-token', token), hero.token);
      page.setDefaultTimeout(60_000);
      await page.goto('http://127.0.0.1:' + game.port);
      await page.locator('body.login-ready').waitFor();
      await page.locator('#resume').tap();
      await page.waitForFunction(() => !document.body.classList.contains('login-bg') && document.getElementById('loading')?.hidden);
      const title = page.locator('#viec b');
      await title.filter({ hasText: ch.name }).waitFor();
      assert.equal(await title.textContent(), `Chính tuyến ${chapter}/${CHAPTERS.length}: ${ch.name}`);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      assert.ok(await title.evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth), ch.name);
      await title.tap();
      await page.getByText('Đi tới ' + npc.name, { exact: true }).tap();
      await page.locator('#thoainame').filter({ hasText: npc.name }).waitFor();
      console.log(chapter, ch.name, npc.name);
      await page.close();
    }
  } finally {
    await browser.close();
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await game.close();
}
process.exit(process.exitCode ?? 0);
