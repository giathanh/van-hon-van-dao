// Run after build with node test/ui-shots.ts --scene test/skill-tooltips.ts --rich
import type { Scene } from './ui-shots.ts';
import { SKILLS } from '../dist-server/rules.js';
import { sleep } from './helpers.ts';

const tooltips: Scene = async ({ me, room, run, shot, problem }) => {
  me.realm = 'Thiên Tượng';
  for (const weapon of Object.keys(SKILLS)) {
    me.weapon = weapon;
    await sleep(550);
    const clipped: string[] = await run(`(() => {
      const tip = document.getElementById('giai'), failures = [];
      for (const button of document.querySelectorAll('#chieu .bai')) {
        if (!button.getBoundingClientRect().width) continue;
        button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
        const rect = tip.getBoundingClientRect();
        const guide = document.getElementById('onboarding');
        const covered = guide.checkVisibility() && Number(getComputedStyle(guide).zIndex) >= Number(getComputedStyle(tip).zIndex)
          && guide.getBoundingClientRect().bottom > rect.top;
        if (covered || !rect.height || rect.top < 0 || rect.left < 0 || rect.right > innerWidth || rect.bottom > innerHeight || tip.scrollWidth > tip.clientWidth)
          failures.push(button.dataset.do);
      }
      return failures;
    })()`);
    if (clipped.length) problem(weapon + ' tooltips clipped: ' + clipped.join(', '));
    if (weapon === 'Kiếm' || weapon === 'Trượng') {
      const action = weapon === 'Kiếm' ? 'e' : 'r';
      await run(`document.querySelector('#chieu [data-do="${action}"]').dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))`);
      await shot('skill-' + action);
    }
  }
  await run("document.getElementById('chieu').dispatchEvent(new PointerEvent('pointerleave'))");
  const id = room.clients.find((c: { sessionId: string }) => room.state.players.get(c.sessionId) === me);
  id.send('duel', { phase: 'fight', ms: 50_000, foe: 'Test', foeId: 'opponent' });
  await sleep(500);
  const aligned = await run(`(() => {
    const [a, b] = [...document.querySelectorAll('#dau .dau-mau')].map(el => el.getBoundingClientRect());
    return a.width > 0 && a.top === b.top && document.getElementById('dau').offsetHeight < 60;
  })()`);
  if (!aligned) problem('Duel health bars must be compact and level');
  await shot('duel');
};
export default tooltips;
