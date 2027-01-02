import type { Character } from './character.js';
import { readBag, type SoulPity, type SoulRing } from './soul-ring-rules.js';
import { baseMap } from './farm-rules.js';
import { VILLAGE_SPAWN } from './map-size.js';
import { normalizeOnboardingStep } from './onboarding-rules.js';
import type { Played } from './play-time.js';
import { isTower } from './tower-rules.js';
import { isTribulation, readAbsorbed, readPending } from './tribulation-rules.js';
import { MAPS } from './world.js';

export type TowerRun = { map: string; floor: number; before: { hp: number; mp: number }; timer: { clear(): void } };
export type TrialRun = { map: string; before: { hp: number; mp: number }; timers: { clear(): void }[] };

/**
 * Every Player property that is persisted by the room, carried across a session takeover, or both.
 * A key added here does not compile until PLAYER_RULES says how it loads, transfers and saves.
 */
export interface PlayerFields {
  map: string;
  channel: number; // of the map, see map-channels.ts
  channelMap: string;
  x: number;
  y: number;
  layer: number;
  cultivation: number;
  spiritStones: number;
  kills: number;
  boneShare: number;
  honor: number;
  artifact: string;
  meditation: { day: string; gained: number };
  huntDay: string;
  huntUsed: number;
  trialSeconds: number;
  dungeonSeconds: number;
  dungeonChestState: string;
  dungeonMinions: number;
  onboardingStep: number;
  visitedMaps: Set<string>;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
  lastCombatAt: number;
  dialogueBlockedUntil: number;
  npcSafeBlockedUntil: number;
  staffHealUntil: number;
  brushHealUntil: number;
  hitId?: string;
  // Kept across a session takeover: a tab reload within 4s of arriving through a portal keeps the remaining grace.
  portalSafeUntil: number;
  portalSafeMap: string;
  lastMove: number;
  meditatedMs: number;
  pendingDaily: { stamp: string; id: 'hunt' | 'dungeon'; map?: string }[];
  pendingItems: Record<string, number>;
  appliedPill?: string;
  pendingPill?: { id: string; defeats: number };
  defeats: number;
  soulRings: SoulRing[];
  soulRingHold: SoulRing[];
  soulPity: SoulPity;
  pendingRings: SoulRing[];
  soulAbsorbed: SoulRing[];
  kienTuongMs: number;
  woundUntil: number;
  pendingTrial?: import('./tribulation-rules.js').PendingTrial;
}

export type LoadContext = {
  hit?: { hit_id: string; hp: number; mp: number; last_combat_at: number };
};

export type TakeoverContext = {
  isDown: boolean;
};

export type SaveContext = {
  /** Fields read after the row lock: a hit, a fight or a portal may change them while the save waits for it. */
  fieldBefore?: { hp: number; mp: number };
  live: Pick<PlayerFields, 'map' | 'hp' | 'mp' | 'lastCombatAt' | 'dialogueBlockedUntil' | 'npcSafeBlockedUntil' | 'staffHealUntil' | 'brushHealUntil' | 'visitedMaps'>;
  towerBefore?: { hp: number; mp: number };
  challengeBefore?: { hp: number; mp: number };
};

export type FieldRule = {
  /** How the field transfers to a new session on takeover. */
  takeover: 'copy' | 'max' | ((p: PlayerFields, old: PlayerFields, ctx: TakeoverContext) => void);
  /** Read from DB Character on join. */
  load?: (p: PlayerFields, c: Character, ctx: LoadContext) => void;
  /** Write into DB Character.state on room save. */
  save?: (snap: PlayerFields, c: Character, ctx: SaveContext) => void;
  /** Run after applyStats() so maxHp / maxMp are known. */
  afterStats?: boolean;
  /** True for fields persisted via top-level columns or delta math rather than c.state. */
  persistedColumn?: boolean;
};

