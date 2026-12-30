// Animated overlay for the Sơn Thôn waterwheel (village/prop4-13):
// rotating 3/4-perspective wooden spokes & paddles, flowing waterfall streaks, splash droplets, and pond ripples.
// Geometry is measured in prop4-13.png pixel coordinates (224x225, origin 0.5, 1).
import Phaser from 'phaser';
import { FOOT, depthAt } from './fx';

export const WATERWHEEL_KEY = 'prop4-13';
const TEX_KEY = 'life/waterwheel-fx';
const SPRITE_W = 224;
const SPRITE_H = 225;

// Front wooden rim & axle hub (sprite pixels).
const HUB_X = 124;
const HUB_Y = 85.5;
const WHEEL_CX = 109;
const WHEEL_CY = 82;
const INNER_RX = 42;
const INNER_RY = 56;
const OUTER_RX = 51;
const OUTER_RY = 67;
const DRUM_DX = -36; // offset from front rim to back rim in 3/4 view
const DRUM_DY = -11;
const SPOKES = 8;
const SPIN_RAD_PER_SEC = 0.85; // gentle, natural waterwheel pace (~7.4s per full turn)
const DRAW_INTERVAL_MS = 40; // ~25 fps canvas redraw is smooth and cheap

// Measured waterfall curve in prop4-13.png (top spout lip -> curved falling curtain -> splash pool).
const FALL_TOP_Y = 149;
const FALL_BOT_Y = 207;
const FALL_MID_X = 160;
const POND_SPLASH_SX = 167;
const POND_SPLASH_SY = 201;
const WATERFALL_LANES = [
  { ox: -10, w: 3.0, phase: 0.0, speed: 1.0, alpha: 0.55 },
  { ox: -5, w: 2.2, phase: 0.35, speed: 1.2, alpha: 0.68 },
  { ox: 0, w: 3.4, phase: 0.15, speed: 1.05, alpha: 0.72 },
  { ox: 6, w: 2.4, phase: 0.6, speed: 1.15, alpha: 0.62 },
  { ox: 11, w: 2.8, phase: 0.82, speed: 0.95, alpha: 0.52 },
] as const;

export type WaterwheelPlacement = { x: number; footY: number; scale: number; flip?: boolean };
type Drop = { img: Phaser.GameObjects.Arc; vx: number; vy: number; life: number; maxLife: number; gravity: number };
type Ripple = { img: Phaser.GameObjects.Ellipse; life: number; maxLife: number };

const even = (x: number, y: number, rx: number, ry: number, angle: number) => ({
  x: x + Math.cos(angle) * rx,
  y: y + Math.sin(angle) * ry,
});

export class WaterwheelFx {
  private overlay?: Phaser.GameObjects.Image;
  private cover?: Phaser.GameObjects.Image;
  private canvasTex?: Phaser.Textures.CanvasTexture;
  private drops: Drop[] = [];
  private ripples: Ripple[] = [];
  private placement?: WaterwheelPlacement;
  private angle = 0;
  private flow = 0;
  private lastDraw = -Infinity;
  private nextSplash = 0;
  private nextRipple = 0;
  private nextDrip = 0;

  constructor(private scene: Phaser.Scene) {}

  enter(placement: WaterwheelPlacement, cover?: Phaser.GameObjects.Image) {
    this.leave();
    this.placement = placement;
    this.cover = cover;
    this.angle = 0;
    this.flow = 0;
    this.lastDraw = -Infinity;
    this.nextSplash = 0;
    this.nextRipple = 0;
    this.nextDrip = 0;

    const { textures } = this.scene;
    if (textures.exists(TEX_KEY)) this.canvasTex = textures.get(TEX_KEY) as Phaser.Textures.CanvasTexture;
    else this.canvasTex = textures.createCanvas(TEX_KEY, SPRITE_W, SPRITE_H) ?? undefined;

    if (!this.canvasTex) return;
    const ready = this.coverReady();
    this.overlay = this.scene.add.image(placement.x, placement.footY, TEX_KEY)
      .setOrigin(0.5, 1)
      .setScale(placement.scale)
      .setFlipX(Boolean(placement.flip))
      .setDepth(depthAt(placement.footY - FOOT) + 0.0005)
      .setVisible(ready);
    if (ready) this.redraw();
  }

