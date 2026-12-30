import type { Character } from './character.js';
import { baseMap } from './farm-rules.js';
import { VILLAGE_SPAWN } from './map-size.js';
import { normalizeOnboardingStep } from './onboarding-rules.js';
import { isTower } from './tower-rules.js';
import { MAPS } from './world.js';

export type TowerRun = { map: string; floor: number; before: { hp: number; mp: number }; timer: { clear(): void } };

/**
 * Every Player property that is persisted by the room, carried across a session takeover, or both.
 * Adding a field here automatically wires it into join load, session takeover, and room save.
 */
export interface PlayerFields {
  map: string;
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
  onboardingStep: number;
  visitedMaps: Set<string>;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
  lastCombatAt: number;
  dialogueBlockedUntil: number;
  npcSafeBlockedUntil: number;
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
}

export type LoadContext = {
  hit?: { hit_id: string; hp: number; mp: number; last_combat_at: number };
};

export type TakeoverContext = {
  isDown: boolean;
};

export type SaveContext = {
  live: Pick<PlayerFields, 'map' | 'x' | 'y' | 'layer' | 'hp' | 'mp'>;
  dungeonExit?: { map: string; x: number; y: number };
  towerBefore?: { hp: number; mp: number };
};

export type FieldSpec<K extends keyof PlayerFields = keyof PlayerFields> = {
  key: K;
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

function field<K extends keyof PlayerFields>(spec: FieldSpec<K>): FieldSpec<keyof PlayerFields> {
  return spec as FieldSpec<keyof PlayerFields>;
}

/**
 * Single source of truth for Player fields that load from DB, transfer on session takeover, or save in WorldRoom.
 * Note: `realm` is intentionally excluded from save (only API mutations change realm; the room uses adoptRealm).
 */
export const PLAYER_FIELDS: readonly FieldSpec[] = [
  field({ key: 'map', takeover: 'copy', persistedColumn: true, load: (p, c) => { p.map = c.map; } }),
  field({ key: 'x', takeover: 'copy', persistedColumn: true, load: (p, c) => { p.x = c.x; } }),
  field({ key: 'y', takeover: 'copy', persistedColumn: true, load: (p, c) => { p.y = c.y; } }),
  field({ key: 'layer', takeover: 'copy', persistedColumn: true, load: (p, c) => { p.layer = c.layer; } }),
  field({ key: 'cultivation', takeover: 'copy', persistedColumn: true, load: (p, c) => { p.cultivation = c.cultivation; } }),
  field({ key: 'spiritStones', takeover: 'copy', persistedColumn: true, load: (p, c) => { p.spiritStones = c.spirit_stones; } }),
  field({
    key: 'kills',
    takeover: 'copy',
    load: (p, c) => { p.kills = c.state.stats.kills; },
    save: (snap, c) => { c.state.stats.kills = Math.max(c.state.stats.kills, snap.kills); },
  }),
  field({
    key: 'boneShare',
    takeover: 'copy',
    load: (p, c) => { p.boneShare = c.state.stats.boneShare; },
    save: (snap, c) => { c.state.stats.boneShare = snap.boneShare; },
  }),
  field({
    key: 'honor',
    takeover: 'copy',
    load: (p, c) => { p.honor = c.state.honor || 0; },
    save: (snap, c) => { c.state.honor = Math.max(Number(c.state.honor) || 0, snap.honor); },
  }),
  field({
    key: 'artifact',
    takeover: 'copy',
    load: (p, c) => { if (c.state.artifact) p.artifact = c.state.artifact; },
    save: (snap, c) => { c.state.artifact = snap.artifact; },
  }),
  field({
    key: 'meditation',
    takeover: 'copy',
    load: (p, c) => { p.meditation = c.state.meditation; },
    save: (snap, c) => { if (snap.meditation.day === c.state.meditation.day) c.state.meditation = snap.meditation; },
  }),
  field({
    key: 'onboardingStep',
    takeover: 'max',
    load: (p, c) => { p.onboardingStep = normalizeOnboardingStep(c.onboarding_step); },
  }),
  field({
    key: 'visitedMaps',
    load: (p, c) => {
      if (Array.isArray(c.state.visitedMaps)) {
        for (const id of c.state.visitedMaps) if (typeof id === 'string' && Object.hasOwn(MAPS, id)) p.visitedMaps.add(id);
      }
      p.visitedMaps.add(baseMap(p.map));
    },
    takeover: (p, old) => { for (const id of old.visitedMaps) p.visitedMaps.add(id); },
    save: (snap, c) => { c.state.visitedMaps = [...snap.visitedMaps]; },
  }),
  field({
    key: 'hitId',
    afterStats: true,
    takeover: 'copy',
    load: (p, _c, ctx) => { p.hitId = ctx.hit?.hit_id; },
  }),
  field({
    key: 'lastCombatAt',
    afterStats: true,
    takeover: 'copy',
    load: (p, c, ctx) => { p.lastCombatAt = (ctx.hit ? ctx.hit.last_combat_at : c.state.vitals?.lastCombatAt) ?? 0; },
    save: (snap, c) => { c.state.vitals.lastCombatAt = snap.lastCombatAt; },
  }),
  field({
    key: 'dialogueBlockedUntil',
    takeover: 'copy',
    load: (p, c) => { p.dialogueBlockedUntil = c.state.vitals?.dialogueBlockedUntil ?? 0; },
    save: (snap, c) => { c.state.vitals.dialogueBlockedUntil = snap.dialogueBlockedUntil; },
  }),
  field({
    key: 'npcSafeBlockedUntil',
    takeover: 'copy',
    load: (p, c) => { p.npcSafeBlockedUntil = c.state.vitals?.npcSafeBlockedUntil ?? 0; },
    save: (snap, c) => { c.state.vitals.npcSafeBlockedUntil = snap.npcSafeBlockedUntil; },
  }),
  field({
    key: 'hp',
    afterStats: true,
    load: (p, c, ctx) => {
      const vitals = ctx.hit ? ctx.hit : c.state.vitals;
      p.hp = Math.max(0, Math.min(vitals?.hp ?? p.maxHp, p.maxHp));
    },
    takeover: (p, old, ctx) => { p.hp = ctx.isDown ? 0 : Math.min(old.hp, p.maxHp); },
    save: (_snap, c, ctx) => {
      const vitals = (isTower(ctx.live.map) && ctx.towerBefore) || ctx.live;
      c.state.vitals.hp = vitals.hp;
    },
  }),
  field({
    key: 'mp',
    afterStats: true,
    load: (p, c, ctx) => {
      const vitals = ctx.hit ? ctx.hit : c.state.vitals;
      p.mp = Math.max(0, Math.min(vitals?.mp ?? p.maxMp, p.maxMp));
    },
    takeover: (p, old) => { p.mp = Math.min(old.mp, p.maxMp); },
    save: (_snap, c, ctx) => {
      const vitals = (isTower(ctx.live.map) && ctx.towerBefore) || ctx.live;
      c.state.vitals.mp = vitals.mp;
    },
  }),
  // Room-only fields that transfer across a session takeover without being saved on their own.
  field({ key: 'portalSafeUntil', takeover: 'copy' }),
  field({ key: 'portalSafeMap', takeover: 'copy' }),
  field({ key: 'lastMove', takeover: 'copy' }),
  field({ key: 'meditatedMs', takeover: 'copy' }),
  field({ key: 'pendingDaily', takeover: 'copy' }),
  field({ key: 'pendingItems', takeover: 'copy' }),
  field({ key: 'appliedPill', takeover: 'copy' }),
  field({ key: 'pendingPill', takeover: 'copy' }),
  field({ key: 'defeats', takeover: 'copy' }),
];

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
  monsterDamage = new Map<string, Map<string, number>>(); // monsterId -> (sessionId -> damage since full HP)
  chatTimes = new Map<string, number[]>(); // sessionId -> chat timestamps in rate-limit window
  syncTimes = new Map<string, number>(); // sessionId -> last syncState timestamp
  disconnectedAt = new Map<string, number>(); // sessionId -> drop timestamp during grace period
  expelled = new Map<string, string>(); // sessionId -> reason why reconnect is forbidden
  dungeonReturn = new Map<string, { map: string; x: number; y: number }>(); // sessionId -> pos before dungeon/tower
  dungeonClaimed = new Set<string>(); // sessionId that opened the dungeon chest
  towerRuns = new Map<string, TowerRun>(); // sessionId -> active tower floor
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
    move(this.cooldowns);
    move(this.savedBase);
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
    this.cooldowns.delete(sessionId);
  }
}
