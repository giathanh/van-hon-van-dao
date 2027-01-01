// Draws the tribulation scene of tribulation.ts around the player, from art the skills already use.
import type Phaser from 'phaser';
import { FOOT, depthAt } from './fx';
import type { Pose } from './poses';
import { holdOf, tribulationPlan, type Held, type TribulationPlan } from './tribulation';

/** What the server answered, or undefined when it refused. */
export type TribulationAnswer = Promise<{ success: boolean; realm: string } | undefined>;
/** Detail of the `cuutieu-tribulation` event: the listener sets `shown`, which resolves once the result may be told. */
export type TribulationAsk = { answer: TribulationAnswer; shown?: Promise<void> };

export type TribulationHost = {
  /** Our saved numbers as the room has them, if we are in the room. */
  me(): Held | undefined;
  /** Where the scene stands: our figure, or undefined when dead or gone. */
  anchor(): { x: number; y: number } | undefined;
  lean(): boolean;
  calm(): boolean;
  /** A boss warning is on the map: nothing may cover or wash out its red zone. */
  warned(): boolean;
  img(x: number, y: number, key: string): Phaser.GameObjects.Image;
  pose(pose: Pose, ms: number): void;
  motes(x: number, y: number, count: number, colours: number[]): void;
  /** The scene begins: close what covers it. */
  open(): void;
  /** The HUD may show the new numbers now. */
  release(): void;
};

const VIOLET = 0x9a6cf5, PALE = 0xf0e4ff, GOLD = 0xffd56a, CREAM = 0xfff6cf, ASH = 0xd6ccd8, BLOOD = 0xff5a48;
const CLOUDS = [[-92, -176, 150, 52], [-30, -196, 170, 66], [48, -188, 160, 60], [98, -170, 130, 48], [4, -168, 190, 46]];
const clamp = (x: number) => Math.max(0, Math.min(1, x));

export class TribulationFx {
  private scene: Phaser.Scene; private host: TribulationHost;
  private held?: Held; private stopScene?: () => void; private session = 0;
  constructor(scene: Phaser.Scene, host: TribulationHost) { this.scene = scene; this.host = host; }

  /** What the HUD keeps showing until the result is revealed. */
  get hold() { return this.held; }

  async run(answer: TribulationAnswer): Promise<void> {
    this.stop();
    const session = this.session, me = this.host.me();
    this.held = me && holdOf(me); // before the answer: the room hears of the new realm first
    const data = await answer;
    if (session !== this.session) return;
    if (!data || !this.host.anchor()) { this.release(); return; }
    this.host.open();
    await this.play(tribulationPlan(data.success, this.host.lean(), this.host.calm()), data.realm);
  }

  /** Lightning of the live challenge, including a still flash when the device asks for reduced motion. */
  bolt(x: number, y: number) {
    const art = this.host.img(x, y, 'chieu/bolt').setOrigin(0.5, 1).setDepth(14).setTint(0xf0e4ff, 0xf0e4ff, 0x9a6cf5, 0x9a6cf5).setAlpha(0.9);
    this.scene.time.delayedCall(this.host.calm() ? 280 : 220, () => art.destroy());
  }

  /** Ends the scene at once and leaves nothing behind: another map, death, or a new tribulation. */
  stop() { this.stopScene?.(); this.release(); }
  /** Logged out: the result belongs to nobody now, so it is never told. */
  forget() { this.session++; this.stop(); }

  private release() {
    if (!this.held) return;
    this.held = undefined; this.host.release();
  }

