import { dailyQuests } from './daily-quests.js';
import { seasonAt } from './rules.js';
import type { Client } from '@colyseus/core';
import type { Request } from 'express';
import { sql, type Updateable } from 'kysely';
import type { PoolClient } from 'pg';
import { pool } from './db.js';
import { first, now, qb, run, type DB } from './query.js';
import { appearanceOf } from './appearance.js';
import { newFarm } from './farm-rules.js';
import { GEAR } from './shop-rules.js';
import { currentSect } from './sects.js';
import { normalizeOnboardingStep } from './onboarding-rules.js';
import { absorbGranted, grantPassed, readBag, writeBag } from './soul-ring-rules.js';

/** An error whose message is safe to show to the player. Everything else becomes a generic 500. */
export class GameError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export interface Character {
  id: string; user_id: string; name: string; gender: string; weapon: string;
  map: string; x: number; y: number; realm: string; layer: number;
  cultivation: number; spirit_stones: number; onboarding_step: number; state: any;
}

/**
 * Hooks of characters currently in the world, by character id. REST calls flush the room's unsaved
 * gains before reading the row and make the room reload it afterwards, so neither overwrites the other.
 * shortcut: works for one server process, move to Redis pub/sub when running more than one.
 */
export const onlineCharacters = new Map<string, {
  sessionId: string;
  readonly contacts: { friends: string[]; guildId: string | null; blocked: Set<string>; mutedUntil: number };
  chatClient(): Client | undefined;
  activityPosition?(): { map: string; x: number; y: number } | undefined;
  flush(): Promise<void>;
  reload(): Promise<void>;
  waitForHits(): Promise<void>;
  withLockAndSave<T>(fn: () => Promise<T>): Promise<T>;
  preparePill(id: string): () => boolean;
  startTribulation?(): Promise<{ started: true; durationMs: number }>;
  skillLocked?(): boolean;
  /** The arena the player fights other players in, '' anywhere else. See arenaName(). */
  arena(): string;
  canHeal(): boolean;
  heal(): void;
  isFull(): boolean;
  /** Drops the session without saving: the character no longer exists. */
  remove(): void;
  /** Puts the player out of the world for good, also one who is only waiting to reconnect. */
  kick(reason: string): void;
}>();

const characterLocks = new Map<string, Promise<void>>();
/** One at a time per character, across all rooms: two joins, or a join and a password change, can race. */
export function withCharacterLock<T>(characterId: string, fn: () => Promise<T>): Promise<T> {
  const prev = characterLocks.get(characterId) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const stored = run.then(() => undefined, () => undefined);
  characterLocks.set(characterId, stored);
  void stored.then(() => { if (characterLocks.get(characterId) === stored) characterLocks.delete(characterId); });
  return run;
}

export async function tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally { client.release(); }
}

/** Day and ISO-week stamps in Vietnam time, so quests reset at local midnight / Monday. */
export function periodStamps(now = Date.now()) {
  const d = new Date(now + 7 * 3600_000);
  const day = d.toISOString().slice(0, 10);
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - (d.getUTCDay() || 7)));
  const week = Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 86400_000 + 1) / 7);
  return { daily: day, weekly: `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}` };
}

