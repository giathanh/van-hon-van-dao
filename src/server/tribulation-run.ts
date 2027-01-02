// One tribulation challenge in the room: private map, lightning, tâm ma, success or failure (#404).
import { randomUUID } from 'node:crypto';
import type { Client } from '@colyseus/core';
import { viNumber } from './vi-format.js';
import { DUNGEON } from './world.js';
import { REALMS } from './realms.js';
import { abortAttempt, beginAttempt, finishAttempt } from './tribulation.js';
import {
  CHALLENGE_MS, challengeHp, isTribulation, lightningPlan, tamMaNeeded, tamMaStats, type Lightning,
} from './tribulation-rules.js';
import type { Monster, Player } from './WorldRoom.js';
import type { VfxMessage } from './vfx.js';

export type TribulationRun = {
  sessionId: string; // the session playing it now: another login takes the attempt over
  map: string;
  back: { map: string; x: number; y: number };
  before: { hp: number; mp: number };
  challengeHp: number;
  startedAt: number;
  stage: number;
  weapon: string;
  strikes: Lightning[];
  timers: { clear(): void }[];
  done: boolean;
  settling?: Promise<void>; // the result is being written
};

export interface TribulationHost {
  player(sessionId: string): Player | undefined;
  characterId(sessionId: string): string | undefined;
  connected(sessionId: string): boolean;
  isDown(p: Player): boolean;
  toast(sessionId: string, text: string): void;
  reply(client: Client, ok: boolean, text: string): void;
  send(sessionId: string, type: string, message: unknown): void;
  vfx(map: string, payload: Omit<VfxMessage, 'map'>): void;
  /** Takes the health, and shows the player the blow as it landed, after any guard. */
  damage(sessionId: string, p: Player, amount: number, onlyOn: string): void;
  save(sessionId: string): Promise<void>;
  reload(sessionId: string): Promise<void>;
  addMonster(m: Monster): void;
  createMonster(): Monster;
  removeRealm(map: string): void;
  settleChannel(sessionId: string, p: Player): void;
  prepare(sessionId: string, p: Player): void;
  settled(sessionId: string, p: Player, done: { realm: string; layer: number; cultivation: number; woundUntil: number; success: boolean }): Promise<void>;
  setReturn(sessionId: string, back: { map: string; x: number; y: number }): void;
  clearReturn(sessionId: string): void;
  clock: { setTimeout(fn: () => void, ms: number): { clear(): void } };
  roll(): number;
}

export class Tribulations {
  readonly runs = new Map<string, TribulationRun>();
  constructor(private host: TribulationHost) {}

  runOf(sessionId: string) { return this.runs.get(sessionId); }
  beforeOf(sessionId: string) { return this.runs.get(sessionId)?.before; }

  /** The timers ask the run for its session, so they go on for the new one. */
  transfer(oldSession: string, newSession: string) {
    const run = this.runs.get(oldSession);
    if (!run) return;
    run.sessionId = newSession;
    this.runs.set(newSession, run);
    this.runs.delete(oldSession);
  }

  async startRest(client: Client) {
    return this.start(client, undefined, true);
  }

  async start(client: Client, ringId: unknown, rest = false) {
    if (ringId && typeof ringId === 'object' && ('success' in ringId || 'result' in ringId)) {
      const text = 'Kết quả độ kiếp do máy chủ ghi, không nhận từ phía người chơi';
      if (rest) return text;
      this.host.reply(client, false, text); return text;
    }
    const { sessionId } = client, p = this.host.player(sessionId), characterId = this.host.characterId(sessionId);
    const refuse = (text: string) => { this.host.reply(client, false, text); return text; };
    if (!p || !characterId) return refuse('Cần có nhân vật để độ kiếp');
    if (this.runs.has(sessionId) || isTribulation(p.map)) return refuse('Đang độ kiếp');
    if (this.host.isDown(p) || p.retryingHit) return refuse('Đang trọng thương, chờ hồi sinh');
    if (p.map.startsWith('bicanh:')) return refuse('Đang ở trong bí cảnh');
    await this.host.save(sessionId);
    const back = { map: p.map, x: p.x, y: p.y };
    const before = { hp: p.hp, mp: p.mp };
    const map = 'bicanh:thienkiep-' + randomUUID();
    const started = await beginAttempt(characterId, ringId, { map, back, before });
    if (!started.ok || !started.attempt) return refuse(started.lack);
    await this.host.reload(sessionId);
    const live = this.host.player(sessionId);
    if (!live) { await abortAttempt(characterId); return refuse('Cần vào game để độ kiếp'); }
    live.pendingTrial = { id: started.attempt.id, ringId: started.attempt.ringId, pill: started.attempt.pill, before: { ...before, ...back } };
    this.enter(sessionId, live, started.attempt.map, back, before, started.attempt.pill, started.daoTam);
    this.host.reply(client, true, `Thiên kiếp bắt đầu: trụ ${CHALLENGE_MS / 1000} giây, né vòng đỏ`);
    this.host.send(sessionId, 'tribulation', { leftMs: CHALLENGE_MS });
    void this.host.save(sessionId);
    return '';
  }

