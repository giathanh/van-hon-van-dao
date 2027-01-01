// After pnpm run build, run node test/appearance-ui.ts with PostgreSQL and Playwright Chromium.
import assert from 'node:assert/strict';
import { APPEARANCE } from '../dist-server/appearance.js';
import { launchChrome } from './chrome.ts';
import { boot } from './helpers.ts';

const game = await boot();
const browser = await launchChrome({ light: true });
try {
  const page = await browser.newPage({ viewport: { width: 812, height: 375 }, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(60_000);
  const url = 'http://127.0.0.1:' + game.port;
  const manifest = await page.request.get(url + '/assets/v4/files.json');
  assert.equal(manifest.status(), 200);
  const listed = new Set<string>(await manifest.json());
  assert.ok(listed.has('char/idle-0.webp'));
  await page.goto(url);
  await page.locator('body.login-ready #guest').tap();
  const note = page.locator('#appearance-note');
  const canvas = page.locator('#preview');
  const turn = page.locator('[data-turn="1"]');
  let count = 0, pictures = 0;
  for (const gender of ['male', 'female']) {
    await page.selectOption('#gender', gender);
    const base = gender === 'male' ? 'char' : 'charf';
    for (const hair of APPEARANCE.hair) for (const face of APPEARANCE.face) for (const robe of APPEARANCE.robe) {
      await page.selectOption('#hero-hair', hair);
      await page.selectOption('#hero-face', face);
      await page.selectOption('#hero-robe', robe);
      const defaults = hair === 'toc-1' && face === 'mat-1' && robe === 'goc';
      const set = defaults ? base : `appearance/${base}/${hair}-${face}-${robe}`;
      const available = listed.has(set + '/idle-0.webp');
      if (available) {
        await note.waitFor({ state: 'hidden' });
        pictures++;
      } else {
        await note.filter({ hasText: 'Chưa có hình cho diện mạo này' }).waitFor();
      }
      for (const direction of ['Trước', 'Phải', 'Sau', 'Trái']) {
        assert.equal(await page.textContent('#herodir'), direction);
        assert.equal(await note.isHidden(), available, set);
        // The placeholder only draws a line of text in the middle. A loaded sprite also fills the lower quarter.
        const feet = await canvas.evaluate((c: HTMLCanvasElement) => {
          const pixels = c.getContext('2d')!.getImageData(0, c.height * 0.75, c.width, c.height / 4);
          return pixels.data.some((channel, i) => i % 4 === 3 && channel > 40);
        });
        assert.equal(feet, available, set + ' ' + direction);
        await turn.tap();
      }
      count++;
    }
  }
  assert.equal(count, 24);
  console.log(count, 'appearances, 4 directions each,', pictures, 'pictures and', count - pictures, 'placeholders');
  await page.fill('#name', 'Dung Mao');
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/auth/character') && r.request().method() === 'POST'),
    page.tap('#create'),
  ]);
  assert.equal(response.status(), 201);
  const result = await game.pool.query('select gender,state from characters where name=$1', ['Dung Mao']);
  assert.equal(result.rowCount, 1);
  assert.equal(result.rows[0].gender, 'nữ');
  assert.deepEqual(result.rows[0].state.appearance, { hair: 'toc-2', face: 'mat-2', robe: 'cham' });
  console.log('Non-default appearance saved in PostgreSQL');
} finally {
  await browser.close();
  await game.close();
}
process.exit(0);