/**
 * Single source of truth for Player fields that load from DB, transfer on session takeover, or save in WorldRoom.
 * maxHp and maxMp are derived by applyStats. Order matters: visitedMaps reads the map loaded above it.
 * Note: `realm` is intentionally excluded from save (only API mutations change realm; the room uses adoptRealm).
 */
const PLAYER_RULES: Record<Exclude<keyof PlayerFields, 'maxHp' | 'maxMp'>, FieldRule> = {
  map: { takeover: 'copy', persistedColumn: true, load: (p, c) => { p.map = c.map; } },
  // Never saved: a reload of the tab stays in its channel, a new visit is placed again.
  channel: { takeover: 'copy' },
  channelMap: { takeover: 'copy' },
  x: { takeover: 'copy', persistedColumn: true, load: (p, c) => { p.x = c.x; } },
  y: { takeover: 'copy', persistedColumn: true, load: (p, c) => { p.y = c.y; } },
  layer: { takeover: 'copy', persistedColumn: true, load: (p, c) => { p.layer = c.layer; } },
  cultivation: { takeover: 'copy', persistedColumn: true, load: (p, c) => { p.cultivation = c.cultivation; } },
  spiritStones: { takeover: 'copy', persistedColumn: true, load: (p, c) => { p.spiritStones = c.spirit_stones; } },
  kills: {
    takeover: 'copy',
    load: (p, c) => { p.kills = c.state.stats.kills; },
    save: (snap, c) => { c.state.stats.kills = Math.max(c.state.stats.kills, snap.kills); },
  },
  boneShare: {
    takeover: 'copy',
    load: (p, c) => { p.boneShare = c.state.stats.boneShare; },
    save: (snap, c) => { c.state.stats.boneShare = snap.boneShare; },
  },
  honor: {
    takeover: 'copy',
    load: (p, c) => { p.honor = c.state.honor || 0; },
    save: (snap, c) => { c.state.honor = Math.max(Number(c.state.honor) || 0, snap.honor); },
  },
  artifact: {
    takeover: 'copy',
    load: (p, c) => { if (c.state.artifact) p.artifact = c.state.artifact; },
    save: (snap, c) => { c.state.artifact = snap.artifact; },
  },
  meditation: {
    takeover: 'copy',
    load: (p, c) => { p.meditation = c.state.meditation; },
    save: (snap, c) => { if (snap.meditation.day === c.state.meditation.day) c.state.meditation = snap.meditation; },
  },
  huntDay: { takeover: 'copy', load: (p, c) => { p.huntDay = c.state.hunt.day; } },
  huntUsed: {
    takeover: 'copy',
    load: (p, c) => { p.huntUsed = c.state.hunt.gained; },
    save: (snap, c) => { if (snap.huntDay === c.state.hunt.day) c.state.hunt.gained = snap.huntUsed; },
  },
  trialSeconds: { takeover: 'copy' },
  dungeonSeconds: { takeover: 'copy' },
  dungeonChestState: { takeover: 'copy' },
  dungeonMinions: { takeover: 'copy' },
  onboardingStep: {
    takeover: 'max',
    load: (p, c) => { p.onboardingStep = normalizeOnboardingStep(c.onboarding_step); },
  },
  visitedMaps: {
    load: (p, c) => {
      if (Array.isArray(c.state.visitedMaps)) {
        for (const id of c.state.visitedMaps) if (typeof id === 'string' && Object.hasOwn(MAPS, id)) p.visitedMaps.add(id);
      }
      p.visitedMaps.add(baseMap(p.map));
    },
    takeover: (p, old) => { for (const id of old.visitedMaps) p.visitedMaps.add(id); },
    save: (_snap, c, ctx) => { c.state.visitedMaps = [...ctx.live.visitedMaps]; },
  },
  hitId: {
    afterStats: true,
    takeover: 'copy',
    load: (p, _c, ctx) => { p.hitId = ctx.hit?.hit_id; },
  },
  lastCombatAt: {
    afterStats: true,
    takeover: 'copy',
    load: (p, c, ctx) => { p.lastCombatAt = (ctx.hit ? ctx.hit.last_combat_at : c.state.vitals?.lastCombatAt) ?? 0; },
    save: (_snap, c, ctx) => { c.state.vitals.lastCombatAt = ctx.live.lastCombatAt; },
  },
  dialogueBlockedUntil: {
    takeover: 'copy',
    load: (p, c) => { p.dialogueBlockedUntil = c.state.vitals?.dialogueBlockedUntil ?? 0; },
    save: (_snap, c, ctx) => { c.state.vitals.dialogueBlockedUntil = ctx.live.dialogueBlockedUntil; },
  },
  staffHealUntil: {
    takeover: 'copy',
    load: (p, c) => { p.staffHealUntil = c.state.vitals?.staffHealUntil ?? 0; },
    save: (_snap, c, ctx) => { c.state.vitals.staffHealUntil = ctx.live.staffHealUntil; },
  },
  brushHealUntil: {
    takeover: 'copy',
    load: (p, c) => { p.brushHealUntil = c.state.vitals?.brushHealUntil ?? 0; },
    save: (_snap, c, ctx) => { c.state.vitals.brushHealUntil = ctx.live.brushHealUntil; },
  },
  npcSafeBlockedUntil: {
    takeover: 'copy',
    load: (p, c) => { p.npcSafeBlockedUntil = c.state.vitals?.npcSafeBlockedUntil ?? 0; },
    save: (_snap, c, ctx) => { c.state.vitals.npcSafeBlockedUntil = ctx.live.npcSafeBlockedUntil; },
  },
  hp: {
    afterStats: true,
    load: (p, c, ctx) => {
      const vitals = ctx.hit ? ctx.hit : c.state.vitals;
      p.hp = Math.max(0, Math.min(vitals?.hp ?? p.maxHp, p.maxHp));
    },
    takeover: (p, old, ctx) => { p.hp = ctx.isDown ? 0 : Math.min(old.hp, p.maxHp); },
    save: (_snap, c, ctx) => {
      const vitals = ctx.fieldBefore || (isTower(ctx.live.map) && ctx.towerBefore) || (isTribulation(ctx.live.map) && ctx.challengeBefore) || ctx.live;
      c.state.vitals.hp = vitals.hp;
    },
  },
  mp: {
    afterStats: true,
    load: (p, c, ctx) => {
      const vitals = ctx.hit ? ctx.hit : c.state.vitals;
      p.mp = Math.max(0, Math.min(vitals?.mp ?? p.maxMp, p.maxMp));
    },
    takeover: (p, old) => { p.mp = Math.min(old.mp, p.maxMp); },
    save: (_snap, c, ctx) => {
      const vitals = ctx.fieldBefore || (isTower(ctx.live.map) && ctx.towerBefore) || (isTribulation(ctx.live.map) && ctx.challengeBefore) || ctx.live;
      c.state.vitals.mp = vitals.mp;
    },
  },
  // Room-only fields that transfer across a session takeover without being saved on their own.
  portalSafeUntil: { takeover: 'copy' },
  portalSafeMap: { takeover: 'copy' },
  lastMove: { takeover: 'copy' },
  meditatedMs: { takeover: 'copy' },
  pendingDaily: { takeover: 'copy' },
  pendingItems: { takeover: 'copy' },
  appliedPill: { takeover: 'copy' },
  pendingPill: { takeover: 'copy' },
  defeats: { takeover: 'copy' },
  soulRings: {
    takeover: 'copy',
    load: (p, c) => { p.soulRings = readBag(c.state).rings; },
    save: (snap, c) => { c.state.soulRings = snap.soulRings; },
  },
  soulRingHold: {
    takeover: 'copy',
    load: (p, c) => { p.soulRingHold = readBag(c.state).hold; },
    save: (snap, c) => { c.state.soulRingHold = snap.soulRingHold; },
  },
  soulPity: {
    takeover: 'copy',
    load: (p, c) => { p.soulPity = readBag(c.state).pity; },
    save: (snap, c) => { c.state.soulPity = snap.soulPity; },
  },
  pendingRings: { takeover: 'copy' },
  soulAbsorbed: {
    takeover: 'copy',
    load: (p, c) => { p.soulAbsorbed = readAbsorbed(c.state.soulAbsorbed ?? c.state.absorbedRings); },
    save: (snap, c) => { c.state.soulAbsorbed = snap.soulAbsorbed; c.state.absorbedRings = snap.soulAbsorbed; },
  },
  kienTuongMs: {
    takeover: 'max',
    load: (p, c) => { p.kienTuongMs = Math.max(0, Math.floor(Number(c.state.kienTuongMs) || (c.state.kienTuong ? 60_000 : 0))); },
    save: (snap, c) => { c.state.kienTuongMs = Math.max(Number(c.state.kienTuongMs) || 0, snap.kienTuongMs); },
  },
  woundUntil: {
    takeover: 'copy',
    load: (p, c) => { const until = Number(c.state.woundUntil) || Number(c.state.tribulationWoundUntil) || 0; p.woundUntil = until > Date.now() ? until : 0; },
    save: (snap, c) => { c.state.woundUntil = snap.woundUntil > Date.now() ? snap.woundUntil : 0; },
  },
  pendingTrial: {
    takeover: 'copy',
    load: (p, c) => { p.pendingTrial = readPending(c.state.tribulationTrial); },
    save: (snap, c, ctx) => {
      if (isTribulation(ctx.live.map) && snap.pendingTrial) c.state.tribulationTrial = snap.pendingTrial;
      else if (!snap.pendingTrial) delete c.state.tribulationTrial;
    },
  },
};