  private play(plan: TribulationPlan, realm: string): Promise<void> {
    const { scene, host, session } = this, { success, strikes, revealAt, totalMs } = plan, calm = !plan.shake;
    type Part = Phaser.GameObjects.GameObject & { setPosition(x: number, y: number): unknown; setAlpha(a: number): unknown };
    const parts: Part[] = [];
    const keep = <T extends Part>(o: T) => { parts.push(o); return o; };

    // Ground: below the red zone of a boss (2.4 and up).
    const shade = keep(scene.add.ellipse(0, 0, 360, 180, 0x140c2a).setDepth(2.2).setAlpha(0));
    const seal = keep(host.img(0, 0, 'chieu/sigil').setDepth(2.31).setAlpha(0).setTint(VIOLET));
    const ring = keep(host.img(0, 0, 'chieu/ring').setDepth(2.32).setAlpha(0).setTint(PALE)); // the formation itself
    const clouds = calm ? [] : CLOUDS.map(([, , w, h]) => keep(scene.add.ellipse(0, 0, w, h, 0x221a38).setDepth(13).setAlpha(0)));
    const bolts = strikes.map(() => keep(host.img(0, 0, 'chieu/bolt').setOrigin(0.1, 1).setDepth(14).setTint(PALE, PALE, VIOLET, VIOLET).setAlpha(0)));
    const cores = strikes.map((_, i) => keep(jagged(scene, i)));
    const flash = plan.flash ? keep(scene.add.rectangle(0, 0, 3200, 1600, 0xe8dcff).setDepth(26.9).setAlpha(0).setScrollFactor(0)) : undefined;

    let next = 0, revealed = false, done: () => void;
    let halves: Phaser.GameObjects.Image[] = [], pillar: Phaser.GameObjects.Image | undefined, halo: Phaser.GameObjects.Image | undefined, title: Phaser.GameObjects.Text[] = [];
    const shown = new Promise<void>(resolve => { done = resolve; });
    const start = performance.now();

    const reveal = () => {
      revealed = true;
      const at = host.anchor()!;
      if (success) {
        pillar = keep(host.img(0, 0, 'chieu/sigil').setDepth(depthAt(at.y) - 0.0002).setTint(CREAM, CREAM, GOLD, GOLD).setAlpha(0));
        halo = keep(host.img(0, 0, 'chieu/halo').setDepth(depthAt(at.y) - 0.0003).setTint(GOLD).setAlpha(0));
        seal.setTint(GOLD); ring.setTint(CREAM);
        host.motes(at.x, at.y + 10, plan.motes, [GOLD, CREAM, 0xffffff]);
        host.pose('cast', totalMs - revealAt);
      } else {
        // The formation breaks in two: each half is the same art, cut down the middle.
        halves = [0, 1].map(side => {
          return keep(host.img(0, 0, 'chieu/ring').setDepth(2.33).setTint(side ? ASH : BLOOD));
        });
        seal.setAlpha(0);
        host.motes(at.x, at.y + 30, Math.ceil(plan.motes / 3), [ASH, BLOOD]);
        host.pose('kneel', totalMs - revealAt);
      }
      const style = { fontFamily: '"Alegreya Sans"', fontStyle: '700', stroke: success ? '#5a3a08' : '#2a1618', strokeThickness: 6 };
      title = [
        keep(scene.add.text(0, 0, success ? 'Đột phá!' : 'Độ kiếp thất bại', { ...style, fontSize: '22px', color: success ? '#ffe9a8' : '#d9b8b4' }).setOrigin(0.5).setDepth(20)),
        ...(success ? [keep(scene.add.text(0, 0, realm, { ...style, fontSize: '36px', color: '#ffd56a' }).setOrigin(0.5).setDepth(20))] : []),
      ];
      this.release();
      done();
    };

    const frame = () => {
      const at = host.anchor(), t = performance.now() - start;
      if (!at || !seal.scene || t >= totalMs) { stop(); return; }
      if (!revealed && t >= revealAt) reveal();
      const foot = at.y + FOOT, warned = host.warned();
      const fade = clamp((totalMs - t) / 350), gather = clamp(t / 450) * fade, after = clamp((t - revealAt) / 280);

      shade.setPosition(at.x, foot); shade.setAlpha((warned ? 0.15 : 0.45) * gather * (success && revealed ? 1 - after : 1));
      const size = 200 + (success ? after * 50 : 0), turn = calm ? 0 : t * 0.06, broken = !success && revealed;
      seal.setPosition(at.x, foot).setDisplaySize(size, size * 0.46).setAlpha(broken ? 0 : 0.85 * gather);
      ring.setPosition(at.x, foot).setDisplaySize(size + 80, (size + 80) * 0.42).setAlpha(broken ? 0 : gather);
      clouds.forEach((c, i) => {
        const [dx, dy] = CLOUDS[i], drift = (1 - clamp(t / 500)) * (dx < 0 ? -70 : 70);
        c.setPosition(at.x + dx + drift, at.y + dy);
        c.setAlpha((warned ? 0.18 : 0.72) * gather * (revealed ? 1 - after : 1));
      });
      bolts.forEach((bolt, i) => {
        const age = t - strikes[i], x = at.x + (i - 1) * 16, last = i === strikes.length - 1;
        bolt.setPosition(x, foot - (last ? 40 : 6)).setScale(last ? 1.5 : 1.15, 1.75).setFlipX(i % 2 === 1).setOrigin(i % 2 ? 0.9 : 0.1, 1);
        const lit = age >= 0 && age < 220 ? 1 - age / 260 : 0;
        bolt.setAlpha(lit * 0.8);
        cores[i].setPosition(x, foot - (last ? 40 : 6)).setAlpha(lit);
      });
      while (next < strikes.length && t >= strikes[next]) {
        next++;
        host.pose('hurt', 240);
        host.motes(at.x, foot, 6, [VIOLET, PALE]);
        if (plan.shake && !warned) scene.cameras.main.shake(130, 0.005);
      }
      if (flash) {
        const age = next ? t - strikes[next - 1] : Infinity;
        flash.setPosition(scene.scale.width / 2, scene.scale.height / 2);
        flash.setAlpha(!warned && age < 120 ? 0.16 * (1 - age / 120) : 0);
      }
      if (!revealed) return;
      const rise = calm ? 1 : after;
      pillar?.setPosition(at.x, at.y - 60).setDisplaySize(70 + 90 * rise, 190 + 150 * rise).setAlpha(0.9 * rise * fade);
      halo?.setPosition(at.x, at.y - 30).setDisplaySize(120 + 150 * rise, 120 + 150 * rise).setAngle(turn).setAlpha(0.8 * rise * fade);
      halves.forEach((half, i) => {
        const way = i ? 1 : -1, apart = calm ? 1 : after;
        half.setCrop(i ? half.width / 2 : 0, 0, half.width / 2, half.height);
        half.setPosition(at.x + way * 22 * apart, foot + 8 * apart).setDisplaySize(280, 118).setAngle(way * 9 * apart).setAlpha(fade);
      });
      title.forEach((text, i) => {
        text.setPosition(at.x, at.y - (success ? 126 - i * 34 : 104) - (calm ? 0 : 12 * after));
        text.setAlpha(fade);
      });
    };

    const stop = () => {
      if (this.stopScene !== stop) return;
      this.stopScene = undefined;
      scene.events.off('update', frame);
      parts.forEach(o => o.destroy());
      if (!revealed) { this.release(); if (session === this.session) done(); } // cut short: the result is still told
    };
    this.stopScene = stop;
    scene.events.on('update', frame);
    frame();
    return shown;
  }
}

/** A forked line from the clouds down to (0, 0); the same shape every time for the same `seed`. */
function jagged(scene: Phaser.Scene, seed: number) {
  const g = scene.add.graphics().setDepth(14.1).setAlpha(0), steps = 7, side = seed % 2 ? -1 : 1;
  const points = Array.from({ length: steps + 1 }, (_, i) => ({ x: i === steps ? 0 : side * ((i % 2 ? 16 : -10) + (steps - i) * 3), y: -190 * (1 - i / steps) }));
  const fork = [points[3], { x: points[3].x - side * 34, y: points[3].y + 30 }, { x: points[3].x - side * 30, y: points[3].y + 58 }];
  for (const [width, color, alpha] of [[9, VIOLET, 0.55], [3, 0xffffff, 1]]) for (const line of [points, fork]) {
    g.lineStyle(width, color, alpha).beginPath().moveTo(line[0].x, line[0].y);
    for (const { x, y } of line.slice(1)) g.lineTo(x, y);
    g.strokePath();
  }
  return g;
}
