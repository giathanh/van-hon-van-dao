// node test/control-video.ts after build. Only synthetic accounts in a disposable test database.
import assert from 'node:assert/strict';
import { matchMaker } from '@colyseus/core';
import { launchChrome } from './chrome.ts';
import { boot, sleep, waitFor } from './helpers.ts';
import { SKILLS, strikeEffect } from '../dist-server/rules.js';

const game = await boot();
const browser = await launchChrome({ light: true });
try {
  const hero = await game.player({ x: 760, y: 817, weapon: 'Quyền', realm: 'Ngưng Hồn', layer: 5 });
  const context = await browser.newContext({ viewport: { width: 1024, height: 576 }, recordVideo: { dir: '/tmp/control-video', size: { width: 1024, height: 576 } } });
  const page = await context.newPage();
  await page.addInitScript(token => localStorage.setItem('cuutieu-token', token), hero.token);
  page.on('pageerror', e => console.error(e.message));
  await page.goto('http://127.0.0.1:' + game.port);
  await page.locator('#resume').click();
  await page.waitForFunction(() => !document.body.classList.contains('login-bg') && document.getElementById('loading')?.hidden);
  const [{ roomId }] = await matchMaker.query({ name: 'world' });
  const world: any = matchMaker.getLocalRoomById(roomId);
  const p = world.state.players.values().next().value;
  const mob = world.state.monsters.get('mob-0');
  await sleep(1200);
  for (const [weapon, skill] of [['Quyền','q'], ['Thương','w'], ['Quyền','w'], ['Bút','q'], ['Đao','r']]) {
    Object.assign(p, { weapon, x: 750, y: 817, hp: p.maxHp - 60, mp: p.maxMp, lastCombatAt: Date.now() });
    Object.assign(mob, { x: 619, y: 817, hp: 5000, maxHp: 5000, alive: true, returning: false });
    mob.clearControl();
    await sleep(750);
    const before = p.hp;
    await page.locator('#chieu [data-do="' + skill + '"]').click({ timeout: 5000 });
    await waitFor(() => mob.hp < 5000, weapon + skill);
    const effect = strikeEffect(weapon, skill);
    console.log(SKILLS[weapon][skill], mob.status, p.hp - before);
    if (effect === 'drain') assert.ok(p.hp > before);
    else assert.ok(mob.status);
    await sleep(2350);
  }
  await context.close();
  console.log(await page.video()?.path());
} finally {
  await browser.close();
  await game.close();
}
process.exit(0);