export const PLAYER_FIELDS = Object.entries(PLAYER_RULES).map(([key, rule]) => ({ key: key as keyof PlayerFields, ...rule }));

export function loadPlayerFields(p: PlayerFields, c: Character, ctx: LoadContext, afterStats = false) {
  for (const spec of PLAYER_FIELDS) {
    if (Boolean(spec.afterStats) === afterStats) spec.load?.(p, c, ctx);
  }
}

export function takeoverPlayerFields(p: PlayerFields, old: PlayerFields, ctx: TakeoverContext, afterStats = false) {
  for (const spec of PLAYER_FIELDS) {
    if (Boolean(spec.afterStats) !== afterStats) continue;
    if (spec.takeover === 'copy') (p as unknown as Record<string, unknown>)[spec.key] = old[spec.key];
    else if (spec.takeover === 'max') (p as unknown as Record<string, unknown>)[spec.key] = Math.max(Number(p[spec.key]), Number(old[spec.key]));
    else spec.takeover(p, old, ctx);
  }
}

export function snapshotPlayerFields(p: PlayerFields): PlayerFields {
  const snap = {} as Record<string, unknown>;
  for (const spec of PLAYER_FIELDS) {
    const val = p[spec.key];
    snap[spec.key] = val instanceof Set ? new Set(val) : val;
  }
  return snap as unknown as PlayerFields;
}

