// State and rules of our own character's body: outfit, attacks, chores, meditation, rage and death.
// No Phaser import here: test/pose-guard.test.ts loads this file directly.
import type { Act, Chore } from './animator';
import { RELEASE_MS } from './fx';
import { STOP_MS, poseTime, type Hit } from './hit-stop';
import { BLOW_MS, beatFrames, beatOf, beatTime, clipMs, type Beat, type Pose } from './poses';

/** What the body shows: the dead pose, the Hắc Long Nộ shadow, a drawn cast/sit frame, or the living figure. */
export type Shown = 'living' | 'death' | 'shadow' | 'cast';

/** The picture the body must settle on, dying first, then the rage shadow, then a drawn cast frame. */
export const bodyPlan = (s: { dead: boolean; raging: boolean; casting: boolean }): Shown =>
  s.dead ? 'death' : s.raging ? 'shadow' : s.casting ? 'cast' : 'living';

/**
 * True when what is on screen was left by another state and nothing in the new one repaints it on its own:
 * a death frame after a revive, the shadow after the rage, or anything but the shadow while the rage runs.
 */
export const needsRepaint = (shown: Shown | undefined, plan: Shown): boolean =>
  shown !== plan && (plan === 'shadow' || (plan !== 'death' && (shown === 'death' || shown === 'shadow')));

export type CastFrame = {
  now: number; castUntil: number; rageUntil: number; meditating: boolean;
  /** The cast this frame belongs to, and the one running now. */
  castId: number; liveId: number;
  /** The outfit the cast was drawn for, and the one worn now. */
  castedAs: string; wearing: string;
};
/** A cast frame is shown only while its own cast runs in the outfit it was drawn for. */
export const castFrameAllowed = (f: CastFrame): boolean =>
  f.castId === f.liveId && f.castedAs === f.wearing && f.now < f.castUntil && f.now >= f.rageUntil && !f.meditating;

export type Outfit = { kind: 'default' | 'daoanh' | 'donghua'; daoIdx: number; donghuaKey: string };

type CastRun = {
  id: number;
  castedAs: string;
  formCast: string;
  pose: 'attack' | 'cast' | 'life';
  frames: number[];
  frameMs: number;
  loops: number;
  start: number;
  until: number;
  beat?: Beat;
  pauseMs: number;
};

export type BodyInput = {
  dead: boolean;
  moving: boolean;
  mounted: boolean;
  dirWay: 1 | -1;
  hit?: Hit;
  idleOffset?: number;
};

export type BodyPicture =
  | { plan: 'cast'; repaint: boolean; kind: 'frame'; key: string; flipX: boolean }
  | { plan: 'death' | 'shadow' | 'living'; repaint: boolean; kind: 'pose'; pose: Pose; elapsed: number; way: 1 | -1; face: boolean; walkReset?: boolean };

const DEFAULT_OUTFIT: Outfit = { kind: 'default', daoIdx: 0, donghuaKey: '' };

/** Single state owner for our own player's body: answers what must be drawn right now and when a blow leaves the hand. */
export class SelfBody {
  outfit: Outfit = { ...DEFAULT_OUTFIT };
  private daoCast = '';
  private cast?: CastRun;
  castUntil = 0;
  private lastCastAt = 0;
  private castId = 0;
  private castWay: 1 | -1 = 1;
  private castBeat?: Beat;
  blowAt = -1e9;
  rageUntil = 0;
  meditating = false;
  private seatedBy = 0;
  private act?: Act;
  deadAt = 0;
  private shown?: Shown;

  get dead(): boolean { return this.deadAt > 0; }

  /** Resets all state on logout or room leave. */
  reset() {
    this.outfit = { ...DEFAULT_OUTFIT };
    this.daoCast = '';
    this.cast = undefined;
    this.castUntil = 0;
    this.lastCastAt = 0;
    this.castId++;
    this.castWay = 1;
    this.castBeat = undefined;
    this.blowAt = -1e9;
    this.rageUntil = 0;
    this.meditating = false;
    this.seatedBy = 0;
    this.act = undefined;
    this.deadAt = 0;
    this.shown = undefined;
  }

  /** Which outfit is worn, as a string. */
  outfitKey(): string {
    const o = this.outfit;
    return o.kind === 'daoanh' ? `daoanh:${o.daoIdx}` : o.kind === 'donghua' ? `donghua:${o.donghuaKey}` : 'default';
  }

  /** The only way to change outfit: frames of a cast drawn for the old one must not reach the screen any more. */
  wear(outfit: Outfit, daoCast = '') {
    this.stopMeditate();
    this.castUntil = 0;
    this.cast = undefined;
    this.castId++;
    this.outfit = outfit;
    this.daoCast = outfit.kind === 'daoanh' ? daoCast : '';
  }

