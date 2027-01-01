// node test/monster-video.ts after build. Records what monsters look like in the game: their V4 poses, and a boss turning into light.
// Writes the clip and a sheet of stills, taken from the game canvas at the moment each pose is on screen, to OUT (default /tmp/monster-video).
import assert from 'node:assert/strict';
import { mkdirSync, statSync } from 'node:fs';
import { matchMaker } from '@colyseus/core';
import { launchChrome } from './chrome.ts';
import { boot, sleep, waitFor } from './helpers.ts';

/** One pose of one monster as the player saw it. `soles` and `tall` are map pixels: where the lowest drawn row is from the anchor, and the height of the body. */
type Look = { mob: string; file: string; times: number; soles: number; tall: number; still: string };
/** The death of a monster, frame by frame: how solid the body is and how many specks of light are in the air. */
type Fading = { mob: string; ms: number; alpha: number; specks: number; still?: string };
type Seen = { looks: Record<string, Look>; fading: Fading[]; ready: boolean };
const POSES = ['idle', 'run', 'windup', 'attack', 'hurt', 'down'];
const OUT = process.env.OUT || '/tmp/monster-video';
mkdirSync(OUT, { recursive: true });

/** Runs in the page. The scene is not exported, so it is taken when its constructor sets `monsterViews`. */
function watch() {
  const seen: Seen = { looks: {}, fading: [], ready: false };
  Object.assign(window, { seen });
  Object.defineProperty(Object.prototype, 'monsterViews', { configurable: true, set(value) {
    Reflect.deleteProperty(Object.prototype, 'monsterViews');
    this.monsterViews = value;
    follow(this);
  } });
  const follow = (scene: any) => {
    const timer = setInterval(() => {
      if (!scene.sys?.game?.events) return;
      clearInterval(timer); seen.ready = true;
      scene.sys.game.events.on('postrender', () => look(scene));
    }, 50);
  };
  const sizes = new Map<string, { soles: number; tall: number }>();
  /** Rows really drawn in the texture of a pose, in the units of its frame. */
  const measure = (img: any) => {
    const known = sizes.get(img.texture.key); if (known) return known;
    const src: HTMLCanvasElement = img.texture.getSourceImage(), { data } = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
    const drawn = (y: number) => { for (let x = 0; x < src.width; x++) if (data[(y * src.width + x) * 4 + 3] > 40) return true; return false; };
    let top = 0, bottom = src.height;
    while (!drawn(top)) top++;
    while (!drawn(bottom - 1)) bottom--;
    const perRow = img.frame.height / ((1 - img.frame.v1) * src.height);
    const size = { soles: (bottom * perRow - img.originY * img.frame.height) * img.scaleY, tall: (bottom - top) * perRow * img.scaleY };
    sizes.set(img.texture.key, size);
    return size;
  };
  /** A piece of the canvas around a monster. It must be read right after the frame was drawn. */
  const still = (scene: any, v: any, soles: number) => {
    const { game } = scene.sys, cam = scene.cameras.main, side = 320, line = side * 0.6 + soles, piece = document.createElement('canvas');
    piece.width = piece.height = side;
    const ctx = piece.getContext('2d')!;
    ctx.drawImage(game.canvas, (v.c.x - side / 2 - cam.worldView.x) * cam.zoom, (v.c.y - side * 0.6 - cam.worldView.y) * cam.zoom, side * cam.zoom, side * cam.zoom, 0, 0, side, side);
    ctx.fillStyle = '#0ff'; ctx.fillRect(0, line, 26, 1.5); ctx.fillRect(side - 26, line, 26, 1.5); // where the soles of the standing pose are
    return piece.toDataURL('image/jpeg', 0.85);
  };
  const look = (scene: any) => {
    for (const v of scene.monsterViews.values()) {
      const key: string = v.img.texture.key;
      if (!v.c.visible || !key.startsWith('v4/')) continue;
      if (document.getElementById('loading')?.hidden === false) continue;
      const [, mob, file] = key.split('/'), id = mob + '/' + file;
      seen.looks[id] ??= { mob, file, times: 0, ...measure(v.img), still: '' };
      if (++seen.looks[id].times === (file === 'idle' ? 30 : 2)) seen.looks[id].still = still(scene, v, (seen.looks[mob + '/idle'] ?? seen.looks[id]).soles); // the loading screen fades off the first idle frames
      if (!v.dyingAt) continue;
      const ms = Math.round(scene.time.now - v.dyingAt), last = seen.fading.findLast(f => f.mob === mob && f.still);
      seen.fading.push({ mob, ms, alpha: v.img.alpha, specks: scene.animator.specks.size, still: !last || last.ms > ms || ms - last.ms > (mob === 'mob-fox' ? 150 : 230) ? still(scene, v, (seen.looks[mob + '/idle'] ?? seen.looks[id]).soles) : undefined });
    }
  };
}

