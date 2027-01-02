// Lifecycle of monsters that appear on a schedule and pay once per occurrence (world boss, storm beast).
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { worldClock } from './clock.js';
import { pool } from './db.js';
import { first, qb } from './query.js';
import type { Monster } from './WorldRoom.js';

export type ScheduledTurn = { at: number; here: boolean };

export interface ScheduledMonsterSpec {
  id: string;
  table: 'world_boss_kills' | 'storm_beast_kills';
  turn(now: number): ScheduledTurn | undefined;
  template: Record<string, unknown>;
  /** Keep a live monster across consecutive turns and preserve its lost HP (storm beast). */
  stayAcrossTurns?: boolean;
  /** Extra HP added to both maxHp and hp for each unique fighter after the first (world boss). */
  hpPerExtraFighter?: number;
  soonMessage(turn: ScheduledTurn, now: number): string;
  spawnMessage(): string;
  leaveMessage(): string;
}

export interface ScheduledMonsterHost {
  getMonster(id: string): Monster | undefined;
  addMonster(mob: Monster): void;
  removeMonster(id: string): void;
  takeDamage(id: string): Map<string, number> | undefined;
  clearDamage(id: string): void;
  broadcast(message: string): void;
  payKill(mob: Monster, finisherId: string, dealt?: Map<string, number>): void;
  savePlayer(sessionId: string): Promise<void>;
  fighterKey(sessionId: string): string;
  createMonster(): Monster;
}

// Latest turn that ended in a kill for each scheduled monster, shared across all rooms of this process.
const slainTurns = new Map<string, number>();

export function slainTurn(id: string): number {
  return slainTurns.get(id) ?? 0;
}

export function forgetSlain(id?: string): void {
  if (id === undefined) slainTurns.clear();
  else slainTurns.delete(id);
}

export class ScheduledMonster {
  private turnAt = 0;
  private fighters = new Set<string>();
  private soonAnnouncedAt = 0;
  private spawnAnnouncedAt = 0;
  private loading = false;
  private readonly spec: ScheduledMonsterSpec;
  private readonly host: ScheduledMonsterHost;

  constructor(spec: ScheduledMonsterSpec, host: ScheduledMonsterHost) {
    this.spec = spec;
    this.host = host;
  }

  current(): Monster | undefined {
    return this.host.getMonster(this.spec.id);
  }

  /** What there is to know about this monster right now, '' if nothing. */
  news(now = worldClock.now()): string {
    const turn = this.spec.turn(now);
    if (turn && !turn.here) return this.spec.soonMessage(turn, now);
    return this.current()?.alive ? this.spec.spawnMessage() : '';
  }

  /** Brings the monster, sends it away and announces it, by the world clock. */
  async tick(now = worldClock.now()): Promise<void> {
    const turn = this.spec.turn(now);
    const mob = this.current();
    const slain = slainTurn(this.spec.id);

    if (this.spec.stayAcrossTurns && mob?.alive && turn?.here && slain !== turn.at) {
      this.turnAt = turn.at;
    }

    if (mob && (!turn?.here || turn.at !== this.turnAt || (mob.alive && slain === turn.at))) {
      if (mob.alive) {
        this.host.broadcast(this.spec.leaveMessage());
        this.host.clearDamage(this.spec.id); // a dead one keeps its damage table: its pay may still be on the way
      }
      mob.alive = false; // its red zone may still be counting down
      this.host.removeMonster(mob.id); // the next one comes a tick later: never the same id twice in one patch
      return;
    }

    if (!turn) return;
    if (!turn.here) {
      if (this.soonAnnouncedAt !== turn.at) {
        this.soonAnnouncedAt = turn.at;
        this.host.broadcast(this.spec.soonMessage(turn, now));
      }
      return;
    }

    if (mob || this.loading || slain === turn.at) return;
    this.loading = true;
    try {
      const recorded = await first(pool, qb.selectFrom(this.spec.table).select('turn').where('turn', '=', turn.at));
      if (recorded) {
        slainTurns.set(this.spec.id, turn.at);
        return;
      }
      if (this.spec.turn(worldClock.now())?.at === turn.at && slainTurn(this.spec.id) !== turn.at) {
        this.spawn(turn.at);
      }
    } catch (e) {
      console.error(`[room] ${this.spec.id} not loaded, will retry:`, e);
    } finally {
      this.loading = false;
    }
  }

  spawn(at: number): void {
    this.turnAt = at;
    this.fighters.clear();
    this.host.clearDamage(this.spec.id);
    const mob = this.host.createMonster();
    Object.assign(mob, this.spec.template);
    this.host.addMonster(mob);
    if (this.spawnAnnouncedAt !== at) {
      this.spawnAnnouncedAt = at;
      this.host.broadcast(this.spec.spawnMessage());
    }
  }

  /** Grows with every fighter after the first when configured. Rejoining does not count again. */
  joinFight(mob: Monster, sessionId: string): void {
    const extra = this.spec.hpPerExtraFighter;
    if (!extra) return;
    const fighter = this.host.fighterKey(sessionId); // guests have no identity to tell them apart, so all of them count as one
    if (this.fighters.has(fighter)) return;
    this.fighters.add(fighter);
    if (this.fighters.size > 1) {
      mob.maxHp += extra;
      mob.hp += extra;
    }
  }

  /** Pays once per `turn` after its death is on record, so that no restart and no other room can pay for it again. */
  async slay(mob: Monster, finisherId: string): Promise<void> {
    const turn = this.turnAt;
    slainTurns.set(this.spec.id, turn);
    const dealt = this.host.takeDamage(mob.id);
    const killId = randomUUID();
    for (let wait = 250; ; wait = Math.min(wait * 2, 30_000)) {
      try {
        // Returns the id on record: ours also when an earlier try was written and only its answer got lost.
        const record = await first(pool, qb.insertInto(this.spec.table).values({ turn, kill_id: killId })
          .onConflict(oc => oc.column('turn').doUpdateSet({ turn })).returning('kill_id'));
        if (record!.kill_id !== killId) return;
        break;
      } catch (e) {
        console.error(`[room] kill not recorded in ${this.spec.table}, will retry:`, e);
        await sleep(wait);
      }
    }
    const fighters = [...(dealt?.keys() ?? [])];
    this.host.payKill(mob, finisherId, dealt);
    for (const id of fighters) void this.host.savePlayer(id); // the kill is on record: do not leave the reward to the next autosave
  }
}
