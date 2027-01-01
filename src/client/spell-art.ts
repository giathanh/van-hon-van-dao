import type Phaser from 'phaser';
import { SPELL_FRAMES } from './fx';
import { CONTACT, frameMs, gatherMs, type Spot } from './skill-frames';
import type { Shade } from './skill-smoke';

type Img = Phaser.GameObjects.Image;
/** `calm`: the system asks for less motion, so one frame stands for all eight. `sparks`: how many lights twinkle around the art. */
export type SpellLook = { calm: boolean; sparks: number; colour: number };
/** A cast that is gathering. `strike()` belongs to the moment of contact and returns the image. */
export type Spell = { strike(): Img };

/** Plays the eight frames of a skill once, contact on `strike()`, which is due in `lead` ms. The drawing breaks up by itself, so nothing here fades, grows or tints it. `shade`: the smoke and the light that go with it, gone at the same moment. `put`: takes the image to its layer. */
export function playSpell(scene: Phaser.Scene, keys: string[], texture: (key: string) => string | undefined, skill: string, spot: Spot, lead: number, look: SpellLook, warned: () => boolean, shade?: Shade, put?: (img: Img) => void): Spell {
  const step = frameMs(skill), gather = gatherMs(skill, lead);
  const img = scene.add.image(spot.x, spot.y, texture(keys[0])!).setOrigin(0.5, spot.originY).setScale(spot.scale).setFlipX(spot.flip).setDepth(spot.depth).setVisible(false);
  put?.(img);
  const end = () => { img.destroy(); shade?.end(); };
  /** False once the image is gone: its atlas leaves with the map. */
  const show = (i: number) => {
    const key = texture(keys[i]);
    if (!img.active || !key) { end(); return false; }
    img.setTexture(key).setVisible(true);
    if (skill !== 'normal') img.setDepth(warned() ? 2.35 : spot.depth); // under the red zone of a boss
    shade?.show(key, img.depth);
    return true;
  };
  /** Frames `from` to `to`, one after another; `then` when the last has had its time. */
  const run = (from: number, to: number, ms: number, delay = 0, then?: () => void) => {
    const tween: Phaser.Tweens.Tween = scene.tweens.addCounter({ from: 0, to: 1, duration: ms, delay,
      onUpdate: () => { if (!show(Math.min(to - 1, from + Math.floor(tween.progress * (to - from))))) tween.stop(); }, onComplete: then });
    return tween;
  };
  const wait = look.calm ? undefined : run(0, CONTACT, Math.max(1, gather - 17), lead - gather); // done one screen frame early, so frame 3 is seen even when the blow is early
  return { strike() {
    wait?.stop();
    if (!show(CONTACT)) return img;
    const left = (SPELL_FRAMES - CONTACT) * step;
    if (look.calm) scene.time.delayedCall(left, end);
    else {
      run(CONTACT, SPELL_FRAMES, left, 0, end);
      twinkle(scene, img, look, left);
    }
    return img;
  } };
}

/** Small lights around the art, each on and off in its own time, all gone with the last frame. */
function twinkle(scene: Phaser.Scene, img: Img, { sparks, colour }: SpellLook, ms: number) {
  const { x, y } = img.getCenter();
  for (let i = 0; i < sparks; i++) {
    const a = (i + Math.random()) / sparks * Math.PI * 2, r = (0.22 + Math.random() * 0.16) * img.displayWidth, half = ms * (0.12 + Math.random() * 0.1);
    const light = scene.add.star(x + Math.cos(a) * r, y + Math.sin(a) * r, 4, 1.2, 5, colour).setDepth(img.depth + 0.0001).setAlpha(0);
    scene.tweens.add({ targets: light, alpha: 1, duration: half, yoyo: true, delay: Math.random() * (ms - half * 2), onComplete: () => light.destroy() });
  }
}