  async leave(client: Client) {
    const p = this.host.player(client.sessionId);
    if (!p || !isTribulation(p.map)) { this.host.reply(client, false, 'Bạn không ở trong thiên kiếp'); return; }
    await this.abort(client.sessionId, p, 'Đã bỏ cuộc, hồn hoàn, đan và tu vi được giữ nguyên');
    this.host.reply(client, true, 'Đã rời thiên kiếp');
  }

  /** Death during the challenge is a failed breakthrough, not a village revive. */
  async failIfDown(sessionId: string, p: Player) {
    if (!isTribulation(p.map) || this.runs.get(sessionId)?.done) return false;
    await this.settle(sessionId, p, false);
    return true;
  }

  async abort(sessionId: string, p: Player, text: string) {
    const run = this.runs.get(sessionId);
    // Whoever has fallen has failed already, also when they leave before standing up again.
    if (run && (run.settling || this.host.isDown(p))) return this.settle(sessionId, p, false);
    if (!run && !isTribulation(p.map) && !p.pendingTrial) return;
    if (run) { run.done = true; this.clearTimers(run); }
    const characterId = this.host.characterId(sessionId);
    this.exitMap(sessionId, p, run);
    p.pendingTrial = undefined;
    if (characterId) { await abortAttempt(characterId); await this.host.reload(sessionId); }
    this.host.toast(sessionId, text);
    void this.host.save(sessionId);
  }

  async onLeave(sessionId: string, p: Player) {
    if (!isTribulation(p.map) && !this.runs.has(sessionId)) return;
    await this.abort(sessionId, p, '');
  }

  async abortStale(characterId: string) {
    await abortAttempt(characterId);
  }

  private enter(sessionId: string, p: Player, map: string, back: { map: string; x: number; y: number }, before: { hp: number; mp: number }, pill: boolean, daoTam: number) {
    const hp = challengeHp(p.maxHp, pill, daoTam);
    const stage = REALMS.indexOf(p.realm);
    this.host.prepare(sessionId, p);
    this.host.setReturn(sessionId, back);
    p.challengeHp = hp;
    p.map = map; Object.assign(p, DUNGEON.arrival);
    this.host.settleChannel(sessionId, p);
    p.maxHp = hp; p.hp = hp; p.mp = p.maxMp;
    const run: TribulationRun = {
      sessionId, map, back, before, challengeHp: hp, startedAt: Date.now(),
      stage, weapon: p.weapon, strikes: lightningPlan(stage), timers: [], done: false,
    };
    this.runs.set(sessionId, run);
    if (tamMaNeeded(stage)) this.spawnTamMa(map, p, stage);
    this.arm(run);
  }

  private spawnTamMa(map: string, p: Player, stage: number) {
    const mob = this.host.createMonster(), { hp, hit, level } = tamMaStats(stage, p.power);
    Object.assign(mob, { id: `tam-ma-${map.slice(-36)}`, name: `Tâm Ma · ${p.weapon}`, map, level, hp, maxHp: hp, hit, x: 800, y: 320, alive: true });
    this.host.addMonster(mob);
  }

  private arm(run: TribulationRun) {
    run.strikes.forEach((strike, i) => run.timers.push(this.host.clock.setTimeout(() => this.warn(run, i), strike.at)));
    run.timers.push(this.host.clock.setTimeout(() => {
      const live = this.host.player(run.sessionId);
      if (live && isTribulation(live.map) && !this.host.isDown(live) && !run.done) void this.settle(run.sessionId, live, true);
    }, CHALLENGE_MS));
  }