  isRaging(now: number): boolean { return now < this.rageUntil; }

  startRage(now: number): boolean {
    if (now < this.rageUntil) return false;
    this.rageUntil = now + 9000;
    return true;
  }

  canBlowNormal(now: number, cooldownMs: number): boolean {
    return now - this.blowAt >= cooldownMs;
  }

  /** Player pressed a skill or artifact key. */
  pressSkill(skill: string, weapon: string, dirWay: 1 | -1, now: number) {
    const pose: 'attack' | 'cast' = skill === 'e' || skill === 'artifact' ? 'cast' : 'attack';
    const beat = skill === 'normal' ? beatOf(weapon) : undefined;
    this.castAttack(pose, undefined, dirWay, beat, now);
  }

  /** Server confirmed a skill via vfx. Returns ms until the blow leaves the hand. */
  confirmSkill(skill: string, weapon: string, way: 1 | -1 | undefined, dirWay: 1 | -1, now: number): number {
    const pose: 'attack' | 'cast' = ['normal', 'q', 'w', 'r'].includes(skill) ? 'attack' : 'cast';
    const beat = skill === 'normal' ? beatOf(weapon) : undefined;
    this.castAttack(pose, way, dirWay, beat, now);
    const wait = this.releaseIn(skill, weapon, now);
    if (skill === 'normal' && !wait) this.blowAt = now;
    return wait;
  }

  /** Ms until the blow leaves the hand for our own player. */
  releaseIn(skill: string, weapon: string, now: number): number {
    const plain = skill === 'normal';
    const drawn = this.outfit.kind === 'daoanh';
    const began = drawn ? this.lastCastAt : this.act?.pose === 'attack' ? this.act.start : now;
    const beat = drawn ? this.castBeat : this.act?.pose === 'attack' ? this.act.beat : beatOf(weapon);
    return Math.max(0, (plain && beat ? beat[0] : RELEASE_MS) - (now - began));
  }

  castAttack(pose: 'attack' | 'cast', way: 1 | -1 | undefined, dirWay: 1 | -1, beat: Beat | undefined, now: number) {
    if (this.outfit.kind === 'daoanh') {
      this.castWay = way ?? dirWay;
      this.startCast(pose, [0, 1, 2, 3], 95, 1, beat, now);
      return;
    }
    if (now >= this.rageUntil) this.setPose(pose, way, dirWay, beat ? BLOW_MS : clipMs(pose), false, beat, now);
    if (beat && this.act?.beat) this.blowAt = this.act.start;
  }

  /** Fishing, planting, picking, brewing. Returns true when Đạo Ảnh drawn frames are used. */
  doChore(chore: Chore, ms: number, way: 1 | -1, now: number): boolean {
    this.stopMeditate();
    const drawn = this.outfit.kind === 'daoanh';
    if (drawn && chore === 'brew') {
      this.castWay = 1;
      this.startCast('cast', [0, 1, 2, 3], 210, 2, undefined, now);
    } else if (drawn) {
      this.startCast('life', chore === 'fish' ? [0, 1] : [2, 3], 320, chore === 'fish' ? 4 : 2, undefined, now);
    } else {
      this.setPose(chore === 'fish' ? 'sit' : chore === 'brew' ? 'cast' : 'bend', way, way, ms, true, undefined, now);
    }
    return drawn;
  }

  collect(way: 1 | -1, now: number) {
    if (this.meditating || now < this.castUntil || now < this.rageUntil) return;
    if (this.act && now < this.act.until) return;
    this.setPose('bend', way, way, clipMs('bend'), true, undefined, now);
  }

  tribulationPose(pose: Pose, ms: number, dirWay: 1 | -1, now: number) {
    if (now < this.rageUntil) return;
    this.act = undefined;
    this.setPose(pose, undefined, dirWay, ms, true, undefined, now);
  }

  hurt(dirWay: 1 | -1, now: number) {
    this.stopMeditate();
    if (!this.act || this.act.still || now >= this.act.until) {
      this.setPose('hurt', undefined, dirWay, clipMs('hurt'), false, undefined, now);
    }
  }

  holdHit(now: number) {
    if (this.cast && now < this.castUntil) {
      this.cast.pauseMs += STOP_MS;
      this.castUntil += STOP_MS;
      this.cast.until = this.castUntil;
    }
  }

  die(now: number) {
    this.deadAt = now;
    this.act = undefined;
    this.stopMeditate();
    this.castUntil = 0;
    this.cast = undefined;
    this.castId++;
  }

  revive() {
    this.deadAt = 0;
  }

  startMeditate(now: number): boolean {
    if (this.meditating || now < this.rageUntil) return false;
    this.seatedBy = now + 2000;
    this.meditating = true;
    return true;
  }