const game = await boot();
const browser = await launchChrome({ light: true });
try {
  const hero = await game.player({ x: 3500, y: 947, realm: 'Kết Đan', onboarding_step: 6 });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.setDefaultTimeout(60_000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(token => {
    localStorage.setItem('cuutieu-token', token);
    localStorage.setItem('cuutieu-treo-may', JSON.stringify({ strike: false })); // every blow of this clip is a key press
    localStorage.setItem('cuutieu-zoom', 'Gần');
  }, hero.token);
  await page.addInitScript(watch);
  await page.goto('http://127.0.0.1:' + game.port);
  await page.locator('body.login-ready #resume').click();
  await page.waitForFunction(() => !document.body.classList.contains('login-bg') && document.getElementById('loading')?.hidden);
  const [{ roomId }] = await matchMaker.query({ name: 'world' });
  const world: any = matchMaker.getLocalRoomById(roomId);
  const p = world.state.players.values().next().value, mobs = [...world.state.monsters.values()];
  const seen = <T>(read: (seen: Seen) => T) => page.evaluate(`(${read})(window.seen)`) as Promise<T>;
  assert.ok(await seen(s => s.ready), 'the scene of the game was not found');

  const looks: Seen['looks'] = {}, fading: Fading[] = [];
  /** The whole life of one monster: it stands, sees the player, runs up, strikes, is hit and dies. */
  const fight = async (name: string, art: string, map: string, at: { x: number; y: number }) => {
    const mob = mobs.find(m => m.name === name && m.map === map);
    for (const m of mobs) if (m !== mob && m.map === map) m.map = 'elsewhere'; // nobody else walks into the picture
    Object.assign(mob, { ...at, spawnX: at.x, spawnY: at.y, hp: mob.maxHp, alive: true, returning: false });
    Object.assign(p, { map, x: at.x - 360, y: at.y, hp: p.maxHp, mp: p.maxMp, lastCombatAt: 0 });
    world.bossUltReadyAt.set(mob.id, Date.now() + 60_000); // its red zone would cover the other poses
    await sleep(400);
    await page.evaluate(() => { (window as any).seen.fading.length = 0; (window as any).seen.looks = {}; }); // only this monster counts from here on
    await page.waitForFunction(id => (window as any).seen.looks[id], art + '/idle');
    const healing = setInterval(() => { p.hp = p.maxHp; p.mp = p.maxMp; }, 200); // the player has to outlive the scene
    try {
      await sleep(700); // the loading screen fades
      if (!await page.evaluate(() => (window as any).filming)) {
        await page.evaluate(() => { (window as any).filming = true; });
        await page.screencast.start({ path: OUT + '/monsters.webm', size: { width: 960, height: 540 }, fps: 12 });
      }
      await sleep(700);
      await page.keyboard.down('d');
      await waitFor(() => Math.hypot(mob.x - p.x, mob.y - p.y) < 260, name + ' sees the player');
      await page.keyboard.up('d');
      await page.waitForFunction(id => (window as any).seen.looks[id], art + '/attack'); // it ran up and struck by itself
      await sleep(600);
      const blow = async () => {
        const { hp } = mob; await page.keyboard.press('Space');
        await waitFor(() => mob.hp < hp, 'a blow on ' + name);
      };
      // A figure that is striking does not flinch: hit it until it does.
      mob.hp = mob.maxHp = 5000;
      for (let i = 0; i < 12 && !await page.evaluate(id => (window as any).seen.looks[id]?.times > 1, art + '/hurt'); i++) { await blow(); await sleep(620); }
      mob.hp = 1;
      await blow();
      assert.equal(mob.alive, false);
      await sleep(1600);
      const mine = await seen(s => s);
      Object.assign(looks, mine.looks); fading.push(...mine.fading);
    } finally { clearInterval(healing); }
  };
  await fight('Linh Hồ', 'mob-fox', 'village', { x: 3940, y: 947 });
  await fight('Sa Hạt', 'mob4-desert-0', 'battlefield', { x: 1100, y: 480 });
  await page.screencast.stop();
  await world.disconnect(); // saves the player now, so that nothing is being written when the database is dropped

  // The sheet: one row for each monster, every pose around the same line, and below it how the body goes.
  const sheet = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const cell = (src: string, text: string) => `<figure><img src="${src}"><figcaption>${text}</figcaption></figure>`;
  await sheet.setContent(`<style>body{margin:0;background:#111;color:#eee;font:13px sans-serif;display:grid;grid-template-columns:repeat(6,200px)}figure{margin:0;position:relative}img{width:200px;display:block}figcaption{padding:3px}</style>` + ['mob-fox', 'mob4-desert-0'].map(mob => {
    const steps = fading.filter(f => f.mob === mob && f.still);
    return POSES.map(file => looks[`${mob}/${file}`]).map(l => l ? cell(l.still, `${l.mob} ${l.file}`) : '<figure>not seen</figure>').join('')
      + Array.from({ length: 6 }, (_, i) => steps[i]).map(f => f ? cell(f.still!, `death ${f.ms} ms, ${f.specks} specks`) : '<figure></figure>').join('');
  }).join(''));
  await sheet.screenshot({ path: OUT + '/monsters.jpg', type: 'jpeg', quality: 80, fullPage: true });
  await sheet.close();

  for (const { mob, file, times, soles, tall } of Object.values(looks)) console.log(`${mob}/${file}: ${times} frames, soles ${soles.toFixed(1)}, height ${tall.toFixed(1)}`);
  for (const mob of ['mob-fox', 'mob4-desert-0']) {
    const death = fading.filter(f => f.mob === mob), idle = looks[mob + '/idle'];
    console.log(`${mob} death: ${death.length} frames over ${death.at(-1)?.ms} ms, body ${death[0]?.alpha} to ${death.at(-1)?.alpha.toFixed(2)}, up to ${Math.max(...death.map(f => f.specks))} specks`);
    for (const pose of POSES) {
      const look = looks[`${mob}/${pose}`];
      assert.ok(look, `${mob} never showed ${pose}`);
      assert.ok(Math.abs(look.soles - idle.soles) < 1.5, `${mob}/${pose}: the feet jump ${(look.soles - idle.soles).toFixed(1)} px`);
      assert.ok(look.tall < idle.tall * 1.7, `${mob}/${pose} is ${(look.tall / idle.tall).toFixed(1)} times as tall as standing`);
    }
    assert.ok(death.at(-1)!.alpha < 0.3, `${mob} did not fade`);
    assert.ok(Math.max(...death.map(f => f.specks)) >= (mob === 'mob-fox' ? 15 : 40), `${mob} left too few specks of light`);
  }
  assert.deepEqual(errors, []);
  console.log(OUT, Math.round(statSync(OUT + '/monsters.webm').size / 1024), 'KB');
} finally {
  await browser.close();
  await game.close();
}
process.exit(0);