/** Fills missing state keys and starts a new quest period (baseline = counters at that moment). */
export function withDefaults(c: Character): Character {
  const s = (c.state ??= {});
  for (const key of ['inventory', 'stats', 'quests', 'cooldowns']) s[key] ??= {};
  for (const key of ['titles', 'mounts', 'wings', 'friends', 'origins', 'hoaPhamDone']) s[key] ??= [];
  s.equipment ??= {
    weapon: { name: 'Thanh Phong Kiếm', grade: 'Phàm Khí', plus: 0, atk: 5 },
    armor: { name: 'Thanh Sam Giáp', grade: 'Phàm Khí', plus: 0, hp: 20 },
    boots: { name: 'Linh Phong Ngoa', grade: 'Phàm Khí', plus: 0 },
    ring: { name: 'Ngưng Khí Giới', grade: 'Phàm Khí', plus: 0, atk: 2 },
  };
  const boots = s.equipment.boots, forged = GEAR['boots-linh'];
  if (boots?.name === forged.name) boots.atk ??= forged.atk; // forged before these boots had a stat
  if (s.sect) s.sect = currentSect(s.sect); // contribution stays: only the name moved
  s.daoAnh ??= ['Lâm Nghịch', 'Uyển Nhi'];
  s.story ??= { chapter: 1 };
  s.beasts ??= [
    { name: 'Văn Thú', stage: 'Ấu niên', level: 1, intimacy: 20 },
    { name: 'Lôi Oa', stage: 'Ấu niên', level: 1, intimacy: 10 },
  ];
  s.activeBeast ??= 'Văn Thú';
  s.appearance = appearanceOf(s.appearance);
  s.fashion ??= { owned: [], worn: {} };
  s.cave ??= { level: 1, plots: [null, null, null, null] };
  s.farm ??= newFarm();
  s.stats.kills ??= 0; s.stats.herbs ??= 0;
  s.stats.boneShare ??= s.stats.kills % 3; // before kills were shared, every third one gave a Thú Cốt
  const stamps = periodStamps();
  if (s.shop?.day !== stamps.daily) s.shop = { day: stamps.daily, bought: {} };
  if (s.pills?.day !== stamps.daily) s.pills = { day: stamps.daily, gained: 0 }; // cultivation from pills today
  if (s.meditation?.day !== stamps.daily) s.meditation = { day: stamps.daily, gained: 0 }; // cultivation from meditation today, written by the room
  if (s.hunt?.day !== stamps.daily) s.hunt = { day: stamps.daily, gained: 0 }; // cultivation from fighting paid in full today, written by the room
  if (s.activities?.day !== stamps.daily) s.activities = { day: stamps.daily, gained: 0, encounters: 0 }; // fishing, herbs, encounters today
  for (const kind of ['daily', 'weekly'] as const) {
    if (s.quests[kind]?.stamp !== stamps[kind]) {
      s.quests[kind] = { stamp: stamps[kind], kills: s.stats.kills, herbs: s.stats.herbs, claimed: false };
    }
  }
  const daily = s.quests.daily;
  // A legacy claim already paid the full daily budget.
  daily.tasks ??= dailyQuests(stamps.daily, c.realm, daily.claimed);
  c.onboarding_step = normalizeOnboardingStep(c.onboarding_step);
  writeBag(s, grantPassed(c.realm, readBag(s))); // passed rings once; soulRingGrant stops a second grant
  absorbGranted(c); // granted rings of slots already passed, once
  return c;
}

export async function myCharacterId(userId: string): Promise<string> {
  const mine = await first(pool, qb.selectFrom('characters').select('id').where('user_id', '=', userId).orderBy('created_at').limit(1));
  if (!mine) throw new GameError('Chưa có nhân vật', 404);
  return mine.id;
}

/** Locks rows in id order so two concurrent transfers cannot deadlock. */
export async function lockCharacters(client: PoolClient, ids: string[]): Promise<Map<string, Character>> {
  const found = new Map<string, Character>();
  for (const id of [...new Set(ids)].sort()) {
    const row = await first(client, qb.selectFrom('characters').selectAll().where('id', '=', id).forUpdate());
    if (!row) throw new GameError('Không tìm thấy nhân vật', 404);
    found.set(id, withDefaults(row));
  }
  return found;
}

/** Leaves a row alone that already holds these values: every API call saves, mostly with nothing new. */
export function updateCharacter(client: PoolClient, id: string, values: Updateable<DB['characters']>) {
  const columns = Object.keys(values).map(column => sql.ref(column));
  return run(client, qb.updateTable('characters').set({ ...values, updated_at: now }).where('id', '=', id)
    .where(sql<boolean>`(${sql.join(columns)}) is distinct from (${sql.join(Object.values(values))})`));
}

/**
 * Only call with a row obtained from lockCharacters in the same transaction. Compared with the stored row,
 * not with the locked copy: withDefaults may have started a quest period on it.
 */
export async function saveCharacter(client: PoolClient, c: Character) {
  await updateCharacter(client, c.id, {
    realm: c.realm, layer: c.layer, cultivation: c.cultivation, spirit_stones: c.spirit_stones,
    state: JSON.stringify(c.state), onboarding_step: normalizeOnboardingStep(c.onboarding_step),
  });
}

/** Runs fn with the player's row locked, then saves it. */
export async function withMyCharacter<T>(req: Request, fn: (c: Character, client: PoolClient) => T | Promise<T>, afterCommit?: () => void): Promise<T> {
  const id = await myCharacterId((req as any).userId);
  // Serialize live effects with saves and session takeover, but never nest flush/reload locks.
  const run = afterCommit ? async (commit: () => Promise<T>) => {
    const player = onlineCharacters.get(id);
    if (!player) throw new GameError('Cần vào game để thực hiện thao tác này');
    return player.withLockAndSave(async () => {
      const result = await commit();
      await player.waitForHits();
      afterCommit();
      return result;
    });
  } : undefined;
  return withCharacters([id], async (chars, client) => fn(chars.get(id)!, client), run);
}