  stopMeditate(): boolean {
    if (!this.meditating) return false;
    this.meditating = false;
    this.seatedBy = 0;
    return true;
  }

  /** Returns true when the server has stood us up and the scene should complete stopMeditate(true). */
  syncMeditation(serverMeditating: boolean, now: number): boolean {
    if (!this.meditating) return false;
    if (serverMeditating) {
      this.seatedBy = 0;
      return false;
    }
    return now > this.seatedBy;
  }

  canAutoMeditate(now: number): boolean {
    return !this.meditating && now >= this.castUntil && now >= this.rageUntil;
  }

  isSittingOrStill(now: number): boolean {
    const active = this.act && now < this.act.until ? this.act : undefined;
    return this.meditating || !!active?.still;
  }

  /** What must be shown right now at `now`. */
  picture(now: number, input: BodyInput): BodyPicture {
    const { dead, moving, mounted, dirWay, hit, idleOffset = 0 } = input;
    const t = poseTime(now, hit, this.act);
    if (this.act && (t >= this.act.until || (this.act.still && moving))) this.act = undefined;

    const raging = this.isRaging(now);
    const casting = this.outfit.kind === 'daoanh' && (this.meditating || now < this.castUntil);
    const plan = bodyPlan({ dead, raging, casting });
    const repaint = needsRepaint(this.shown, plan);
    this.shown = plan;

    if (plan === 'cast') {
      if (this.meditating) {
        const frame = Math.floor(now / 420) % 4;
        return { plan, repaint, kind: 'frame', key: `cast-${this.daoCast}-meditate-${frame}`, flipX: false };
      }
      const c = this.cast;
      if (c && castFrameAllowed({
        now, castUntil: this.castUntil, rageUntil: this.rageUntil, meditating: this.meditating,
        castId: c.id, liveId: this.castId, castedAs: c.castedAs, wearing: this.outfitKey(),
      })) {
        const elapsed = Math.max(0, now - c.start - c.pauseMs);
        let idx = 0;
        if (c.beat) {
          const starts = beatFrames(c.beat);
          while (idx < c.frames.length - 1 && elapsed >= starts[idx + 1]) idx++;
        } else {
          idx = Math.min(c.frames.length * c.loops - 1, Math.floor(elapsed / c.frameMs));
        }
        const frame = c.frames[idx % c.frames.length];
        return { plan, repaint, kind: 'frame', key: `cast-${c.formCast}-${c.pose}-${frame}`, flipX: c.pose !== 'life' && this.castWay < 0 };
      }
    }

    if (plan === 'death') {
      return { plan, repaint, kind: 'pose', pose: 'death', elapsed: now - this.deadAt, way: dirWay, face: false };
    }

    const posePlan: 'shadow' | 'living' = plan === 'cast' ? 'living' : plan;
    const face = !this.act;
    if (this.act) {
      const elapsed = this.act.beat ? beatTime(this.act.beat, t - this.act.start) : t - this.act.start;
      return { plan: posePlan, repaint, kind: 'pose', pose: this.act.pose, elapsed, way: this.act.way, face };
    }
    if (this.meditating) {
      return { plan: posePlan, repaint, kind: 'pose', pose: 'sit', elapsed: now, way: dirWay, face };
    }
    if (!moving || mounted) {
      return { plan: posePlan, repaint, kind: 'pose', pose: 'idle', elapsed: now + idleOffset, way: dirWay, face };
    }
    return { plan: posePlan, repaint, kind: 'pose', pose: 'walk', elapsed: now, way: dirWay, face, walkReset: true };
  }

  private setPose(pose: Pose, way: 1 | -1 | undefined, dirWay: 1 | -1, ms: number, still: boolean, beat: Beat | undefined, now: number) {
    const running = this.act && this.act.pose === pose && now < (this.act.beat && !beat ? this.act.start + ms : this.act.until);
    if (running) {
      if (way) this.act!.way = way;
      return;
    }
    this.act = { pose, start: now, until: now + ms, way: way ?? dirWay, still, beat };
  }

  private startCast(pose: 'attack' | 'cast' | 'life', frames: number[], frameMs: number, loops: number, beat: Beat | undefined, now: number) {
    if (this.outfit.kind !== 'daoanh' || now < this.rageUntil) return;
    if (pose !== 'life' && now - this.lastCastAt < (beat && this.castBeat ? BLOW_MS : 280)) return;
    const total = frames.length * loops;
    this.lastCastAt = now;
    this.castBeat = beat;
    this.castUntil = now + (beat ? BLOW_MS : total * frameMs) + 30;
    if (beat) this.blowAt = now;
    const id = ++this.castId;
    this.cast = {
      id, castedAs: this.outfitKey(), formCast: this.daoCast,
      pose, frames, frameMs, loops, start: now, until: this.castUntil, beat, pauseMs: 0,
    };
  }
}
