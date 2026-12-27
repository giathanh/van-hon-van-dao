// The living village behind the login form: the map new players start on, seen by a slow camera under drifting mist and rising spirit motes.
// The people, light and weather are those of the game. Phaser is only a type here, so test/lobby.test.mjs loads this file directly.
import type Phaser from 'phaser';
import type { Animator } from './animator';
import type { Actor, WorldLighting } from './lighting';
import type { Ambient } from './motion';
import type { VillageView } from './village-view';
import type { WeatherView } from './weather-view';
import type { WorldTime } from './world-time';
import { FIGURE_SCALE, FOOT, depthAt } from './fx';

type Img = Phaser.GameObjects.Image;
type Host = Phaser.Scene & {
  worldObjects: Phaser.GameObjects.GameObject[]; reducedMotion: MediaQueryList; ambient: Ambient<object, Phaser.Tweens.Tween>; resolvedTex: Map<string, string>;
  animator: Animator; life: VillageView; sky: WeatherView; lighting: WorldLighting; clock: WorldTime; lazyImg(x: number, y: number, key: string): Img;
};

const MAP_W = 1600, MAP_H = 1100, VIEW_H = 800, MAX_W = 1500; // narrower than the map: the camera can still drift on a very wide window
/** The game size with the shape of the window, so the village covers all of it. */
export function lobbySize(windowW: number, windowH: number) {
  const width = VIEW_H * Math.max(1, windowW) / Math.max(1, windowH), k = Math.min(1, MAX_W / width);
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(VIEW_H * k)) };
}
const LAP_MS = 90_000;
const sway = (middle: number, reach: number, view: number, map: number, wave: number) => {
  const most = Math.min(reach, (map - view) / 2), edge = view / 2 + most;
  return Math.min(map - edge, Math.max(edge, middle)) + most * wave;
};
/** What the camera looks at: a slow figure of eight over the square, the old banyan, the bridge and the pond. */
export function lobbyCentre(now: number, viewW: number, viewH: number) {
  const turn = now / LAP_MS * 2 * Math.PI;
  return { x: sway(860, 130, viewW, MAP_W, Math.sin(turn)), y: sway(640, 60, viewH, MAP_H, Math.sin(turn * 2)) };
}

/** Disciples who meditate outdoors at night, when most villagers are in bed: x, feet, look. */
const SITTERS: [number, number, string][] = [[1118, 812, 'charf-down-1'], [610, 706, 'char-down-1'], [905, 1010, 'char-down-1']];
const NOBODY = { x: -999, y: -999 }; // the soft light around our own character has no one to follow

export class LobbyView {
  /** True from the first frame until a room is joined, and again after a logout. */
  on = false;
  private sitters: { img: Img; art: string }[] = [];
  private at = { ms: 0, now: 0 };
  private scene: Host;
  constructor(scene: Host) { this.scene = scene; }

  /** After the village was drawn. Everything goes into `worldObjects`, so it leaves together with the map. */
  enter() {
    const { scene } = this, rnd = (a: number, b: number) => a + Math.random() * (b - a);
    this.at = { ms: 0, now: 0 };
    scene.cameras.main.setRoundPixels(false); // whole pixels make a slow camera stutter; startFollow() turns them on again
    this.sitters = SITTERS.map(([x, feet, art]) => ({ art, img: scene.lazyImg(x, feet - FOOT, art).setScale(FIGURE_SCALE).setDepth(depthAt(feet - FOOT)).setVisible(false) }));
    scene.worldObjects.push(...this.sitters.map(s => s.img));
    for (let i = 0; i < 7; i++) { // banks of mist: the soft round light of lighting.ts, drawn wide; under the light layer (8), so the night darkens them
      const mist = scene.add.image(0, 90 + i * 150, 'light/glow').setDepth(7.8).setDisplaySize(760 + i % 3 * 180, 170 + i % 2 * 60).setTint(0xeaf2ff).setAlpha(0.34);
      scene.worldObjects.push(mist);
      scene.ambient.add({ targets: mist, x: { from: -560, to: MAP_W + 560 }, duration: 80_000 + i * 7000, repeat: -1 }).seek(i * 37_000 % 80_000, 500); // already spread out
    }
    for (let i = 0; i < 40; i++) { // over the light layer, so they glow at night; still ones (reduced motion) stay unseen
      const mote = scene.add.circle(rnd(40, MAP_W - 40), rnd(200, MAP_H), rnd(1.4, 2.8), i % 3 ? 0xffe08a : 0x9ff0d0).setDepth(8.15).setAlpha(0).setBlendMode('ADD');
      const duration = rnd(5000, 9000), delay = rnd(0, 6000);
      scene.worldObjects.push(mote);
      scene.ambient.add({ targets: mote, x: mote.x + rnd(-40, 40), y: mote.y - rnd(90, 160), duration, delay, repeat: -1 });
      scene.ambient.add({ targets: mote, alpha: 0.75, duration: duration / 2, delay, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
  }
  update(now: number, dt: number) {
    const { scene } = this, calm = scene.reducedMotion.matches, cam = scene.cameras.main;
    if (!calm || !this.at.ms) this.at = { ms: scene.clock.now(), now }; // with reduced motion everybody stays where they were
    const { at } = this, to = lobbyCentre(at.now, cam.width, cam.height);
    cam.centerOn(to.x, to.y);
    scene.animator.tick(now);
    scene.life.update(at.ms, at.now, dt, '');
    scene.sky.update(now, calm ? 0 : dt);
    const actors = new Map<object, Actor>(), night = scene.lighting.now.lamp;
    for (const { img, art } of this.sitters) {
      scene.animator.play(img, art, 'sit', at.now);
      img.setAlpha(night).setVisible(night > 0.02);
      actors.set(img, { body: img, x: img.x, feet: img.y + FOOT, visible: night > 0.5 });
    }
    scene.life.addActors(actors); scene.lighting.follow(actors, NOBODY);
    if (scene.resolvedTex.has('village/ground') && scene.resolvedTex.has('village/building3-1')) document.body.classList.add('canh-song'); // hud.css fades the plain colour out
  }
}