/** Flushes online sessions, locks and saves all given characters, then lets the sessions it changed reload. */
export async function withCharacters<T>(ids: string[], fn: (chars: Map<string, Character>, client: PoolClient) => Promise<T>, run?: (commit: () => Promise<T>) => Promise<T>): Promise<T> {
  for (const id of new Set(ids)) await onlineCharacters.get(id)?.flush();
  // Reads must not trigger a reload: the client answers the room's syncState with GET /story, which would loop.
  const changed: string[] = [];
  const commit = () => tx(async (client) => {
    const chars = await lockCharacters(client, ids);
    const before = new Map([...chars].map(([id, c]) => [id, JSON.stringify(c)]));
    const result = await fn(chars, client);
    for (const [id, c] of chars) {
      await saveCharacter(client, c);
      if (JSON.stringify(c) !== before.get(id)) changed.push(id);
    }
    return result;
  });
  const out = await (run ? run(commit) : commit());
  for (const id of changed) await onlineCharacters.get(id)?.reload();
  return out;
}

/** Why a session of a deleted character is closed; the client shows it as it is. */
export const ACCOUNT_DELETED = 'Tài khoản đã được xóa';

/** Seller receives 95%; the 5% tax leaves the economy. */
export const afterTax = (price: number) => Math.floor(price * 0.95);

export function amount(value: unknown, min = 1): number {
  if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > 1_000_000_000) {
    throw new GameError(`Số lượng phải là số nguyên từ ${min}`);
  }
  return value as number;
}

export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) throw new GameError('id không hợp lệ');
  return value.toLowerCase();
}

export function text(value: unknown, label: string, max: number, min = 1): string {
  const s = typeof value === 'string' ? value.normalize('NFC').trim() : '';
  if (s.length < min || s.length > max) throw new GameError(`${label} phải dài ${min}–${max} ký tự`);
  return s;
}

/** Table lookup by client-supplied key that cannot reach Object.prototype. */
export function pick<T>(table: Record<string, T>, key: unknown, label: string): T {
  if (typeof key !== 'string' || !Object.hasOwn(table, key)) throw new GameError(`${label} không hợp lệ`);
  return table[key];
}

export function giveItem(c: Character, item: string, n = 1) {
  c.state.inventory[item] = (c.state.inventory[item] ?? 0) + n;
}

export function takeItem(c: Character, item: unknown, n = 1): string {
  if (typeof item !== 'string' || !Object.hasOwn(c.state.inventory, item) || c.state.inventory[item] < n) {
    throw new GameError(`Không đủ ${typeof item === 'string' ? item.slice(0, 40) : 'vật phẩm'} (cần ${n})`);
  }
  c.state.inventory[item] -= n;
  return item;
}

export function spendStones(c: Character, cost: number) {
  if (c.spirit_stones < cost) throw new GameError(`Không đủ linh thạch (cần ${cost})`);
  c.spirit_stones -= cost;
}

export const season = () => seasonAt(Date.now());

/** Throws while the named action is cooling down, otherwise starts its cooldown. */
export function cooldown(c: Character, action: string, ms: number) {
  const left = (c.state.cooldowns[action] ?? 0) - Date.now();
  if (left > 0) throw new GameError(`Còn ${Math.ceil(left / 1000)} giây mới làm lại được`, 429);
  c.state.cooldowns[action] = Date.now() + ms;
}

// Run before accepting connections. Legacy receipts already include a committed heal.
export async function recoverReservedPills() {
  // Finish cleanup if the process stopped between account deletion and session removal.
  await run(pool, qb.deleteFrom('damage_checkpoints as d')
    .where(eb => eb.not(eb.exists(eb.selectFrom('characters as c').select('c.id').whereRef('c.id', '=', 'd.character_id')))));
  const rows = await run(pool, qb.selectFrom('characters').select('id').where(sql<boolean>`state->'vitals'->>'pillReserved' = 'true'`));
  for (const { id } of rows) await recoverReservedPill(id);
}

export async function recoverReservedPill(id: string) {
  if (onlineCharacters.has(id)) return;
  await withCharacters([id], async (chars, client) => {
    const c = chars.get(id)!;
    const vitals = c.state.vitals;
    if (!vitals?.pillReserved || !vitals.pillId) return;
    // A hit recorded after live healing already includes the effect of this pill.
    const hit = await first(client, qb.selectFrom('damage_checkpoints').select('applied_pill').where('character_id', '=', id));
    if (hit?.applied_pill !== vitals.pillId) giveItem(c, 'Hồi Xuân Đan');
    delete vitals.pillId;
    delete vitals.pillReserved;
  });
}