  private coverReady() {
    return !this.cover || (this.cover.active && this.cover.texture.key !== '__clear');
  }

  leave() {
    this.overlay?.destroy();
    this.overlay = undefined;
    this.cover = undefined;
    this.placement = undefined;
    for (const d of this.drops) d.img.destroy();
    this.drops = [];
    for (const r of this.ripples) r.img.destroy();
    this.ripples = [];
  }

  update(now: number, dt: number, calm: boolean, lean: boolean) {
    const { overlay, placement } = this;
    if (!overlay || !placement || !this.canvasTex) return;

    // Respect reduced motion and wait until the underlying lazy cover texture has loaded.
    if (calm || !this.coverReady()) {
      overlay.setVisible(false);
      this.clearParticles();
      return;
    }

    const alpha = this.cover?.active ? this.cover.alpha : 1;
    overlay.setVisible(true).setAlpha(alpha);

    const step = Math.min(dt, 0.1);
    this.angle = (this.angle + SPIN_RAD_PER_SEC * step) % (Math.PI * 2);
    this.flow = (this.flow + 1.9 * step) % 1;

    // Skip redrawing the canvas texture when the waterwheel is well outside the camera view.
    const visible = this.inView(placement);
    if (visible && now - this.lastDraw >= DRAW_INTERVAL_MS) {
      this.lastDraw = now;
      this.redraw();
    }

    if (lean) {
      this.clearParticles();
      return;
    }

    if (visible) {
      const splash = this.toWorld(POND_SPLASH_SX, POND_SPLASH_SY);
      if (now >= this.nextSplash) {
        this.nextSplash = now + 150 + Math.random() * 140;
        this.spawnSplash(splash.x, splash.y, alpha);
      }
      if (now >= this.nextRipple) {
        this.nextRipple = now + 680 + Math.random() * 420;
        this.spawnRipple(splash.x, splash.y + 3);
      }
      if (now >= this.nextDrip) {
        this.nextDrip = now + 380 + Math.random() * 320;
        this.spawnPaddleDrip(alpha);
      }
    }

    this.stepParticles(step, alpha);
  }

  private toWorld(sx: number, sy: number) {
    const p = this.placement!;
    const dx = (sx - SPRITE_W / 2) * p.scale * (p.flip ? -1 : 1);
    const dy = (sy - SPRITE_H) * p.scale;
    return { x: p.x + dx, y: p.footY + dy };
  }

  private inView(p: WaterwheelPlacement) {
    const cam = this.scene.cameras?.main;
    if (!cam) return true;
    const view = cam.worldView;
    const pad = 180;
    return p.x + pad >= view.x && p.x - pad <= view.right && p.footY + pad >= view.y && p.footY - 220 <= view.bottom;
  }

  private clearParticles() {
    if (this.drops.length) {
      for (const d of this.drops) d.img.destroy();
      this.drops = [];
    }
    if (this.ripples.length) {
      for (const r of this.ripples) r.img.destroy();
      this.ripples = [];
    }
  }