export function savePlayerFields(snap: PlayerFields, c: Character, ctx: SaveContext) {
  c.state.vitals = {};
  for (const spec of PLAYER_FIELDS) spec.save?.(snap, c, ctx);
}

export function savePosition(live: Pick<PlayerFields, 'map' | 'x' | 'y'>, dungeonExit?: { map: string; x: number; y: number }): [string, number, number] {
  const at = live.map.startsWith('bicanh:') ? dungeonExit ?? { map: 'village', ...VILLAGE_SPAWN } : live;
  return [at.map, Math.round(at.x), Math.round(at.y)];
}

/**
 * Per-session tables in WorldRoom. Keeping them together ensures takeover transfer
 * and onLeave cleanup stay in one place.
 */
export class SessionTables {
  cooldowns = new Map<string, Map<string, number>>(); // sessionId -> (action -> timestamp)
  play = new Map<string, Played>(); // sessionId -> connected time not yet written
  monsterDamage = new Map<string, Map<string, number>>(); // monsterId -> (sessionId -> damage since full HP)
  chatTimes = new Map<string, number[]>(); // sessionId -> chat timestamps in rate-limit window
  syncTimes = new Map<string, number>(); // sessionId -> last syncState timestamp
  disconnectedAt = new Map<string, number>(); // sessionId -> drop timestamp during grace period
  expelled = new Map<string, string>(); // sessionId -> reason why reconnect is forbidden
  dungeonReturn = new Map<string, { map: string; x: number; y: number }>(); // sessionId -> pos before dungeon/tower
  dungeonClaimed = new Set<string>(); // sessionId that opened the dungeon chest
  towerRuns = new Map<string, TowerRun>(); // sessionId -> active tower floor
  trialRuns = new Map<string, TrialRun>(); // sessionId -> active tribulation trial
  npcTalked = new Map<string, Set<string>>(); // sessionId -> npcIds rewarded for first talk
  savedBase = new Map<string, { spiritStones: number; cultivation: number }>(); // sessionId -> DB baseline