  private warn(run: TribulationRun, index: number) {
    const { sessionId } = run, p = this.host.player(sessionId);
    if (!p || run.done || !isTribulation(p.map) || !this.host.connected(sessionId)) return;
    const strike = run.strikes[index];
    const x = Math.round(p.x + (this.host.roll() - 0.5) * 40);
    const y = Math.round(p.y + (this.host.roll() - 0.5) * 40);
    const area = { weapon: 'Đao', from: 'Thiên kiếp', fromId: sessionId, fromKind: 'monster' as const, x, y, tx: x, ty: y, radius: strike.radius, warningMs: strike.warningMs };
    this.host.vfx(run.map, { ...area, skillName: '⚠ Sét sắp đánh, rời vòng đỏ!', skill: 'telegraph' });
    run.timers.push(this.host.clock.setTimeout(() => {
      const { sessionId } = run, live = this.host.player(sessionId);
      if (!live || run.done || live.map !== run.map) return;
      this.host.vfx(run.map, { ...area, skillName: 'Thiên lôi!', skill: 'r' }); // no number: it may miss, and damage() tells the one that lands
      this.host.send(sessionId, 'tribulationBolt', { x, y });
      if (this.host.isDown(live) || live.retryingHit) return;
      if (Math.hypot(live.x - x, live.y - y) >= strike.radius) return;
      const amount = Math.max(1, Math.round(live.maxHp * strike.damagePct / 100));
      this.host.damage(sessionId, live, amount, run.map);
    }, strike.warningMs));
  }

  /** Ends the attempt once. Asked again, it waits for the result that is being written. */
  private async settle(sessionId: string, p: Player, success: boolean) {
    const run = this.runs.get(sessionId);
    if (!run) return;
    if (!run.done) {
      run.done = true;
      this.clearTimers(run);
      run.settling = this.finish(run, p, success);
    }
    await run.settling;
  }

  private async finish(run: TribulationRun, fighter: Player, success: boolean) {
    const characterId = this.host.characterId(run.sessionId);
    if (!characterId) { this.exitMap(run.sessionId, fighter, run); return; }
    await this.host.save(run.sessionId);
    const done = await finishAttempt(characterId, success);
    const { sessionId } = run, p = this.host.player(sessionId) ?? fighter; // another login may have taken over meanwhile
    this.exitMap(sessionId, p, run);
    if (!done.ok) {
      await abortAttempt(characterId);
      await this.host.settled(sessionId, p, { realm: p.realm, layer: p.layer, cultivation: p.cultivation, woundUntil: p.woundUntil, success: false });
      this.host.toast(sessionId, 'Chưa ghi được kết quả độ kiếp, hãy thử lại');
      return;
    }
    await this.host.settled(sessionId, p, { ...done, success });
    if (success) { p.hp = p.maxHp; p.mp = p.maxMp; }
    else { p.hp = Math.min(run.before.hp, p.maxHp); p.mp = Math.min(run.before.mp, p.maxMp); }
    this.host.send(sessionId, 'tribulationEnd', { success, realm: done.realm, cultivation: done.cultivation, woundUntil: done.woundUntil });
    this.host.toast(sessionId, success ? `Đột phá thành công, đạt ${done.realm}` : `Độ kiếp thất bại, còn ${viNumber(done.cultivation)} tu vi. Trọng thương 10 phút`);
    void this.host.save(sessionId);
  }

  private exitMap(sessionId: string, p: Player, run: TribulationRun | undefined) {
    this.host.removeRealm(p.map);
    this.host.prepare(sessionId, p);
    this.runs.delete(sessionId);
    p.challengeHp = 0;
    Object.assign(p, run?.back ?? { map: 'village', x: 2200, y: 986 });
    this.host.settleChannel(sessionId, p);
    this.host.clearReturn(sessionId);
    if (run) { p.hp = Math.min(run.before.hp, p.maxHp || run.before.hp); p.mp = Math.min(run.before.mp, p.maxMp || run.before.mp); }
  }

  private clearTimers(run: TribulationRun) {
    for (const t of run.timers) t.clear();
    run.timers = [];
  }
}