  private spawnSplash(x: number, y: number, alpha: number) {
    if (this.drops.length > 26) return;
    const depth = depthAt(this.placement!.footY - FOOT) + 0.001;
    const dir = this.placement!.flip ? -1 : 1;
    const count = Math.random() < 0.45 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const r = 1.2 + Math.random() * 1.4;
      const img = this.scene.add.circle(x + (Math.random() - 0.5) * 18, y + (Math.random() - 0.5) * 5, r, Math.random() < 0.55 ? 0xebfbff : 0x8ad8ff, 0.85 * alpha)
        .setDepth(depth);
      this.drops.push({
        img,
        vx: (Math.random() - 0.35) * 28 * dir,
        vy: -24 - Math.random() * 26,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.24,
        gravity: 135,
      });
    }
  }

  private spawnPaddleDrip(alpha: number) {
    if (this.drops.length > 26) return;
    const pick = Math.random() < 0.5 ? Math.PI * 0.78 : Math.PI * 0.18;
    const jitter = (Math.random() - 0.5) * 0.35;
    const rim = even(WHEEL_CX + DRUM_DX * Math.random() * 0.8, WHEEL_CY + DRUM_DY * 0.5, OUTER_RX * 0.92, OUTER_RY * 0.92, pick + jitter);
    const pos = this.toWorld(rim.x, rim.y);
    const depth = depthAt(this.placement!.footY - FOOT) + 0.001;
    const img = this.scene.add.circle(pos.x, pos.y, 1.3, 0xbfeaff, 0.78 * alpha).setDepth(depth);
    this.drops.push({
      img,
      vx: -4 + Math.random() * 8,
      vy: 10 + Math.random() * 12,
      life: 0,
      maxLife: 0.45 + Math.random() * 0.25,
      gravity: 165,
    });
  }

  private spawnRipple(x: number, y: number) {
    if (this.ripples.length > 6) return;
    const img = this.scene.add.ellipse(x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 4, 18, 7)
      .setStrokeStyle(1.4, 0xdaf7ff, 0.65)
      .setScale(0.45)
      .setDepth(-1.2);
    this.ripples.push({ img, life: 0, maxLife: 1.45 });
  }

  private stepParticles(dt: number, wheelAlpha: number) {
    if (!this.drops.length && !this.ripples.length) return;
    if (this.drops.length) this.drops = this.drops.filter(d => {
      d.life += dt;
      if (d.life >= d.maxLife) { d.img.destroy(); return false; }
      d.vy += d.gravity * dt;
      d.img.x += d.vx * dt;
      d.img.y += d.vy * dt;
      const k = 1 - d.life / d.maxLife;
      d.img.setAlpha(k * 0.82 * wheelAlpha);
      return true;
    });
    if (this.ripples.length) this.ripples = this.ripples.filter(r => {
      r.life += dt;
      if (r.life >= r.maxLife) { r.img.destroy(); return false; }
      const k = r.life / r.maxLife;
      r.img.setScale(0.45 + k * 2.25, 0.45 + k * 1.45);
      r.img.setAlpha((1 - k) * 0.6);
      return true;
    });
  }

  private redraw() {
    const tex = this.canvasTex!;
    const g = tex.context;
    g.clearRect(0, 0, SPRITE_W, SPRITE_H);
    this.drawDrumPaddles(g);
    this.drawFrontSpokes(g);
    this.drawWaterfall(g);
    tex.refresh();
  }

  /** Moving paddle slats marching along the left/upper 3/4 cylindrical drum between back and front rims. */
  private drawDrumPaddles(g: CanvasRenderingContext2D) {
    g.save();
    // Clip strictly to the outer wooden drum silhouette, excluding the lower-right sluice box & base rocks.
    g.beginPath();
    g.moveTo(14, 128);
    g.quadraticCurveTo(10, 56, 62, 16);
    g.quadraticCurveTo(108, -2, 146, 30);
    g.lineTo(156, 72);
    g.lineTo(104, 114);
    g.lineTo(94, 152);
    g.quadraticCurveTo(50, 154, 14, 128);
    g.closePath();
    g.clip();

    // Only draw paddles along the visible upper-left outer rim band.
    const step = (Math.PI * 2) / SPOKES;
    for (let i = 0; i < SPOKES; i++) {
      const a = this.angle + i * step;
      const sin = Math.sin(a), cos = Math.cos(a);
      // Visible half of the 3/4 drum: top, left, and upper-right arc.
      if (cos > 0.48 && sin > 0.15) continue;
      if (sin > 0.88) continue;

      const f1 = even(WHEEL_CX, WHEEL_CY, OUTER_RX, OUTER_RY, a - 0.11);
      const f2 = even(WHEEL_CX, WHEEL_CY, OUTER_RX, OUTER_RY, a + 0.11);
      const b1 = { x: f1.x + DRUM_DX, y: f1.y + DRUM_DY };
      const b2 = { x: f2.x + DRUM_DX, y: f2.y + DRUM_DY };

      // Slight sheen based on facing the upper-left light.
      const lit = Phaser.Math.Clamp(0.45 - sin * 0.45 - cos * 0.15, 0.12, 0.92);
      g.beginPath();
      g.moveTo(f1.x, f1.y);
      g.lineTo(b1.x, b1.y);
      g.lineTo(b2.x, b2.y);
      g.lineTo(f2.x, f2.y);
      g.closePath();
      g.fillStyle = `rgba(38, 19, 8, ${0.42 + (1 - lit) * 0.25})`;
      g.fill();

      // Sunlit front edge of the paddle plank.
      g.beginPath();
      g.moveTo(f1.x, f1.y);
      g.lineTo(b1.x, b1.y);
      g.lineWidth = 3.2;
      g.strokeStyle = `rgba(214, 152, 74, ${0.32 + lit * 0.48})`;
      g.stroke();

      // Thin wet glint on paddles carrying water over the rim.
      if (sin < 0.25) {
        g.beginPath();
        g.moveTo(f1.x + (b1.x - f1.x) * 0.2, f1.y + (b1.y - f1.y) * 0.2);
        g.lineTo(f1.x + (b1.x - f1.x) * 0.72, f1.y + (b1.y - f1.y) * 0.72);
        g.lineWidth = 1.4;
        g.strokeStyle = `rgba(170, 232, 255, ${0.28 + lit * 0.3})`;
        g.stroke();
      }
    }
    g.restore();
  }

  /** Rotating 8 wooden spokes inside the front rim, leaving the fixed axle hub cap anchored on top. */
  private drawFrontSpokes(g: CanvasRenderingContext2D) {
    g.save();
    g.beginPath();
    g.ellipse(WHEEL_CX + 3, WHEEL_CY + 1, INNER_RX - 2, INNER_RY - 2, 0.08, 0, Math.PI * 2);
    g.clip();

    // Carve out the lower-right corner so the fixed wooden sluice box stays completely intact.
    g.globalCompositeOperation = 'source-over';
    g.beginPath();
    g.moveTo(10, 10);
    g.lineTo(164, 10);
    g.lineTo(164, 106);
    g.lineTo(118, 106);
    g.lineTo(96, 134);
    g.lineTo(96, 150);
    g.lineTo(10, 150);
    g.closePath();
    g.clip();

    // Dark recessed interior backing so the static painted spokes underneath don't ghost.
    g.fillStyle = 'rgba(26, 13, 6, 0.76)';
    g.beginPath();
    g.ellipse(WHEEL_CX + 3, WHEEL_CY + 1, INNER_RX - 1, INNER_RY - 1, 0.08, 0, Math.PI * 2);
    g.fill();

    // Slight wheel rim inner shadow ring for depth.
    g.lineWidth = 4.5;
    g.strokeStyle = 'rgba(18, 9, 4, 0.6)';
    g.stroke();

    const step = (Math.PI * 2) / SPOKES;
    for (let i = 0; i < SPOKES; i++) {
      const a = this.angle + i * step;
      const tip = even(HUB_X - 8, HUB_Y - 1, INNER_RX + 4, INNER_RY + 4, a);
      const nx = -Math.sin(a), ny = Math.cos(a);
      const wBase = 3.2, wTip = 4.2;

      // Dark wood outline.
      g.beginPath();
      g.moveTo(HUB_X - nx * wBase, HUB_Y - ny * wBase);
      g.lineTo(tip.x - nx * wTip, tip.y - ny * wTip);
      g.lineTo(tip.x + nx * wTip, tip.y + ny * wTip);
      g.lineTo(HUB_X + nx * wBase, HUB_Y + ny * wBase);
      g.closePath();
      g.fillStyle = '#241208';
      g.fill();

      // Main warm timber face.
      const lit = Phaser.Math.Clamp(0.55 - Math.sin(a) * 0.35 - Math.cos(a) * 0.2, 0.2, 0.95);
      const r = Math.round(92 + lit * 98);
      const gr = Math.round(52 + lit * 64);
      const b = Math.round(22 + lit * 30);
      g.beginPath();
      g.moveTo(HUB_X - nx * (wBase - 1.1), HUB_Y - ny * (wBase - 1.1));
      g.lineTo(tip.x - nx * (wTip - 1.1), tip.y - ny * (wTip - 1.1));
      g.lineTo(tip.x + nx * (wTip - 1.1), tip.y + ny * (wTip - 1.1));
      g.lineTo(HUB_X + nx * (wBase - 1.1), HUB_Y + ny * (wBase - 1.1));
      g.closePath();
      g.fillStyle = `rgb(${r},${gr},${b})`;
      g.fill();

      // Bright edge highlight along upper side of the spoke.
      g.beginPath();
      g.moveTo(HUB_X + nx * 1.1, HUB_Y + ny * 1.1);
      g.lineTo(tip.x + nx * 1.4, tip.y + ny * 1.4);
      g.lineWidth = 1.1;
      g.strokeStyle = `rgba(242, 186, 108, ${0.25 + lit * 0.4})`;
      g.stroke();
    }

    // Re-paint the fixed wooden axle collar and iron pin so the spokes spin cleanly behind it.
    g.beginPath();
    g.ellipse(HUB_X, HUB_Y, 15, 17, 0.08, 0, Math.PI * 2);
    g.fillStyle = '#3b1f0d';
    g.fill();
    g.beginPath();
    g.ellipse(HUB_X - 1, HUB_Y - 1, 12.5, 14.5, 0.08, 0, Math.PI * 2);
    g.fillStyle = '#8b5122';
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = '#c98842';
    g.stroke();

    // Iron axle bolt.
    g.beginPath();
    g.ellipse(HUB_X + 1.5, HUB_Y + 0.5, 5.2, 6.2, 0.08, 0, Math.PI * 2);
    g.fillStyle = '#474f59';
    g.fill();
    g.beginPath();
    g.arc(HUB_X + 0.2, HUB_Y - 1.2, 2.3, 0, Math.PI * 2);
    g.fillStyle = '#9aa8b8';
    g.fill();
    g.restore();
  }

  /** Animated water ribbons and foaming crests scrolling down the painted blue waterfall. */
  private drawWaterfall(g: CanvasRenderingContext2D) {
    g.save();
    g.beginPath();
    g.moveTo(146, FALL_TOP_Y);
    g.lineTo(171, FALL_TOP_Y + 2);
    g.quadraticCurveTo(175, 170, 175, 188);
    g.lineTo(191, 198);
    g.lineTo(183, FALL_BOT_Y);
    g.lineTo(146, FALL_BOT_Y - 1);
    g.lineTo(149, 176);
    g.closePath();
    g.clip();

    const height = FALL_BOT_Y - FALL_TOP_Y;
    // Translucent rushing streaks.
    for (const lane of WATERFALL_LANES) {
      for (let k = 0; k < 2; k++) {
        const t = (this.flow * lane.speed + lane.phase + k * 0.5) % 1;
        const y0 = FALL_TOP_Y - 14 + t * (height + 16);
        const y1 = y0 + 18;
        const curve0 = Math.pow(Math.max(0, (y0 - FALL_TOP_Y) / height), 1.6) * 6;
        const curve1 = Math.pow(Math.max(0, (y1 - FALL_TOP_Y) / height), 1.6) * 6;
        const fade = Math.sin(t * Math.PI);
        g.beginPath();
        g.moveTo(FALL_MID_X + lane.ox + curve0, y0);
        g.lineTo(FALL_MID_X + lane.ox + curve1, y1);
        g.lineWidth = lane.w;
        g.lineCap = 'round';
        g.strokeStyle = k === 0
          ? `rgba(224, 249, 255, ${lane.alpha * fade})`
          : `rgba(116, 210, 255, ${lane.alpha * fade})`;
        g.stroke();
      }
    }

    // Churning lip shimmer at the wooden spout edge.
    const lipPulse = 0.5 + 0.5 * Math.sin(this.flow * Math.PI * 2);
    g.beginPath();
    g.ellipse(FALL_MID_X, FALL_TOP_Y + 3, 12.5, 2.8 + lipPulse * 0.9, 0.08, 0, Math.PI * 2);
    g.fillStyle = `rgba(232, 250, 255, ${0.42 + lipPulse * 0.28})`;
    g.fill();

    // Frothy white crest at the base where the stream plunges into the pond.
    for (let i = 0; i < 4; i++) {
      const p = (this.flow * 1.4 + i * 0.25) % 1;
      const fx = 152 + i * 9 + Math.sin(p * Math.PI * 2 + i) * 3;
      const fy = 197 + (i % 2) * 3 - Math.sin(p * Math.PI) * 2.5;
      g.beginPath();
      g.ellipse(fx, fy, 4 + p * 3.5, 2.2 + p * 1.2, 0, 0, Math.PI * 2);
      g.fillStyle = `rgba(238, 252, 255, ${(1 - p) * 0.72})`;
      g.fill();
    }

    g.restore();
  }
}