  cooldownAt(sessionId: string, action: string): number {
    return this.cooldowns.get(sessionId)?.get(action) ?? 0;
  }

  setCooldown(sessionId: string, action: string, at: number) {
    let map = this.cooldowns.get(sessionId);
    if (!map) { map = new Map(); this.cooldowns.set(sessionId, map); }
    map.set(action, at);
  }

  /** Transfers session-keyed state from oldSession to newSession on takeover. */
  transfer(oldSession: string, newSession: string) {
    const move = <T>(map: Map<string, T>) => {
      const v = map.get(oldSession);
      if (v !== undefined) map.set(newSession, v);
      map.delete(oldSession);
    };
    move(this.chatTimes);
    move(this.dungeonReturn);
    move(this.towerRuns);
    move(this.trialRuns);
    move(this.cooldowns);
    move(this.savedBase);
    move(this.play);
    if (this.dungeonClaimed.delete(oldSession)) this.dungeonClaimed.add(newSession);
    this.monsterDamage.forEach(dealt => {
      const dmg = dealt.get(oldSession);
      if (dmg !== undefined) {
        dealt.set(newSession, (dealt.get(newSession) || 0) + dmg);
        dealt.delete(oldSession);
      }
    });
    this.syncTimes.delete(oldSession);
    this.disconnectedAt.delete(oldSession);
    this.npcTalked.delete(oldSession);
  }

  /** Drops monster damage recorded for sessionId (called before the final save). */
  dropDamage(sessionId: string) {
    this.monsterDamage.forEach((dealt, monsterId) => {
      dealt.delete(sessionId);
      if (!dealt.size) this.monsterDamage.delete(monsterId);
    });
  }

  /** Clears all per-session state when a session leaves permanently. */
  clear(sessionId: string) {
    this.dropDamage(sessionId);
    this.chatTimes.delete(sessionId);
    this.expelled.delete(sessionId);
    this.syncTimes.delete(sessionId);
    this.disconnectedAt.delete(sessionId);
    this.npcTalked.delete(sessionId);
    this.savedBase.delete(sessionId);
    this.dungeonReturn.delete(sessionId);
    this.dungeonClaimed.delete(sessionId);
    this.towerRuns.get(sessionId)?.timer.clear();
    this.towerRuns.delete(sessionId);
    for (const timer of this.trialRuns.get(sessionId)?.timers ?? []) timer.clear();
    this.trialRuns.delete(sessionId);
    this.cooldowns.delete(sessionId);
    this.play.delete(sessionId);
  }
}
