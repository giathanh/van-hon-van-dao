import { SPLASH, skillArea, splashMayHit, strikeSharePct, strikeTargets } from './skill-area.js';
import { soulBook, soulSlots, soulMultiplier, soulBonus, soulProcs } from './soul-skill-rules.js';
import { DOMAIN, canOpenDomain, domainStage, familyOf, FAMILY_TEXT, inOwnDomain, mayPull, pulledTo, r9TruePct, realmOf, strongestHeal, strongestSlow, strikeMultiplier, type OpenDomain } from './domain-rules.js';
import { monsterDefense } from './defense-rules.js';
import { CAMPS, FIELD, POINT, RADIUS, SIDES, arenaHealPct, arenaStats, distance, fieldReach, fieldTime, splitSides } from './battlefield.js';
import { CHIEF, ChiefDefense } from './chief-defense.js';
import { Duels } from './duel.js';
import { arenaName, duelRecordText, inDuel } from './duel-rules.js';
import { countStoryKill } from './story.js';
import { advanceDaily } from './daily-quests.js';
import { leaveParty, partyOf } from './party.js';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { maskBannedWords } from './text-filter.js';
import { VILLAGE_SPAWN } from './map-size.js';
import { Room, Client, ServerError } from '@colyseus/core';
import { Schema, MapSchema, ArraySchema, StateView, type, view } from '@colyseus/schema';
import { APPEARANCE, appearanceOf } from './appearance.js';
import { wornDaoAnh } from './dao-anh.js';
import { lookCode } from './fashion-rules.js';
import { MapChannels, PARTY_LIMIT, SWITCH_CALM_MS, SWITCH_COOLDOWN_MS, WORLD_CAPACITY, channelMonsterId, limitFor, sameChannel, zoneOf, type ChannelEntry } from './map-channels.js';
import { MonsterCamps } from './monster-camps.js';
import { CHIEFTAIN_SLAM, COUNTER_WINDOW_MS, Fight, kindHit, kindPay, reachTo, bodyOf, rearFactor, roleRules, type Role, type Tier } from './monster-kinds.js';
import { BOSS_RESPAWN_MS, DUNGEON, MAPS, MOB_RESPAWN_MS, MONSTER_CAMPS, MONSTERS, NPCS, PORTALS } from './world.js';
import { worldClock } from './clock.js';
import { placeOf } from './village-life.js';
import { assertNotBanned, verifyToken } from './auth.js';
import { ACCOUNT_DELETED, periodStamps, lockCharacters, recoverReservedPill, updateCharacter, myCharacterId, onlineCharacters, GameError, giveItem, tx, withCharacterLock, withCharacters, withDefaults } from './character.js';
import { ackEconomyNotices, openInbox } from './economy-notices.js';
import { countSaveError } from './metrics.js';
import { announcementState } from './announcement.js';
import { friendNames, readChat, routeChat } from './chat.js';
import { pool } from './db.js';
import { changed, first, qb, run } from './query.js';
import { viNumber } from './vi-format.js';
import { TOWER_REALM, TOWER_TIME_MS, floorFor, guardian, isTower } from './tower-rules.js';
import { Tribulations } from './tribulation-run.js';
import { CHALLENGE_MS, isTribulation, readAttempt, strikeDamage } from './tribulation-rules.js';
import { abortPending } from './tribulation.js';
import { recordFloor, towerBest } from './tower.js';
import { REALMS, baseStats } from './realms.js';
import { BASE_SPEED, computeBonus, derivedStats, guildBonusPct, partyBonusPct, realmOfMap } from './stats.js';
import { dungeonNote, pickByWeight, rollDrop } from './drops.js';
import { afterHuntPity, isSoulBeast, makeRing, readBag, receiveRing, rollDungeonRing, rollHuntDrop, takeHold, writeBag, type SoulPity, type SoulRing } from './soul-ring-rules.js';
import { FARM_MAP, baseMap } from './farm-rules.js';
import { canTake } from './passages.js';
import { canStand, clearStep, nearestGround, walk } from './terrain.js';
import { NearGrid } from './view-range.js';
import { BOSS_SHOT, COOLDOWN_MS, CUT_SKILLS, HOMING, HUNT_OVER_PCT, MEDITATE_PAY_MS, MEDITATE_REGEN, MONSTER_SIGHT, MONSTER_STEP_MS, NPC_SAFE_COMBAT_MS, NPC_SAFE_RADIUS, NPC_TALK_RANGE, PORTAL_SAFE_MS, PARTY_E, SKILLS, STAFF_HEAL, TOP_LAYER, artifactHealPct, artifactMpPct, canShoot, chaseSpeed, dungeonChest, dungeonHp, dungeonLevel, healAmount, healSkill, huntDailyCap, huntPay, killCultivation, layerNeed, layerReward, levelPct, meditationDailyCap, meditationGain, meleeDamage, mpRegen, splitReward, staffHealTargets, type Cast, type HealSkill } from './rules.js';
import { CONTROL, MonsterControl, strikeEffect } from './rules.js';
import { landDamage, resolveDamage, type Damage } from './damage-rules.js';
import { castStats } from './cast-rules.js';
import { OVER_TIME, Wounds, burstOf, splitOverTime, woundOf, type TickHit, type TicksMessage } from './damage-over-time.js';
import { BOSS_HOURS_TEXT, WORLD_BOSS, WORLD_BOSS_HP, WORLD_BOSS_HP_PER_EXTRA, WORLD_BOSS_ID, bossTurn, minutesUntil } from './world-boss.js';
import { NIGHT_HERB, STORM_BEAST, herbTurn, minutesTo, stormTurn } from './world-events.js';
import { ScheduledMonster, type ScheduledMonsterHost } from './scheduled-monster.js';
import { ONBOARDING_DONE, normalizeOnboardingStep } from './onboarding-rules.js';
import type { VfxMessage } from './vfx.js';
import { SessionTables, loadPlayerFields, savePlayerFields, savePosition, snapshotPlayerFields, takeoverPlayerFields } from './player-data.js';
import type { PlayerFields } from './player-data.js';
import { countPlayed, newPlayed, writePlayTime, type Played } from './play-time.js';
export { computeBonus };

// --- Hằng số dùng chung cho chat / reconnect / NPC quest ---
export const RECONNECT_GRACE_SECONDS = 30; // giữ player trong room 30s sau khi rớt mạng
export const STALE_SESSION_CODE = 4009; // an auto-rejoining tab's session number is older than the latest join
export const CHAT_RATE_LIMIT = { maxMessages: 5, windowMs: 5000 }; // tối đa 5 tin / 5 giây / session
export const NPC_TALK_REWARD = { spiritStones: 50, cultivation: 30 }; // thưởng lần đầu nói chuyện với mỗi NPC
export { NPC_TALK_RANGE };
export const MONSTER_LEASH_RANGE = 500; // quái xa điểm spawn quá mức này thì bỏ đuổi, quay về bãi
const TALK_PROTECTION_MS = 45_000;
const TALK_RENEW_WINDOW_MS = 10_000;
const TALK_REENTRY_MS = 12_000;
const MELEE_RANGE = 64;
const BOSS_ULT = { radius: 220, damage: 26, warningMs: 2500, everyMs: 12000, mapGapMs: 4500, triggerRange: 650 };
const DUNGEON_COOLDOWN_MS = 10 * 60_000; // tính từ lúc vào bí cảnh
const DUNGEON_CALL_MS = 20_000; // how long party members have to answer a call into the secret realm
const REST_DELAY_MS = 4000;
const ARTIFACT_COMBAT_MS = 10_000; // Nghịch Mệnh Châu chỉ cho tu vi khi vừa giao tranh trong khoảng này
const TICK_MS = 1100; // monsters act, players recover
const WOUND_STEP_MS = 250; // how often damage over time is looked at: ticks due within one step go out in one message
const DOWN_MS = 1200; // ngã xuống (hp = 0) rồi mới hồi sinh, đủ cho client diễn khung chết
const BOSS_HONOR = 10;
const WORLD_BOSS_HONOR = 30;
// Ghi điểm spawn (bãi) của quái phía server, không đồng bộ xuống client;
// AI dùng để leash quái về bãi khi bị kéo quá xa.
function markSpawn(m: Monster) {
  (m as any).spawnX = m.x; (m as any).spawnY = m.y; (m as any).returning = false;
}
const OWNER = 1; // view tag of the fields only the player themselves receives
export class Player extends Schema implements PlayerFields {
  visitedMaps = new Set(['village']);
  @type('string') name = 'Đạo hữu';
  @type('number') x = VILLAGE_SPAWN.x; @type('number') y = VILLAGE_SPAWN.y;
  @type('string') map = 'village';
  @type('number') channel = 0; // of the map, see map-channels.ts; only settleChannel() and switchChannel() set it
  channelMap = '';
  @type('string') realm = REALMS[0]; @type('number') layer = 1;
  @type('string') weapon = 'Kiếm';
  @view(OWNER) @type('string') soulBook = '';
  @view(OWNER) @type('string') skillBook = '{}'; // derived from state by applyStats, never saved by the room
  @type('number') hp = 120; @type('number') maxHp = 120;
  @view(OWNER) @type('number') mp = 80; @view(OWNER) @type('number') maxMp = 80;
  @view(OWNER) @type('number') cultivation = 0; @view(OWNER) @type('number') spiritStones = 50;
  @view(OWNER) @type('string') artifact = 'Nghịch Mệnh Châu';
  @view(OWNER) @type('number') honor = 0;
  @type('string') gender = 'nam'; @type('number') speed = 240;
  @type('string') mount = ''; @type('string') wing = ''; // đang cưỡi / đang bay, để mọi người cùng thấy
  @type('string') look = ''; // fashion worn, see lookCode()
  @type('string') daoAnh = ''; // Đạo Ảnh worn (save key), '' for the own body, see wornDaoAnh()
  @type('string') hair: string = APPEARANCE.hair[0]; @type('string') face: string = APPEARANCE.face[0]; @type('string') robe: string = APPEARANCE.robe[0]; // chosen when the character was made
  @view(OWNER) @type('number') bonus = 0; @view(OWNER) @type('number') power = 2; // the skill tooltip adds them to the base damage
  @view(OWNER) @type('number') huntUsed = 0; // cultivation from fighting paid in full on huntDay, see huntPay()
  @view(OWNER) @type('number') kills = 0; // the quest tracker shows it
  @view(OWNER) @type('number') sessionSeq = 0; // monotonic join number so a reloading tab knows whether a newer session took over
  @view(OWNER) @type('number') onboardingStep: number = ONBOARDING_DONE; // private to the owner; 0..5 while active, 6 when done or skipped
  @type('string') partyId = ''; @type('string') guildId: string | null = null; // the client shows who shares a party or guild
  @type('boolean') meditating = false; // everybody sees who sits
  @type('boolean') inDomain = false; // standing in their own Lĩnh Vực: splash and grownCast read this
  @type('number') domainUntil = 0;
  @type('number') domainRadius = 0;
  @type('string') domainFamily = '';
  @view(OWNER) @type('uint8') trialSeconds = 0;
  @view(OWNER) @type('uint16') dungeonSeconds = 0;
  @view(OWNER) @type('string') dungeonChestState = '';
  @view(OWNER) @type('uint8') dungeonMinions = 0;
  @view(OWNER) @type('string') yiJing = '';
  @type('boolean') guest = false;
  @type('string') banner = ''; // phe tại Huyết Sa
  @type('boolean') medal = false; // huy hiệu ngoại hình
  @type('string') duels = ''; // won, lost and drawn on Vấn Kiếm Đài, as the profile says it
  @type('string') staffHealState = 'ready'; // teammates need the marker, never the server timestamp
  // Không có @type nên chỉ tồn tại phía server
  huntDay = '';
  domainTimer?: { clear(): void };
  domainHealAt = 0;
  meditatedMs = 0; // towards the next payment
  baseSpeed = 240; // from mount and wings, without the haste of an `e`
  effect?: { until: number; cutMs?: number; guardPct?: number; hastePct?: number; timer: { clear(): void } }; // lasting part of `e`, gone with the visit
  meditation = { day: '', gained: 0 }; // cultivation from meditation today; replaced, never changed in place, so a running save keeps its copy
  lastCombatAt = 0;
  dialogue?: { npc: Npc; map: string; until: number };
  dialogueBlockedUntil = 0;
  npcSafeBlockedUntil = 0;
  staffHealUntil = 0;
  brushHealUntil = 0;
  partyGuard?: { until: number; pct: number };
  portalSafeUntil = 0;
  portalSafeMap = '';
  pendingDialogue?: symbol;
  defeats = 0;
  hitId?: string;
  appliedPill?: string;
  hits?: Promise<void>;
  retryingHit = false;
  pendingPill?: { id: string; defeats: number };
  lastMove = 0; moveBudget = 0;
  friends: string[] = [];
  blocked = new Set<string>(); blockedNames: string[] = []; mutedUntil = 0;
  guildLevel = 0;
  pendingDaily: { stamp: string; id: 'hunt' | 'dungeon'; map?: string }[] = [];
  boneShare = 0; // monsters counted towards the next Thú Cốt
  pendingItems: Record<string, number> = {}; // vật phẩm nhặt trong room, chưa ghi xuống DB
  soulRings: SoulRing[] = [];
  soulRingHold: SoulRing[] = [];
  soulPity: SoulPity = { hunt: 0, dungeon: 0 };
  pendingRings: SoulRing[] = [];
  soulAbsorbed: SoulRing[] = [];
  kienTuongMs = 0;
  @view(OWNER) @type('number') woundUntil = 0; // failure wound end, 0 when clear
  challengeHp = 0; // own challenge maximum while in bicanh:thienkiep-*, 0 elsewhere
  pendingTrial?: import('./tribulation-rules.js').PendingTrial;
}
export class Npc extends Schema {
  @type('string') id = ''; @type('string') name = ''; @type('string') role = '';
  @type('string') map = ''; @type('number') x = 0; @type('number') y = 0;
  @type('string') color = ''; @type('string') dialogue = '';
}
export class Monster extends Schema {
  @type('string') id = ''; @type('string') name = ''; @type('string') map = '';
  @type('number') level = 1; @type('number') hp = 1; @type('number') maxHp = 1;
  @type('number') x = 0; @type('number') y = 0; @type('boolean') alive = true; @type('boolean') boss = false;
  @type('string') status = '';
  @type('string') wounds = ''; // kinds of damage over time in it, see Wounds
  @type('string') tier: Tier | '' = ''; @type('string') role: Role | '' = ''; // '' on everything that is not from a camp, see monster-kinds.ts
  @type('boolean') hidden = false; // a lurker under its mark: nothing finds it until it comes out
  @type('number') facing = 90; // degrees, turns only for those with a soft back
  fight = new Fight(); // server only
  @type('number') shield = 0;
  @type('string') spikes = '';
  defenseClock = new ChiefDefense();
  resetFight() { this.defenseClock = new ChiefDefense(); this.shield = 0; this.spikes = ''; this.clearControl(); this.fight = new Fight(); }
  /** Damage of one of its blows or shots. */
  get blow() { return this.hit || kindHit(this, meleeDamage(this)); }
  control = new MonsterControl();
  get resistant() { return this.boss || this.tier === 'chieftain' || this.level >= CONTROL.resistantLevel; }
  private homing = false;
  get returning() { return this.homing; }
  set returning(value: boolean) {
    this.homing = value;
    if (value) this.clearControl();
  }
  clearControl() { this.control.clear(); this.status = ''; }
  movementFactor(now: number) {
    if (!this.status) return 1;
    this.status = this.control.label(now);
    return this.control.speed(this.resistant, now);
  }
  channel = 0; // server only: the map channel it lives in, 0 for all of them (world boss, event monsters)
  crowd = 1; // server only: how many people it was made for, its health and reward are that many times one player's
  hit = 0; // server only: damage of its blows where the level does not give it, see guardian()
}
export class Portal extends Schema {
  @type('string') id = ''; @type('string') map = ''; @type('number') x = 0; @type('number') y = 0;
  @type('string') to = ''; @type('number') tx = 0; @type('number') ty = 0; @type('string') label = '';
  @type('string') realm = ''; // the one to have over there, see realmOfMap(): clients know the monsters of their own map only
}
export class WorldState extends Schema {
  // @view(): a client receives only the entries added to its StateView, see WorldRoom.showNearby()
  @view() @type({ map: Player }) players = new MapSchema<Player>();
  @type([Npc]) npcs = new ArraySchema<Npc>();
  // By id and not an array: filtered arrays lose track of entries when one is removed (@colyseus/schema 5.0.53).
  // For the same reason never delete an id and set it again before the next patch.
  @view() @type({ map: Monster }) monsters = new MapSchema<Monster>();
  @type([Portal]) portals = new ArraySchema<Portal>();
  @type('boolean') bossHere = false; // the world boss is alive: every map is told, though only its own receives the monster
  @type('string') events = ''; // what is going on or coming up, as the screen says it
  @type('boolean') nightHerb = false; // the midnight herb is growing
  @type('string') announcement = ''; // the admins' announcement in force, as JSON (announcementState()): every map and every newcomer gets it
  @type('number') time = worldClock.now(); @type('number') timeSpeed = worldClock.speed; // the client counts on between updates
}
// A configured cluster has a single server process and one world. Colyseus
// reserves seats synchronously (including reconnects), then locks a full room.
// joinOrCreate would otherwise create another world when that happens.
let clusterWorld: WorldRoom | undefined;
export function clusterCapacity() {
  return clusterWorld?.hasReachedMaxClients() ? 'full' : 'online';
}

// Claim before installing timers or publishing state. A rejected room
// may also be disposed, so only the owner can release this reference.
function claimWorld(room: WorldRoom) {
  if (clusterWorld) {
    if (clusterCapacity() === 'full') throw new ServerError(409, 'Máy chủ đã đầy, vui lòng thử lại sau');
    throw new ServerError(409, 'Máy chủ đã có thế giới, hãy kết nối lại');
  }
  clusterWorld = room;
}
// Without a cluster several worlds may be made on purpose, but a full one never overflows into another
// in silence: nobody there could meet or chat with the friends they came for.
const openWorlds = new Set<WorldRoom>();
function refuseOverflow() {
  for (const world of openWorlds) {
    if (world.clients.length && world.hasReachedMaxClients()) throw new ServerError(409, 'Máy chủ đã đầy, vui lòng thử lại sau');
  }
}

export class WorldRoom extends Room<{ state: WorldState }> {
  maxClients = WORLD_CAPACITY;
  maxMessagesPerSecond = 60;
  // Trạng thái phía server (không đồng bộ xuống client), khóa theo sessionId
  // trừ sessionByCharacter khóa theo characterId.
  private characterIds = new Map<string, string>(); // sessionId -> characterId
  private sessionByCharacter = new Map<string, string>(); // characterId -> sessionId đang giữ nhân vật
  private sessions = new SessionTables();
  private readonly wounds = new Wounds<Monster>();
  private readonly channels = new MapChannels(Object.keys(MAPS));
  private firstChannel(map: string) { return this.channels.has(map) ? 1 : 0; } // of the monsters of world.ts
  private readonly camps = new MonsterCamps<Monster>(MONSTER_CAMPS.map(camp => ({ ...camp, channel: this.firstChannel(camp.map) })));
  private channelOpenings = 0; // makes the monster ids of every opened channel new
  private channelReadyAt = new Map<string, number>(); // dungeonKey() -> when this character may change channel again
  get cooldowns() { return this.sessions.cooldowns; }
  private get monsterDamage() { return this.sessions.monsterDamage; }
  private readonly scheduledHostRef = this.scheduledHost();
  private readonly worldBoss = new ScheduledMonster({
    id: WORLD_BOSS_ID,
    table: 'world_boss_kills',
    turn: bossTurn,
    template: { ...WORLD_BOSS, hp: WORLD_BOSS_HP, maxHp: WORLD_BOSS_HP, alive: true },
    hpPerExtraFighter: WORLD_BOSS_HP_PER_EXTRA,
    soonMessage: (turn, now) => `🐉 Boss thế giới ${WORLD_BOSS.name} sẽ xuất hiện ở ${MAPS[WORLD_BOSS.map as keyof typeof MAPS].name} sau ${minutesUntil(turn, now)} phút`,
    spawnMessage: () => `🐉 Boss thế giới ${WORLD_BOSS.name} đang ở ${MAPS[WORLD_BOSS.map as keyof typeof MAPS].name}!`,
    leaveMessage: () => `🐉 Boss thế giới ${WORLD_BOSS.name} đã rời đi`,
  }, this.scheduledHostRef);
  private readonly stormBeast = new ScheduledMonster({
    id: STORM_BEAST.id,
    table: 'storm_beast_kills',
    turn: stormTurn,
    template: { ...STORM_BEAST, maxHp: STORM_BEAST.hp, alive: true, boss: false },
    stayAcrossTurns: true,
    soonMessage: (turn, now) => `⚡ Sắp có giông ở ${MAPS[STORM_BEAST.map as keyof typeof MAPS].name}, ${STORM_BEAST.name} sẽ xuất hiện sau ${minutesTo(turn, now)} phút`,
    spawnMessage: () => `⚡ Giông nổi lên, ${STORM_BEAST.name} xuất hiện ở ${MAPS[STORM_BEAST.map as keyof typeof MAPS].name}!`,
    leaveMessage: () => `⚡ ${STORM_BEAST.name} đã lẩn mất`,
  }, this.scheduledHostRef);
  private eventsAnnounced = new Set<string>(); // notices already sent to the room
  private bossUltReadyAt = new Map<string, number>(); // bossId -> mốc được tung tuyệt kỹ tiếp theo
  private bossShotReadyAt = new Map<string, number>(); // bossId -> when it may throw again
  private mapUltReadyAt = new Map<string, number>(); // zoneOf(boss) -> mốc boss cùng map được báo vùng đỏ tiếp theo
  private dungeonReadyAt = new Map<string, number>(); // characterId (hoặc sessionId của khách) -> mốc được vào lại
  /** Open calls into the secret realm by party id. Holds character ids, so a new login keeps its answer. */
  private dungeonCalls = new Map<string, { from: string; accepted: Set<string>; waiting: Set<string>; timer: { clear(): void } }>();
  private readonly near = new NearGrid<Player | Monster>();
  private seen = new WeakMap<StateView, Set<Player | Monster>>(); // who each view holds besides its owner; goes with the view
  // Last save of characters that left while the database was failing, by character id. Static because
  // the room may be disposed before the write succeeds.
  // shortcut: memory only, lost if the server stops before the database is back; write it to disk if that ever happens.
  private static readonly unsaved = new Map<string, () => Promise<void>>();
  /** Call with the character lock held, so a join reads the row only after these gains are in it. */
  private async writeUnsaved(characterId: string) {
    await WorldRoom.unsaved.get(characterId)?.().catch((e) => { if (!(e instanceof GameError)) throw e; }); // GameError: the character is gone
    WorldRoom.unsaved.delete(characterId);
  }
  private async retryUnsaved(characterId: string) {
    for (let wait = 250; WorldRoom.unsaved.has(characterId); wait = Math.min(wait * 2, 30_000)) {
      await sleep(wait);
      await withCharacterLock(characterId, () => this.writeUnsaved(characterId))
        .catch((e) => { countSaveError(); console.error('[room] save after leaving failed, will retry:', characterId, e); });
    }
  }
  // Một message hỏng không được làm sập room của cả server.
  onUncaughtException(err: Error, method: string) {
    // Colyseus includes matchmaking options (including the token) in both errors.
    console.error('[room]', method, method === 'onJoin' || method === 'onCreate' ? err.message : err);
  }
  /** Every step and change of map, whoever makes it, reaches the views here, before anything of the new place is sent. */
  onBeforePatch() {
    this.state.bossHere = !!this.worldBoss.current()?.alive;
    this.state.announcement = announcementState();
    const now = Date.now();
    this.state.players.forEach((p, id) => {
      this.settleChannel(id, p); // whoever changed map by a way that did not do it at once
      const readyAt = this.dungeonReadyAt.get(this.dungeonKey(id)) ?? 0;
      p.dungeonSeconds = Math.max(0, Math.ceil((readyAt - now) / 1000));
      const trial = this.tribulations.runOf(id);
      p.trialSeconds = trial && !trial.done ? Math.max(0, Math.ceil((trial.startedAt + CHALLENGE_MS - now) / 1000)) : 0;
      const left = this.staffHealWait(p, id, now);
      p.staffHealState = left === Infinity ? 'unavailable' : left > 0 ? 'waiting' : 'ready';
    });
    this.near.sync(this.state.players, this.state.monsters);
    for (const client of this.clients) {
      const me = this.state.players.get(client.sessionId);
      if (me && this.near.stirred(me.map, me.channel)) this.showNearby(client);
    }
    this.near.settle();
  }
  /** Only from onBeforePatch(), or for a view just opened: nobody may leave a view and return to it within one patch.
   *  Who returns is sent whole, so health and life are those of now. Always without a tag: private fields stay with their owner. */
  private showNearby({ sessionId, view }: Client) {
    const me = this.state.players.get(sessionId); if (!me || !view) return;
    let seen = this.seen.get(view);
    if (!seen) this.seen.set(view, seen = new Set());
    this.near.update(me, seen, this.state.monsters.get(WORLD_BOSS_ID), e => { view.add(e); }, e => { view.remove(e); });
  }
  /** Starts from an empty view, also after a reconnection: the client then gets the full state again. */
  private openView(client: Client, p: Player) {
    client.view?.dispose();
    client.view = new StateView();
    client.view.add(p, OWNER);
    this.near.sync(this.state.players, this.state.monsters); // without settle(): the others still have to hear of what moved
    this.showNearby(client);
  }
  private addMonster(m: Monster) { markSpawn(m); this.state.monsters.set(m.id, m); }
  /** To everybody on the map in the channel of whoever acts; what the world boss does reaches them all. */
  private vfx(map: string, payload: Omit<VfxMessage, 'map'>) {
    const msg: VfxMessage = { ...payload, map };
    const at = { map, channel: (this.state.players.get(payload.fromId) ?? this.state.monsters.get(payload.fromId))?.channel };
    for (const c of this.clients) { const p = this.state.players.get(c.sessionId); if (p && sameChannel(p, at)) c.send('vfx', msg); }
  }
  /** Gives a player who came to another map their channel there. Call it right after setting `map`; onBeforePatch() does for the rest. */
  private settleChannel(sessionId: string, p: Player, client = this.clients.getById(sessionId)) {
    if (p.channelMap === p.map) return;
    const { opened, apart } = this.channels.enter(p, this.state.players.values());
    if (opened) this.stockChannel(p.map, p.channel);
    if (apart) client?.send('toast', `Kênh ${apart} có đồng đội của bạn đã đủ ${PARTY_LIMIT} người, bạn vào Kênh ${p.channel}`);
  }
  /** The monsters of a new channel: the same as in channel 1, under ids of their own. */
  private stockChannel(map: string, channel: number) {
    const opening = ++this.channelOpenings;
    for (const m of MONSTERS) if (m.map === map) this.addMonster(Object.assign(new Monster(), m, { id: channelMonsterId(m.id, channel, opening), channel }));
    this.camps.open(MONSTER_CAMPS.filter(camp => camp.map === map), channel, opening);
  }
  private closeChannels() {
    for (const { map, channel } of this.channels.close(this.state.players.values(), Date.now())) {
      this.camps.close(map, channel);
      this.removeRealm(map, channel);
    }
  }
  private sendChannels(client: Client, p: Player) {
    const list: ChannelEntry[] = !this.channels.has(p.map) ? [] : this.channels.count(p, this.state.players.values()).map(c => {
      const here = c.channel === p.channel;
      return { ...c, count: c.count + (here ? 1 : 0), limit: limitFor(c), here };
    });
    client.send('mapChannels', list);
  }
  /** Why this player may not change channel now, '' when they may. Never a way out of a blow or to fresh monsters. */
  private channelRefusal(sessionId: string, p: Player, now: number): string {
    if (this.isDown(p)) return 'Đang trọng thương, chờ hồi sinh';
    if (p.hits || p.retryingHit || now - p.lastCombatAt < SWITCH_CALM_MS) return `Đang giao chiến, hãy chờ ${SWITCH_CALM_MS / 1000} giây sau đòn cuối`;
    const waitMs = (this.channelReadyAt.get(this.dungeonKey(sessionId)) ?? 0) - now;
    if (waitMs > 0) return `Vừa đổi kênh xong, chờ thêm ${Math.ceil(waitMs / 1000)} giây`;
    if (this.isProtected(p, now)) return '';
    for (const m of this.state.monsters.values()) {
      if (m.alive && !m.hidden && sameChannel(m, p) && Math.hypot(m.x - p.x, m.y - p.y) <= (m.boss ? BOSS_ULT.triggerRange : MONSTER_SIGHT)) return `${m.name} đang ở gần, hãy đi xa hơn rồi đổi kênh`;
    }
    return '';
  }
  private switchChannel(client: Client, p: Player, to: unknown) {
    const now = Date.now(), refuse = (text: string) => this.reply(client, 'switchChannel', false, text);
    this.settleChannel(client.sessionId, p);
    if (!this.channels.has(p.map)) return refuse('Nơi này không chia kênh');
    const target = this.channels.count(p, this.state.players.values()).find(c => c.channel === to);
    if (!target) return refuse('Kênh này đã đóng');
    if (target.channel === p.channel) return refuse(`Bạn đang ở Kênh ${p.channel}`);
    const no = this.channelRefusal(client.sessionId, p, now); if (no) return refuse(no);
    if (target.count >= limitFor(target)) return refuse(`Kênh ${target.channel} đã đủ ${limitFor(target)} người`);
    p.channel = target.channel;
    p.meditating = false;
    p.portalSafeMap = p.map; p.portalSafeUntil = now + PORTAL_SAFE_MS; // monsters of that channel may stand right here
    this.channelReadyAt.set(this.dungeonKey(client.sessionId), now + SWITCH_COOLDOWN_MS);
    this.reply(client, 'switchChannel', true, `Đã sang Kênh ${p.channel}`);
  }
  /** Who joins a party while standing on the same map stays where they are, perhaps in a fight: say where the others are. */
  private tellPartyChannel(sessionId: string, p: Player) {
    if (!p.partyId || !this.channels.has(p.map) || p.channelMap !== p.map) return;
    const party = this.channels.count(p, this.state.players.values()).filter(c => c.friends);
    if (party.length && !party.some(c => c.channel === p.channel)) this.toast(sessionId, `Đồng đội đang ở Kênh ${party[0].channel} của bản đồ này, bấm tên kênh cạnh tên bản đồ để sang cùng`);
  }
  /** Direct answer to one request. The client shows it where the request was made: in the open panel, otherwise in the log. */
  private reply(client: Client, action: string, ok: boolean, text: string) { client.send('result', { action, ok, text }); }
  private toast(sessionId: string, message: string) { this.clients.getById(sessionId)?.send('toast', message); }
  private endDialogue(p: Player, now = Date.now()) {
    p.pendingDialogue = undefined;
    if (!p.dialogue) return;
    p.dialogueBlockedUntil = Math.max(p.dialogueBlockedUntil, Math.min(now, p.dialogue.until) + TALK_REENTRY_MS);
    p.dialogue = undefined;
  }
  private dialogueUntil(p: Player, now = Date.now()) {
    const talk = p.dialogue;
    if (!talk) return 0;
    if (now < talk.until && p.map === talk.map && !this.isDown(p)
      && Math.hypot(talk.npc.x - p.x, talk.npc.y - p.y) <= NPC_TALK_RANGE) return talk.until;
    this.endDialogue(p, now);
    return 0;
  }
  private inNpcSafeZone(p: Player, now = Date.now()): boolean {
    if (this.isDown(p) || now < p.npcSafeBlockedUntil) return false;
    const map = baseMap(p.map);
    return this.state.npcs.some(n => n.map === map && Math.hypot(n.x - p.x, n.y - p.y) <= NPC_SAFE_RADIUS);
  }
  private inPortalGrace(p: Player, now = Date.now()): boolean {
    return !this.isDown(p) && now < p.portalSafeUntil && p.map === p.portalSafeMap;
  }
  private isProtected(p: Player, now = Date.now(), shotChannel = p.channel): boolean {
    // Arrival grace blocks new shots. A shot launched before a channel switch still lands.
    return this.dialogueUntil(p, now) > 0 || this.inNpcSafeZone(p, now) || (shotChannel === p.channel && this.inPortalGrace(p, now));
  }
  private arrive(client: Client, p: Player, portal: typeof PORTALS[number], action: string) {
    this.endDialogue(p);
    this.endEffect(client.sessionId, p);
    p.meditating = false;
    p.map = portal.to === FARM_MAP ? `${FARM_MAP}:${this.characterIds.get(client.sessionId) ?? client.sessionId}` : portal.to;
    p.x = portal.tx; p.y = portal.ty;
    p.portalSafeMap = p.map;
    p.portalSafeUntil = Date.now() + PORTAL_SAFE_MS;
    p.visitedMaps.add(portal.to);
    this.settleChannel(client.sessionId, p);
    this.reply(client, action, true, 'Đã tới ' + MAPS[portal.to as keyof typeof MAPS].name);
  }
  /** Writes the connected time of these sessions, all in one query. */
  private writePlayed(sessionIds: Iterable<string>) {
    return writePlayTime([...sessionIds].flatMap((sessionId): [string, Played][] => {
      const characterId = this.characterIds.get(sessionId), played = this.sessions.play.get(sessionId);
      return characterId && played ? [[characterId, played]] : [];
    }));
  }
  private sendContacts(client: Client, p: Player) {
    client.send('chatContacts', { name: p.name, friends: p.friends, guildId: p.guildId, blocked: p.blockedNames });
  }
  private applyStats(p: Player, state: any) {
    const book = soulBook(p.realm, state ?? {});
    p.soulBook = book.rings.length ? JSON.stringify(book) : '';
    p.skillBook = JSON.stringify(state?.skills ?? {});
    p.yiJing = typeof state?.yiJing === 'string' ? state.yiJing : '';
    p.medal = !!state?.battlefield?.medal;
    p.duels = duelRecordText(state?.duel);
    if (arenaName(p.map)) {
      Object.assign(p, arenaStats, { speed: BASE_SPEED });
      return;
    }
    Object.assign(p, derivedStats(p.realm, p.layer, state)); p.hp = Math.min(p.hp, p.maxHp); p.mp = Math.min(p.mp, p.maxMp); p.mount = String(state?.activeMount || ''); p.wing = String(state?.activeWing || ''); p.look = lookCode(state?.fashion?.worn); p.daoAnh = wornDaoAnh(state); Object.assign(p, appearanceOf(state?.appearance)); p.baseSpeed = p.speed; this.setSpeed(p);
    if (p.challengeHp) { p.maxHp = p.challengeHp; p.hp = Math.min(p.hp, p.maxHp); }
  }
  /** After a challenge ends: drop extra health, adopt the written realm, and keep the save baseline in step. */
  private async settleTribulation(sessionId: string, p: Player, done: { realm: string; layer: number; cultivation: number; woundUntil: number; success: boolean }) {
    p.challengeHp = 0;
    p.pendingTrial = undefined;
    p.realm = done.realm; p.layer = done.layer; p.cultivation = done.cultivation; p.woundUntil = done.woundUntil;
    const base = this.sessions.savedBase.get(sessionId);
    if (base) this.sessions.savedBase.set(sessionId, { ...base, cultivation: done.cultivation });
    await this.reloadPlayer(sessionId);
  }
  private setSpeed(p: Player) { p.speed = Math.max(p.baseSpeed, BASE_SPEED * (1 + (p.effect?.hastePct ?? 0) / 100)); }
  /** Starts the lasting part of `e`, over again when it is still running. The client counts down by the `effect` message. */
  private startEffect(sessionId: string, p: Player, { ms, cutMs, guardPct, hastePct }: HealSkill) {
    if (!ms) return;
    p.effect?.timer.clear();
    const timer = this.clock.setTimeout(() => this.endSelfEffect(sessionId, p), ms);
    p.effect = { until: Date.now() + ms, cutMs, guardPct, hastePct, timer };
    this.setSpeed(p);
    this.clients.getById(sessionId)?.send('effect', { ms });
  }
  /** Over: it ran out, or the player fell, changed map or lost the game. */
  private endEffect(sessionId: string, p: Player) {
    this.wounds.dropAttacker(sessionId);
    this.endPartyGuard(sessionId, p);
    this.endSelfEffect(sessionId, p);
    this.endDomain(p);
  }
  private endDomain(p: Player) {
    p.domainTimer?.clear(); p.domainTimer = undefined;
    p.inDomain = false; p.domainUntil = 0; p.domainRadius = 0; p.domainFamily = '';
  }
  private openDomains(now = Date.now()): OpenDomain[] {
    const list: OpenDomain[] = [];
    this.state.players.forEach((p, id) => {
      if (!p.inDomain || now >= p.domainUntil || this.isDown(p)) return;
      list.push({ id, x: p.x, y: p.y, map: p.map, channel: p.channel, radius: p.domainRadius, until: p.domainUntil, family: (p.domainFamily || 'slow') as OpenDomain['family'], realm: realmOf(p), partyId: p.partyId });
    });
    return list;
  }
  private domainMove(m: Monster, now: number) {
    const slow = strongestSlow(this.openDomains(now), m, now);
    return slow ? 1 - slow / 100 : 1;
  }
  private tickDomains(now = Date.now()) {
    this.state.players.forEach(p => { if (p.inDomain && now >= p.domainUntil) this.endDomain(p); });
    const domains = this.openDomains(now);
    this.state.monsters.forEach(m => {
      if (!m.alive) return;
      const slow = strongestSlow(domains, m, now);
      if (slow && !m.status.includes('Chậm')) m.status = m.status ? m.status + ' · Chậm' : 'Chậm';
      else if (!slow && m.status === 'Chậm' && !m.control.label(now).includes('Chậm')) m.status = '';
    });
    this.state.players.forEach((p, id) => {
      if (this.isDown(p) || this.sessions.disconnectedAt.has(id)) return;
      const pct = strongestHeal(domains, { id, x: p.x, y: p.y, map: p.map, channel: p.channel, partyId: p.partyId }, now);
      if (!pct || now < p.domainHealAt) return;
      p.domainHealAt = now + DOMAIN.healEveryMs;
      this.heal(p, pct);
    });
  }
  private pullInDomain(p: Player, now: number) {
    if (!inOwnDomain(p, now) || realmOf(p) < DOMAIN.pullFrom) return;
    this.state.monsters.forEach(m => {
      if (!sameChannel(m, p) || !mayPull(m, realmOf(p))) return;
      if (Math.hypot(m.x - p.x, m.y - p.y) > p.domainRadius) return;
      const camp = this.camps.campOf(m.id), spawn = m as Monster & { spawnX?: number; spawnY?: number };
      const to = pulledTo(m, p, DOMAIN.pullPx, dest => {
        if (!canStand(m.map, dest) || !clearStep(m.map, m, dest)) return false;
        if (camp && Math.hypot(dest.x - camp.x, dest.y - camp.y) > camp.radius) return false;
        if (!camp && typeof spawn.spawnX === 'number' && Math.hypot(dest.x - spawn.spawnX, dest.y - spawn.spawnY!) > MONSTER_LEASH_RANGE) return false;
        return true;
      });
      m.x = to.x; m.y = to.y;
    });
  }
  private tryOpenDomain(client: Client, p: Player) {
    const now = Date.now(), cooling = now - this.sessions.cooldownAt(client.sessionId, 'domain') < DOMAIN.cooldownMs;
    const refuse = isTribulation(p.map) ? 'Không mở Lĩnh Vực trong thiên kiếp' : this.isDown(p) || p.retryingHit ? 'Đang trọng thương, chờ hồi sinh' : canOpenDomain(p) ?? (cooling ? 'Lĩnh Vực đang hồi' : undefined);
    if (refuse) return this.reply(client, 'domain', false, refuse);
    const stage = domainStage(realmOf(p))!;
    this.endDialogue(p);
    p.meditating = false;
    this.sessions.setCooldown(client.sessionId, 'domain', now);
    p.inDomain = true; p.domainUntil = now + stage.durationMs; p.domainRadius = stage.radius; p.domainFamily = familyOf(p.yiJing);
    p.domainTimer?.clear();
    p.domainTimer = this.clock.setTimeout(() => { if (this.state.players.get(client.sessionId) === p) this.endDomain(p); }, stage.durationMs);
    const nature = FAMILY_TEXT[familyOf(p.yiJing)];
    const hint = p.yiJing ? '' : ' Chưa chọn Ý Cảnh: chọn Ý Cảnh để đổi tính chất.';
    this.reply(client, 'domain', true, `Lĩnh Vực ${nature}.${hint}`);
    this.tickDomains(now);
  }
  private endPartyGuard(sessionId: string, p: Player) {
    if (!p.partyGuard) return;
    p.partyGuard = undefined;
    this.clients.getById(sessionId)?.send('effect', { ms: 0, party: true });
  }
  private endSelfEffect(sessionId: string, p: Player) {
    if (!p.effect) return;
    p.effect.timer.clear(); p.effect = undefined;
    this.setSpeed(p);
    this.clients.getById(sessionId)?.send('effect', { ms: 0 });
  }
  private liveEffect(p: Player) { return p.effect && Date.now() < p.effect.until ? p.effect : undefined; }
  /** What a blow of this size takes from the player, now or when it lands. */
  private taken(p: Player, amount: number, at = Date.now()) {
    const own = p.effect && at < p.effect.until ? p.effect.guardPct ?? 0 : 0;
    const party = p.partyGuard && at < p.partyGuard.until ? p.partyGuard.pct : 0;
    return Math.round(amount * (100 - Math.max(own, party)) / 100);
  }
  private supportParty(p: Player, e: HealSkill, now: number) {
    if (!p.partyId || (!e.allyHealPct && !e.partyGuard) || (p.map.startsWith('vankiemdai') || p.map.startsWith('bicanh:vankiemdai'))) return;
    const ids = new Map<Player, string>();
    const { targets } = staffHealTargets(p, this.state.players.entries(), (pl, id) => {
      if (pl === p || pl.retryingHit || this.sessions.disconnectedAt.has(id)) return Infinity;
      ids.set(pl, id);
      return e.partyGuard ? 0 : pl.brushHealUntil - now;
    }, { ...PARTY_E, shield: !!e.partyGuard });
    if (!targets.length) return;
    return targets.map(pl => {
      let amount = 0;
      if (e.allyHealPct) {
        amount = this.heal(pl, e.allyHealPct);
        pl.brushHealUntil = now + PARTY_E.lockMs;
      } else if (e.partyGuard && e.guardPct && e.ms) {
        pl.partyGuard = { until: now + e.ms, pct: e.guardPct };
        this.clients.getById(ids.get(pl)!)?.send('effect', { ms: e.ms, party: true });
      }
      return { x: pl.x, y: pl.y, amount };
    });
  }
  /** Cooldown, spirit power, reach, multiplier, heal and drain of a cast: nothing else in the room looks them up. */
  private castStats(p: Player, skill: string) { p.inDomain = inOwnDomain(p); return castStats(p, skill); }
  /** A hit while Thanh Phong Bất Tuyệt lasts: the other attacks are ready sooner, never sooner than now. */
  private cutCooldowns(client: Client, p: Player, hit: string, now: number) {
    const ms = this.liveEffect(p)?.cutMs; if (!ms) return;
    const skills = CUT_SKILLS.filter(k => k !== hit && now - this.sessions.cooldownAt(client.sessionId, k) < this.castStats(p, k).cooldown);
    for (const k of skills) this.sessions.setCooldown(client.sessionId, k, this.sessions.cooldownAt(client.sessionId, k) - ms);
    if (skills.length) client.send('cooldownCut', { skills, ms });
  }
  /** Pays for a fight and tells the player the exact amounts, so the auto-farm totals never have to guess. */
  private earn(sessionId: string, p: Player, stones: number, cultivation: number, kill: boolean) {
    p.spiritStones += stones;
    this.clients.getById(sessionId)?.send('gain', { stones, cultivation: this.earnHunt(sessionId, p, cultivation), kill });
  }
  /** Pays cultivation won by fighting, less of it once today's allowance is used up. Returns what was paid. */
  private earnHunt(sessionId: string, p: Player, gain: number): number {
    this.startHuntDay(p);
    const cap = huntDailyCap(p.realm), before = p.huntUsed, { paid, used } = huntPay(p.realm, before, gain);
    p.huntUsed = used; p.cultivation += paid;
    if (before < cap && used >= cap) this.toast(sessionId, `Hôm nay đã săn đủ ${viNumber(cap)} tu vi. Từ giờ tới nửa đêm, tu vi từ đánh quái chỉ còn ${HUNT_OVER_PCT}%, Linh Thạch và đồ rơi giữ nguyên`);
    return paid;
  }
  private startHuntDay(p: Player) {
    const day = periodStamps().daily;
    if (p.huntDay !== day) { p.huntDay = day; p.huntUsed = 0; }
  }
  /** The main target is always struck. A splash never starts a boss or event fight. */
  private strikeList(sessionId: string, p: Player, skill: string, main: Monster): Monster[] {
    if (!skillArea(p.weapon, skill, inOwnDomain(p))) return [main];
    const near = [...this.state.monsters.values()].filter(m => m.alive && !m.hidden && sameChannel(m, p)
      && splashMayHit({ boss: m.boss, event: !!this.scheduledMonster(m.id) }, !!this.monsterDamage.get(m.id)?.has(sessionId)));
    return strikeTargets(p.weapon, skill, p, main, near, inOwnDomain(p));
  }
  /** The random number behind the tier of a player's strike on a monster, and nothing else: tests put a fixed one here. */
  private roll(): number { return Math.random(); }
  /** What a skill of this player does to this monster from where both stand, for hitMonster(): the only place that works it out. `cast`: from castStats(). `behind`: on the soft back of an armoured one. */
  private strikeOn(p: Player, target: Monster, skill: string, cast: Cast, sharePct = 100, sessionId = '') {
    const factor = rearFactor(target, p);
    const now = Date.now();
    const strike = { sharePct, weapon: p.weapon, skill, power: p.power, bonus: p.bonus, multiplier: strikeMultiplier(cast.multiplier, { ...p, id: sessionId }, this.openDomains(now), now), factor, defense: monsterDefense(target), truePct: r9TruePct(skill, p, now) };
    const wound = woundOf(p.weapon, skill);
    const { finalDamage: raw, tier, reduced, trueShare } = resolveDamage({ ...strike, portionPct: wound ? OVER_TIME.firstPct : 100, roll: this.roll() });
    const dmg = strikeDamage(p, raw);
    const ticks = wound ? splitOverTime(strikeDamage(p, resolveDamage(strike).finalDamage)).ticks : undefined;
    return { dmg, tier, ticks, reduced, trueShare, behind: factor > 1 || undefined };
  }
  /** Lands damage already worked out by strikeOn() or resolveDamage(): joins the fight, takes the health, credits the player and applies what the strike does besides.
   *  The caller shows it, then calls killMonster() when no health is left. A dead monster takes nothing. */
  private readonly reflections = new WeakMap<Player, { damage: number }>();
  private hitMonster(sessionId: string, p: Player, target: Monster, finalDamage: number, now: number, effect?: ReturnType<typeof strikeEffect>, drainPct = 0, noProc = false): Damage {
    if (!target.alive || target.hidden) return landDamage(finalDamage, 0);
    this.scheduledMonster(target.id)?.joinFight(target, sessionId); // may add health, so before the damage
    const chief = target.tier === 'chieftain';
    if (chief) target.defenseClock.advance(target, now);
    const landed = landDamage(finalDamage, target.hp, target.shield, p.weapon), { hpDamage, absorbedByShield } = landed;
    target.shield -= absorbedByShield;
    if (absorbedByShield && !target.shield) {
      target.control.hold = 'stun';
      target.control.heldUntil = now + CHIEF.stunMs;
      target.status = target.control.label(now);
    }
    if (!noProc && chief && target.spikes && now >= target.defenseClock.activeAt) {
      const pending = this.reflections.get(p);
      if (pending) pending.damage += hpDamage + absorbedByShield;
      else {
        const batch = { damage: hpDamage + absorbedByShield }, map = p.map;
        this.reflections.set(p, batch);
        this.clock.setTimeout(() => {
          this.reflections.delete(p);
          const reflected = Math.min(Math.floor(p.maxHp * CHIEF.cap), Math.round(batch.damage * CHIEF.reflect));
          if (reflected && this.state.players.get(sessionId) === p) void this.damage(sessionId, p, reflected, undefined, map, true);
        }, 1000);
      }
    }
    let dealt = this.monsterDamage.get(target.id);
    if (!dealt) { dealt = new Map(); this.monsterDamage.set(target.id, dealt); }
    dealt.set(sessionId, (dealt.get(sessionId) || 0) + hpDamage + absorbedByShield);
    target.hp -= hpDamage;
    if (chief) target.defenseClock.advance(target, now);
    this.camps.struck(target.id, sessionId, now); // it and its pack go for whoever struck
    if (drainPct && !this.isDown(p)) p.hp = Math.min(p.maxHp, p.hp + Math.floor(hpDamage * drainPct / 100));
    if (effect && effect !== 'drain' && !target.returning && target.hp > 0) {
      target.control.apply(effect, target.resistant, now);
      target.status = target.control.label(now);
    }
    return landed;
  }
  /** What a skill does to its target after the blow: leaves these ticks in it, or sets off those of the player's own. */
  private woundMonster(sessionId: string, p: Player, target: Monster, skill: string, ticks: number[] | undefined, now: number, side = false): VfxMessage['burst'] {
    if (!target.alive || target.returning || target.hp <= 0) return;
    const kind = woundOf(p.weapon, skill), burst = burstOf(p.weapon, skill);
    if (kind && ticks) this.wounds.start(target, sessionId, kind, ticks, now, side);
    const dmg = burst ? this.wounds.burst(target, sessionId, burst) : 0;
    if (!dmg) return;
    const hit = this.hitMonster(sessionId, p, target, dmg, now);
    return { dmg: hit.finalDamage, hpDamage: hit.hpDamage, absorbedByShield: hit.absorbedByShield };
  }
  /** Lands the damage over time that is due. All of it reaches a client in one message, with only the monsters that client is sent and its own ticks. */
  private tickWounds() {
    const now = Date.now(), hits = new Map<string, { mob: Monster; hit: TickHit }[]>();
    for (const { mob, attacker, kind, damage, side } of this.wounds.due(now, (m, id) =>
      m.alive && !m.returning && this.state.monsters.get(m.id) === m && !!this.state.players.get(id) && sameChannel(this.state.players.get(id)!, m))) {
      if (!mob.alive) continue; // an earlier tick of this round killed it
      const { finalDamage: dmg, hpDamage, absorbedByShield } = this.hitMonster(attacker, this.state.players.get(attacker)!, mob, damage, now);
      const here = hits.get(mob.map), hit = { mob, hit: { targetId: mob.id, fromId: attacker, kind, dmg, hpDamage, absorbedByShield, side } };
      if (here) here.push(hit); else hits.set(mob.map, [hit]);
      if (mob.hp <= 0) this.killMonster(mob, attacker, now);
    }
    if (!hits.size) return;
    for (const c of this.clients) {
      const map = this.state.players.get(c.sessionId)?.map, here = map && hits.get(map); if (!map || !here) continue;
      const seen = c.view && this.seen.get(c.view);
      const msg: TicksMessage = { map, hits: here.filter(x => sameChannel(this.state.players.get(c.sessionId)!, x.mob) && (x.hit.fromId === c.sessionId || seen?.has(x.mob))).map(x => x.hit) };
      if (msg.hits.length) c.send('ticks', msg);
    }
  }
  /** Everything that follows from a monster's death, whatever dealt the last damage. A second call for the same death does nothing. */
  private killMonster(mob: Monster, finisherId: string, now: number) {
    if (!mob.alive) return;
    mob.clearControl();
    this.wounds.clear(mob);
    mob.alive = false;
    const scheduled = this.scheduledMonster(mob.id);
    if (scheduled) { void scheduled.slay(mob, finisherId); return; }
    if (isTower(mob.map)) { this.monsterDamage.delete(mob.id); void this.clearFloor(finisherId, mob.map); return; }
    if (isTribulation(mob.map)) { this.monsterDamage.delete(mob.id); return; }
    if (mob.map.startsWith('bicanh:')) {
      // The owner may be too far away to see the last guardian die.
      let guardian = false, minions = 0;
      for (const m of this.state.monsters.values()) if (m.alive && sameChannel(m, mob)) {
        if (m.boss) guardian = true;
        else minions++;
      }
      this.state.players.forEach(p => {
        if (!sameChannel(p, mob) || p.dungeonChestState !== 'guarded') return;
        p.dungeonMinions = minions;
        if (!guardian && !minions) p.dungeonChestState = 'ready';
      });
    }
    this.payKill(mob, finisherId);
    if (this.camps.killed(mob.id, now)) return;
    if (!mob.map.startsWith('bicanh:')) this.clock.setTimeout(() => { // hồi sinh ngay tại bãi (điểm spawn)
      mob.resetFight(); mob.hp = mob.maxHp; mob.alive = true; mob.returning = false;
      if (typeof (mob as any).spawnX === 'number') { mob.x = (mob as any).spawnX; mob.y = (mob as any).spawnY; }
    }, mob.boss ? BOSS_RESPAWN_MS : MOB_RESPAWN_MS);
  }
  /** Puts a new unused ring on the player. A full bag keeps it waiting; the panel lets them discard one. */
  private keepRing(p: Player, ring: SoulRing): string {
    const unused = p.soulRings.length + p.pendingRings.length;
    p.pendingRings.push(ring);
    if (unused >= 12) return `, túi hồn hoàn đã đủ 12 vòng chưa dùng. Mở Nhân vật → Hồn hoàn, bỏ một vòng rồi nhận ${ring.quality} hoàn ${ring.years} năm`;
    return `, nhặt được ${ring.quality} hoàn ${ring.years} năm (${ring.element}, ${ring.trait})`;
  }
  /** Shares the reward of a dead monster by damage. Every contributor gets the kill for their quests, in a party or not. */
  private payKill(target: Monster, finisherId: string, dealt?: Map<string, number>) {
    const damageMap = dealt ?? this.monsterDamage.get(target.id);
    if (!dealt) this.monsterDamage.delete(target.id);
    const team = [...(damageMap ?? [])].flatMap(([sid, damage]) => {
      const p = this.state.players.get(sid);
      return p ? [{ sid, p, damage }] : [];
    });
    const damages = team.map(t => t.damage);
    const total = damages.reduce((a, b) => a + b, 0);
    // Split before the guild and party bonus, so the shares add up to exactly what one player alone would get
    // (times the people a secret realm was opened for, whose monsters have that many times the health).
    const camp = this.camps.has(target.id) ? SPLASH.campPayPct / 100 : 1; // crowded camps with splash stay within 120% of hunting today
    const pay = kindPay(target) * camp, worth = target.crowd * pay;
    const stones = splitReward(Math.round(target.level * 8 * worth), damages), cultivation = splitReward(Math.round(killCultivation(target.level) * worth), damages);
    const worldBoss = target.id === WORLD_BOSS_ID;
    const drop = rollDrop(target, target.crowd, Math.random, camp), finder = drop ? pickByWeight(damages) : -1; // one piece for one player
    const hunt = isSoulBeast(target.name) ? rollHuntDrop(target, team.map(({ p, damage }) => ({ pity: p.soulPity.hunt, damage })), () => this.roll()) : { finder: -1 as number, pityForced: false, ring: undefined };
    const huntRing = hunt.ring ? makeRing({ ...hunt.ring, id: randomUUID() }) : undefined;
    team.forEach(({ sid, p, damage }, i) => {
      const share = damage / total;
      p.kills += 1;
      if (this.characterIds.has(sid)) p.pendingDaily.push({ stamp: periodStamps().daily, id: 'hunt', map: target.map });
      let partySameMap = 0;
      if (p.partyId) {
        this.state.players.forEach((pl, id) => {
          if (pl.partyId === p.partyId && sameChannel(pl, p) && !this.sessions.disconnectedAt.has(id)) partySameMap++;
        });
      }
      const extraPct = guildBonusPct(p.guildLevel) + partyBonusPct(partySameMap);
      const mult = 1 + extraPct / 100;
      const stoneReward = Math.round(stones[i] * mult);
      // An event monster comes a few times a day, so nobody can farm it: it pays every realm in full.
      const pct = this.scheduledMonster(target.id) ? 100 : levelPct(p.realm, target.level, p.layer);
      this.earn(sid, p, stoneReward, Math.round(cultivation[i] * mult * pct / 100), true);
      // The only source of Thú Cốt: one per 3 monsters, a shared monster counts as the fraction of damage dealt.
      p.boneShare += share * pay;
      const bone = Math.floor((p.boneShare + 1e-9) / 3); // thirds do not add up exactly; a boss of a camp is worth more than one
      if (bone) {
        p.boneShare = Math.max(0, p.boneShare - 3 * bone);
        p.pendingItems['Thú Cốt'] = (p.pendingItems['Thú Cốt'] || 0) + bone;
      }
      if (drop && i === finder) p.pendingItems[drop] = (p.pendingItems[drop] || 0) + 1;
      let ringNote = '';
      if (isSoulBeast(target.name) && this.characterIds.has(sid)) {
        const got = Boolean(huntRing && i === hunt.finder);
        p.soulPity = { ...p.soulPity, hunt: afterHuntPity(p.soulPity.hunt, got) };
        if (got && huntRing) ringNote = this.keepRing(p, huntRing);
      }
      const bossHonor = target.boss && !worldBoss && sid === finisherId ? BOSS_HONOR : 0;
      p.honor += bossHonor;
      this.toast(sid, 'Hạ ' + target.name + ': +' + stoneReward + ' Linh Thạch'
        + (extraPct ? ` (+${extraPct}% bang/đội)` : '')
        + (pct < 100 ? `, tu vi còn ${pct}% vì quái thấp hơn bạn nhiều cấp` : '')
        + (bossHonor ? `, +${bossHonor} chiến công` : '') + (bone ? `, +${bone} Thú Cốt` : '') + (drop && i === finder ? `, nhặt được ${drop}!` : '') + ringNote);
      if (worldBoss) { // thưởng 600/300 chỉ dành riêng cho boss thế giới
        this.earn(sid, p, Math.round(600 * share), Math.round(300 * share), false);
        p.honor += Math.max(1, Math.round(WORLD_BOSS_HONOR * share));
      }
      this.levelUp(sid, p);
    });
    if (worldBoss) this.broadcast('toast', '🏆 Boss thế giới bị hạ, thưởng chia theo sát thương!');
  }
  /** One tick of sitting: pays a little cultivation until the daily cap. */
  private meditate(sessionId: string, p: Player) {
    p.meditatedMs += TICK_MS;
    if (p.meditatedMs < MEDITATE_PAY_MS) return;
    p.meditatedMs -= MEDITATE_PAY_MS;
    const day = periodStamps().daily, used = p.meditation.day === day ? p.meditation.gained : 0;
    const cap = meditationDailyCap(p.realm), gain = Math.min(meditationGain(p.realm), cap - used);
    if (gain <= 0) return;
    p.meditation = { day, gained: used + gain };
    p.kienTuongMs = Math.max(p.kienTuongMs, 60_000); // one paid meditation sitting completes Kiến Tướng
    p.cultivation += gain;
    this.levelUp(sessionId, p);
    if (used + gain >= cap) this.toast(sessionId, `Hôm nay đã nhận đủ ${viNumber(cap)} tu vi từ thiền định. Thiền tiếp vẫn hồi khí huyết và linh lực`);
  }
  private levelUp(sessionId: string, p: Player) {
    if (arenaName(p.map)) return;
    const index = REALMS.indexOf(p.realm);
    if (index < 0 || index === REALMS.length - 1) return;
    while (p.layer < TOP_LAYER && p.cultivation >= layerNeed(p.layer, index)) {
      const before = baseStats(p.realm, p.layer), after = baseStats(p.realm, ++p.layer);
      p.maxHp += after.maxHp - before.maxHp;
      p.maxMp += after.maxMp - before.maxMp;
      p.power += after.power - before.power;
      const reward = layerReward(p.layer);
      p.spiritStones += reward;
      this.refill(p);
      this.toast(sessionId, `🎉 ${p.realm} tầng ${p.layer}!${reward ? ' +' + reward + ' Linh Thạch' : ''}`);
    }
  }
  /** Người chơi đang ngã: không đi, không ra chiêu, không ai đánh được, cho tới khi hồi sinh. */
  private isDown(p: Player) { return p.hp <= 0; }
  /** Lên tầng, dùng đan: hồi đầy, trừ khi đang ngã (chỉ revive mới dựng dậy). */
  private refill(p: Player) { if (!arenaName(p.map) && !this.isDown(p)) { p.hp = p.maxHp; p.mp = p.maxMp; } }
  /** Heals a share of max health and returns what was really gained, for the answer and the number on the map. */
  private heal(p: Player, pct: number): number {
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + healAmount(p.maxHp, pct));
    return p.hp - before;
  }
  private staffHealWait(p: Player, id: string, now: number) {
    if (p.retryingHit || this.sessions.disconnectedAt.has(id)) return Infinity;
    return p.staffHealUntil - now;
  }
  // Password revocation also needs the character lock. Let pending hits retry outside it.
  private async waitForCombat(p: Player) {
    if (!p.hits) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new GameError('Đang lưu sát thương, hãy thử lại', 503)), 2000);
    });
    try {
      while (p.hits !== undefined) await Promise.race([timeout, p.hits]);
    } finally { clearTimeout(timer); }
  }
  // Serialize hits independently of inventory transactions. Never publish uncommitted HP.
  private damage(sessionId: string, p: Player, amount: number, onHit?: (dealt: number) => void, onlyOn?: string, nonlethal = false, shotChannel?: number, attacker?: string) {
    if (arenaName(p.map) || this.isProtected(p, Date.now(), shotChannel)) return;
    amount = this.taken(p, amount); // as it lands, not when the write gets through
    const characterId = this.characterIds.get(sessionId);
    // A blow struck in a tower floor must not land on somebody who has left it meanwhile.
    const gone = () => this.state.players.get(sessionId) !== p || (!!onlyOn && p.map !== onlyOn);
    const apply = async () => {
      if (this.isDown(p) || gone() || this.isProtected(p, Date.now(), shotChannel)) return;
      const now = Date.now();
      p.lastCombatAt = now; p.meditating = false;
      if (nonlethal) amount = Math.min(amount, p.hp - 1);
      if (amount <= 0) return;
      if (characterId) {
        const id = randomUUID();
        let before: number;
        let delay = 100;
        do {
          if (gone()) return;
          before = p.hp;
          try {
            // null, not undefined: Kysely leaves an undefined column out of the update, and the receipt of an older pill would stay.
            const hit = { hit_id: id, hp: Math.max(0, before - amount), mp: p.mp, last_combat_at: now, applied_pill: p.appliedPill ?? null };
            await run(pool, qb.insertInto('damage_checkpoints').values({ character_id: characterId, ...hit })
              .onConflict(oc => oc.column('character_id').doUpdateSet(hit)));
            if (gone()) {
              await run(pool, qb.deleteFrom('damage_checkpoints').where('character_id', '=', characterId).where('hit_id', '=', id));
              return;
            }
            p.retryingHit = false;
          } catch (error) {
            // Retry the same absolute snapshot and ID even if only the acknowledgement was lost.
            if (!p.retryingHit) {
              console.error('[room] retrying damage checkpoint', characterId, error);
              this.toast(sessionId, 'Đang chờ máy chủ lưu sát thương, tạm dừng giao tranh');
            }
            p.retryingHit = true;
            await new Promise(resolve => setTimeout(resolve, delay));
            delay = Math.min(3000, delay * 2);
            continue;
          }
          // A heal may have landed during the write.
        } while (p.retryingHit || p.hp !== before);
        p.hitId = id;
      }
      p.hp = Math.max(0, p.hp - amount);
      if (this.isDown(p)) this.defeat(sessionId, p, attacker);
      onHit?.(amount);
    };
    const pending = (p.hits ?? Promise.resolve()).then(apply).catch(error => {
      console.error('[room] damage checkpoint failed', characterId, error);
    });
    p.hits = pending;
    void pending.then(() => { if (p.hits === pending) p.hits = undefined; });
    return pending;
  }
  private defeat(sessionId: string, p: Player, attacker?: string) {
    this.endEffect(sessionId, p);
    p.defeats++;
    p.hp = 0;
    const { map } = p;
    this.clock.setTimeout(() => {
      if (this.state.players.get(sessionId) !== p || (isTribulation(map) && p.map !== map)) return; // gone, or back from a trial that was settled meanwhile
      this.revive(sessionId, p, attacker);
    }, DOWN_MS);
  }
  private revive(sessionId: string, p: Player, attacker?: string) {
    // Falling in the tower costs nothing: the player stands where they entered and may try again at once.
    if (isTower(p.map)) return this.exitTower(sessionId, p, 'Bại trận ở Tháp Thử Thách, hãy thử lại');
    if (isTribulation(p.map)) { void this.tribulations.failIfDown(sessionId, p); return; }
    if (p.map.startsWith('bicanh:')) this.leaveDungeon(sessionId, p.map);
    p.hp = 1; p.lastCombatAt = Date.now(); p.map = 'village'; Object.assign(p, VILLAGE_SPAWN);
    this.settleChannel(sessionId, p);
    if (attacker) this.clients.getById(sessionId)?.send('defeat', `Bạn bị ${attacker} đánh trọng thương, đã hồi sinh ở ${MAPS.village.name} với 1 khí huyết. Không mất đồ hay tu vi. Hãy thiền định để hồi sức.`);
  }
  /** Forgets this player's visit. The realm itself goes with the last one inside; people who are down or reconnecting still count. */
  private leaveDungeon(sessionId: string, map: string) {
    const player = this.state.players.get(sessionId);
    if (player) { player.dungeonChestState = ''; player.dungeonMinions = 0; }
    this.sessions.dungeonReturn.delete(sessionId); this.sessions.dungeonClaimed.delete(sessionId);
    this.sessions.towerRuns.get(sessionId)?.timer.clear(); this.sessions.towerRuns.delete(sessionId);
    for (const [id, p] of this.state.players) if (id !== sessionId && p.map === map) return;
    this.removeRealm(map);
  }
  /** Takes the monsters of a map that is gone, or of one channel of it. */
  private removeRealm(map: string, channel = 0) {
    for (const m of [...this.state.monsters.values()]) {
      if (m.map === map && (!channel || m.channel === channel)) { m.alive = false; this.monsterDamage.delete(m.id); this.bossUltReadyAt.delete(m.id); this.bossShotReadyAt.delete(m.id); this.state.monsters.delete(m.id); }
    }
    this.mapUltReadyAt.delete(zoneOf({ map, channel }));
  }
  /** The cooldown belongs to the character, so logging in again does not reset it. */
  private dungeonKey(sessionId: string) { return this.characterIds.get(sessionId) ?? sessionId; }
  /** Why this player may not enter the secret realm now, '' when they may. */
  private dungeonRefusal(sessionId: string, p: Player): string {
    if (this.isDown(p)) return 'Đang trọng thương, chờ hồi sinh';
    if (p.map.startsWith('bicanh:')) return 'Đang ở trong bí cảnh';
    const waitMs = (this.dungeonReadyAt.get(this.dungeonKey(sessionId)) || 0) - Date.now();
    return waitMs > 0 ? `Bí cảnh đang hồi phục, còn ${Math.ceil(waitMs / 60_000)} phút` : '';
  }
  /** Opens a new secret realm for these players, whose dungeonRefusal() is empty. Everybody pays their own cooldown on the way in. */
  private enterDungeon(sessionIds: string[]) {
    // An id of its own: whoever opened a realm may leave it and open the next one while friends are still inside the first.
    const id = randomUUID(), map = 'bicanh:' + id, crowd = sessionIds.length;
    const level = dungeonLevel(sessionIds.map(s => this.state.players.get(s)!));
    DUNGEON.monsters.forEach((d, i) => {
      const mob = new Monster(), hp = dungeonHp(level, d.boss) * crowd;
      Object.assign(mob, { ...d, id: `dungeon-${id}-${i}`, map, level, hp, maxHp: hp, crowd, alive: true });
      this.addMonster(mob);
    });
    for (const sessionId of sessionIds) {
      const p = this.state.players.get(sessionId)!;
      p.dungeonChestState = 'guarded';
      p.dungeonMinions = DUNGEON.monsters.filter(m => !m.boss).length;
      this.dungeonReadyAt.set(this.dungeonKey(sessionId), Date.now() + DUNGEON_COOLDOWN_MS);
      this.sessions.dungeonReturn.set(sessionId, { map: p.map, x: p.x, y: p.y });
      if (this.characterIds.has(sessionId)) p.pendingDaily.push({ stamp: periodStamps().daily, id: 'dungeon' });
      p.meditating = false;
      this.endDialogue(p);
      this.endEffect(sessionId, p);
      p.map = map; Object.assign(p, DUNGEON.arrival);
      this.settleChannel(sessionId, p);
      const client = this.clients.getById(sessionId);
      if (client) this.reply(client, 'dungeon', true, `Đã vào Bí Cảnh${crowd > 1 ? ` cùng đội, ${crowd} người` : ''}: ${dungeonNote(level)}`);
    }
  }
  /** Asks the party members in this room to come along. Nobody is moved before they agree. */
  private callParty(client: Client, p: Player) {
    const refuse = (text: string) => this.reply(client, 'dungeon', false, text);
    const me = this.characterIds.get(client.sessionId), { partyId } = p;
    if (!me || !partyId) return refuse('Bạn chưa có tổ đội, lập đội ở Tông bang > Tổ đội');
    const no = this.dungeonRefusal(client.sessionId, p);
    if (no) return refuse(no);
    if (this.dungeonCalls.has(partyId)) return refuse('Đội đang có lời rủ vào bí cảnh');
    const now = Date.now();
    if (now - this.sessions.cooldownAt(client.sessionId, 'dungeonCall') < DUNGEON_CALL_MS) return refuse('Vừa rủ đội xong, chờ một lát rồi rủ lại');
    const asked = new Map<string, Client>(), names: string[] = [], absent: string[] = [], realms = [p];
    this.state.players.forEach((other, id) => {
      if (id === client.sessionId || other.partyId !== partyId) return;
      const characterId = this.characterIds.get(id), to = this.clients.getById(id);
      const blocked = !characterId || p.blocked.has(characterId) || other.blocked.has(me);
      if (blocked || !to || this.sessions.disconnectedAt.has(id) || this.dungeonRefusal(id, other)) { absent.push(other.name); return; }
      asked.set(characterId, to); names.push(other.name); realms.push(other);
    });
    const missing = absent.length ? ` Chưa vào được lúc này: ${absent.join(', ')}.` : '';
    if (!asked.size) return refuse('Không có đồng đội nào vào được bí cảnh lúc này.' + missing);
    this.sessions.setCooldown(client.sessionId, 'dungeonCall', now);
    this.dungeonCalls.set(partyId, {
      from: me, accepted: new Set([me]), waiting: new Set(asked.keys()),
      timer: this.clock.setTimeout(() => this.closeCall(partyId), DUNGEON_CALL_MS),
    });
    const level = dungeonLevel(realms); // if everybody comes; enterDungeon() counts those who really do
    for (const to of asked.values()) to.send('dungeonCall', { from: p.name, ms: DUNGEON_CALL_MS, level });
    this.reply(client, 'dungeon', true, `Đã rủ ${names.join(', ')}, chờ trả lời trong ${DUNGEON_CALL_MS / 1000} giây. Nếu đủ người: ${dungeonNote(level)}.` + missing);
  }
  private answerCall(client: Client, p: Player, yes: boolean) {
    const me = this.characterIds.get(client.sessionId), call = this.dungeonCalls.get(p.partyId);
    if (!me || !call?.waiting.has(me)) { this.reply(client, 'dungeon', false, 'Lời rủ vào bí cảnh đã hết hạn'); return; }
    const no = yes ? this.dungeonRefusal(client.sessionId, p) : '';
    call.waiting.delete(me);
    if (yes && !no) call.accepted.add(me);
    else this.toast(this.sessionByCharacter.get(call.from) ?? '', `${p.name} không vào bí cảnh lần này`);
    this.reply(client, 'dungeon', !no, no || (yes ? 'Đã nhận lời, chờ cả đội trả lời' : 'Đã từ chối vào bí cảnh'));
    if (!call.waiting.size) this.closeCall(p.partyId);
  }
  /** Everybody answered or the time is up: whoever agreed and still can goes in together. */
  private closeCall(partyId: string) {
    const call = this.dungeonCalls.get(partyId); if (!call) return;
    this.dungeonCalls.delete(partyId); call.timer.clear();
    const session = (characterId: string) => this.sessionByCharacter.get(characterId) ?? '';
    for (const id of call.waiting) this.clients.getById(session(id))?.send('dungeonCall', null);
    // Things may have changed since the answer: left the party, went down, dropped out or entered alone.
    const going = [...call.accepted].map(session).filter(id => {
      const p = this.state.players.get(id);
      return !!p && p.partyId === partyId && !this.sessions.disconnectedAt.has(id) && !this.dungeonRefusal(id, p);
    });
    const enough = going.length > 1;
    for (const id of call.accepted) {
      if (!enough) this.toast(session(id), 'Không đủ người vào bí cảnh, hãy rủ lại hoặc vào một mình');
      else if (!going.includes(session(id))) this.toast(session(id), 'Đội đã vào bí cảnh, bạn không còn đủ điều kiện đi cùng');
    }
    if (enough) this.enterDungeon(going);
  }
  /** `ask` is 'next' for a new record or 'best' for the record again, see floorFor(). */
  private async climbTower(client: Client, ask: unknown) {
    const { sessionId } = client, characterId = this.characterIds.get(sessionId);
    const refuse = (text: string) => this.reply(client, 'tower', false, text);
    const refusal = (p: Player) => {
      if (!characterId) return 'Cần có nhân vật để leo tháp';
      if (p.realm !== TOWER_REALM || p.layer !== TOP_LAYER) return `Tháp Thử Thách mở khi đạt ${TOWER_REALM} tầng ${TOP_LAYER}`;
      if (this.isDown(p) || p.retryingHit) return 'Đang trọng thương, chờ hồi sinh';
      return p.map.startsWith('bicanh:') && !isTower(p.map) ? 'Đang ở trong bí cảnh' : '';
    };
    let p = this.state.players.get(sessionId); if (!p) return;
    const early = refusal(p); if (early) return refuse(early);
    let best: number;
    try { best = await towerBest(characterId!); } catch (e) {
      console.error('[room] tower record not loaded:', characterId, e);
      return refuse('Chưa đọc được thành tích, hãy thử lại');
    }
    p = this.state.players.get(sessionId); if (!p) return;
    const late = refusal(p); if (late) return refuse(late);
    const floor = floorFor(ask, best);
    if (!floor) return refuse(ask === 'next' ? 'Bạn đã lên đỉnh tháp' : 'Chưa qua tầng nào');
    this.enterFloor(sessionId, p, floor);
    this.reply(client, 'tower', true, `Tầng ${floor}: hạ Tháp Linh trong ${TOWER_TIME_MS / 1000} giây`);
  }
  /** A floor is a secret realm of its own with one guardian. It pays nothing when it falls, so attempts need no limit. */
  private enterFloor(sessionId: string, p: Player, floor: number) {
    const last = this.sessions.towerRuns.get(sessionId), map = 'bicanh:thap-' + randomUUID();
    const before = last?.before ?? { hp: p.hp, mp: p.mp };
    if (last) { last.timer.clear(); this.removeRealm(last.map); }
    else this.sessions.dungeonReturn.set(sessionId, { map: p.map, x: p.x, y: p.y });
    const mob = new Monster(), { hp, hit } = guardian(floor);
    Object.assign(mob, { id: `tower-${map.slice(-36)}`, name: `Tháp Linh tầng ${floor}`, map, level: floor, hp, maxHp: hp, hit, x: 800, y: 350, boss: true, alive: true });
    this.addMonster(mob);
    const timer = this.clock.setTimeout(() => {
      // By map and not by session id: the player may have joined again meanwhile.
      for (const [id, run] of this.sessions.towerRuns) {
        const player = this.state.players.get(id);
        if (run.map === map && player && !this.isDown(player) && this.state.monsters.get(mob.id)?.alive) this.exitTower(id, player, `Hết giờ ở tầng ${floor}, hãy thử lại`);
      }
    }, TOWER_TIME_MS);
    this.sessions.towerRuns.set(sessionId, { map, floor, before, timer });
    p.meditating = false;
    this.endDialogue(p);
    this.endEffect(sessionId, p);
    p.map = map; Object.assign(p, DUNGEON.arrival);
    p.hp = p.maxHp; p.mp = p.maxMp; // every attempt starts the same
  }
  /** Back to where the climb began, with the health and spirit power of then: the tower is no free healing. */
  private exitTower(sessionId: string, p: Player, text: string) {
    const run = this.sessions.towerRuns.get(sessionId), back = this.sessions.dungeonReturn.get(sessionId) ?? { map: 'village', ...VILLAGE_SPAWN };
    const mob = this.state.monsters.get(`tower-${p.map.slice(-36)}`); if (mob) mob.alive = false; // its red zone may still be counting down
    this.leaveDungeon(sessionId, p.map);
    p.meditating = false;
    this.endEffect(sessionId, p);
    Object.assign(p, back);
    this.settleChannel(sessionId, p);
    if (run) { p.hp = Math.min(run.before.hp, p.maxHp); p.mp = Math.min(run.before.mp, p.maxMp); }
    this.toast(sessionId, text);
  }
  private async clearFloor(sessionId: string, map: string) {
    const run = this.sessions.towerRuns.get(sessionId), characterId = this.characterIds.get(sessionId);
    if (run?.map !== map || !characterId) return;
    run.timer.clear();
    try {
      const { record, rewards } = await withCharacterLock(characterId, () => recordFloor(characterId, run.floor));
      this.toast(sessionId, `Qua tầng ${run.floor}${record ? ', kỷ lục mới' : ''}${rewards.length ? `. Nhận ${rewards.join(', ')}` : ''}`);
    } catch (e) {
      console.error('[room] tower floor not recorded:', characterId, run.floor, e);
      this.toast(sessionId, `Chưa ghi được tầng ${run.floor}, hãy leo lại tầng này`);
    }
  }
  private scheduledHost(): ScheduledMonsterHost {
    return {
      getMonster: (id) => this.state.monsters.get(id),
      addMonster: (mob) => this.addMonster(mob),
      removeMonster: (id) => { this.state.monsters.delete(id); },
      takeDamage: (id) => { const d = this.monsterDamage.get(id); this.monsterDamage.delete(id); return d; },
      clearDamage: (id) => { this.monsterDamage.delete(id); },
      broadcast: (message) => { this.broadcast('toast', message); },
      payKill: (mob, finisherId, dealt) => this.payKill(mob, finisherId, dealt),
      savePlayer: (sessionId) => this.savePlayer(sessionId),
      fighterKey: (sessionId) => this.characterIds.get(sessionId) ?? sessionId,
      createMonster: () => new Monster(),
    };
  }
  private scheduledMonster(id: string): ScheduledMonster | undefined {
    if (id === WORLD_BOSS_ID) return this.worldBoss;
    if (id === STORM_BEAST.id) return this.stormBeast;
    return undefined;
  }
  private announce(key: string, message: string) {
    if (this.eventsAnnounced.has(key)) return;
    this.eventsAnnounced.add(key);
    this.broadcast('toast', message);
  }
  /** Brings the storm beast and the midnight herb, announces them and says what is on, by the world clock and the weather. */
  private async tickEvents() {
    const now = worldClock.now(), storm = stormTurn(now), herb = herbTurn(now);
    const beastAt = MAPS[STORM_BEAST.map as keyof typeof MAPS].name, herbAt = MAPS[NIGHT_HERB.map as keyof typeof MAPS].name;
    const line: string[] = [];
    this.state.nightHerb = !!herb?.here;
    if (herb?.here) {
      line.push(`🌿 ${NIGHT_HERB.name} ở ${herbAt}`);
      this.announce(`herb-${herb.at}`, `🌿 ${NIGHT_HERB.name} đang mọc ở ${herbAt}!`);
    } else if (herb) {
      line.push(`🌿 ${NIGHT_HERB.name} sau ${minutesTo(herb, now)} phút`);
      this.announce(`herb-soon-${herb.at}`, `🌿 ${NIGHT_HERB.name} sẽ mọc ở ${herbAt} sau ${minutesTo(herb, now)} phút`);
    }
    if (storm && !storm.here) line.push(`⚡ ${STORM_BEAST.name} sau ${minutesTo(storm, now)} phút`);
    await this.stormBeast.tick(now);
    if (this.stormBeast.current()?.alive) line.push(`⚡ ${STORM_BEAST.name} ở ${beastAt}`);
    this.state.events = line.join(' · ');
  }
  /** Once a night for each character, recorded in the same transaction as the herbs. */
  private async pickNightHerb(client: Client) {
    const p = this.state.players.get(client.sessionId); if (!p || p.retryingHit) return;
    const say = (ok: boolean, text: string) => this.reply(client, 'pickHerb', ok, text);
    const turn = herbTurn(worldClock.now());
    if (this.isDown(p)) return say(false, 'Đang trọng thương, chờ hồi sinh');
    if (!turn?.here) return say(false, `${NIGHT_HERB.name} chỉ mọc lúc nửa đêm`);
    if (p.map !== NIGHT_HERB.map || Math.hypot(p.x - NIGHT_HERB.x, p.y - NIGHT_HERB.y) > NIGHT_HERB.reach) return say(false, `Hãy lại gần ${NIGHT_HERB.name}`);
    const characterId = this.characterIds.get(client.sessionId);
    if (!characterId) return say(false, 'Cần tạo nhân vật mới hái được');
    try {
      const picked = await withCharacters([characterId], async (chars, db) => {
        const c = chars.get(characterId)!;
        if (!await changed(db, qb.insertInto('night_herb_picks').values({ turn: turn.at, character_id: characterId }).onConflict(oc => oc.doNothing()))) return false;
        giveItem(c, 'Linh Thảo', NIGHT_HERB.herbs);
        c.state.stats.herbs += NIGHT_HERB.herbs; // gathered, so tasks count it
        return true;
      });
      say(picked, picked ? `Hái được ${NIGHT_HERB.name}: +${NIGHT_HERB.herbs} Linh Thảo` : `Đêm nay đã hái ${NIGHT_HERB.name} rồi`);
    } catch (e) {
      if (!(e instanceof GameError)) console.error('[room] night herb not picked:', characterId, e);
      say(false, e instanceof GameError ? e.message : 'Chưa hái được, hãy thử lại');
    }
  }
  /** People of Sơn Thôn follow their daily schedule; everybody else stays where world.ts put them. */
  private walkNpcs() {
    const now = worldClock.now();
    for (const npc of this.state.npcs) {
      const at = placeOf(npc.id, now); if (!at) continue;
      const x = Math.round(at.x), y = Math.round(at.y);
      if (npc.x !== x) npc.x = x;
      if (npc.y !== y) npc.y = y;
    }
  }
  /** The nearest player a monster sees. People who are down or whose connection dropped are left alone. */
  private preyOf(m: Monster): { player: Player; id: string; dist: number } | undefined {
    let prey: { player: Player; id: string; dist: number } | undefined;
    this.state.players.forEach((player, id) => {
      if (!sameChannel(player, m) || this.isDown(player) || player.retryingHit || this.sessions.disconnectedAt.has(id)) return;
      if (this.isProtected(player)) return;
      const dist = Math.hypot(player.x - m.x, player.y - m.y);
      if (dist < (prey?.dist ?? MONSTER_SIGHT)) prey = { player, id, dist };
    });
    return prey;
  }
  private monsterHit(m: Monster, id: string, victim: Player, onHit?: (dealt: number) => void, shotChannel?: number, amount = m.blow) {
    const fight = m.fight;
    void this.damage(id, victim, amount, dealt => {
      // A projectile in flight or a warning circle is not a hit. Notify only the actual victims.
      fight.counterUntil.set(victim, Date.now() + COUNTER_WINDOW_MS);
      this.clients.getById(id)?.send('struck', m.id);
      onHit?.(dealt);
    }, m.hit || shotChannel !== undefined ? m.map : undefined, false, shotChannel, m.name);
  }
  /** A boss that cannot reach its prey throws at it, and so does a monster that fights from afar. The shot is announced as it leaves and always lands, unless the target is gone by then. */
  private shoot(m: Monster, id: string, victim: Player) {
    const now = Date.now(), { map } = m, shotChannel = victim.channel;
    const { shot } = roleRules(m);
    if ((this.bossShotReadyAt.get(m.id) || 0) > now || now < m.fight.blowAt || m.control.stunned(now)) return;
    this.bossShotReadyAt.set(m.id, now + (shot?.everyMs ?? BOSS_SHOT.everyMs));
    this.vfx(map, { skillName: m.name + ' phóng linh đạn', skill: 'shot', weapon: 'Đao', from: m.name, fromId: m.id, fromKind: 'monster', target: victim.name, targetId: id, targetKind: 'player', dmg: this.taken(victim, m.blow, now + BOSS_SHOT.flightMs), x: m.x, y: m.y, tx: victim.x, ty: victim.y, flightMs: BOSS_SHOT.flightMs });
    this.clock.setTimeout(() => {
      // By map and not by channel: changing channel must not dodge a shot that already left.
      if (victim.map !== map || victim.retryingHit || this.sessions.disconnectedAt.has(id)) return;
      // A shield can change in flight. Only the committed hit knows the damage to display.
      this.monsterHit(m, id, victim, dmg => {
        for (const client of this.clients) {
          const p = this.state.players.get(client.sessionId);
          if (p && p.map === map && sameChannel(p, victim)) client.send('shotHit', { map, targetId: id, dmg });
        }
      }, shotChannel);
    }, BOSS_SHOT.flightMs);
  }
  /** Green light from a support monster to the neighbour it heals. */
  private showMending(m: Monster, target: Monster, amount: number) {
    this.vfx(m.map, { skillName: m.name + ' chữa thương', skill: 'mend', weapon: 'Trượng', from: m.name, fromId: m.id, fromKind: 'monster', target: target.name, targetId: target.id, targetKind: 'monster', dmg: -amount, x: m.x, y: m.y, tx: target.x, ty: target.y });
  }
  /** Brings back the dead of the camps and adds or takes away monsters as hunters come and go. */
  private fillCamps() {
    if (!this.camps.size) return;
    const hunters: Player[] = [];
    this.state.players.forEach((p, id) => {
      if (!this.isDown(p) && !this.sessions.disconnectedAt.has(id)) hunters.push(p);
    });
    this.camps.populate(Date.now(), [...this.state.players.values()], hunters, this.state.npcs, spawn => {
      const mob = Object.assign(new Monster(), spawn);
      this.addMonster(mob);
      return mob;
    });
  }
  /** One short step of every monster: after its prey, or home once it was drawn too far from its ground. */
  private moveMonsters() {
    const now = Date.now();
    if (this.camps.size) {
      const hunters: { id: string; player: Player }[] = [];
      this.state.players.forEach((player, id) => {
        if (!this.isDown(player) && !player.retryingHit && !this.sessions.disconnectedAt.has(id) && !this.isProtected(player, now))
          hunters.push({ id, player });
      });
      this.camps.move(now, hunters, MELEE_RANGE, MONSTER_LEASH_RANGE, m => this.monsterDamage.delete(m.id),
        (m, id, player) => { if (canShoot(m) || roleRules(m).shot) this.shoot(m, id, player); }, m => m.movementFactor(now) * this.domainMove(m, now),
        (m, target, amount) => this.showMending(m, target, amount));
    }
    this.state.monsters.forEach(m => {
      if (m.alive && m.tier === 'chieftain') m.defenseClock.advance(m, now);
      if (!m.alive || this.camps.has(m.id)) return;
      const mob = m as any;
      if (typeof mob.spawnX !== 'number') markSpawn(m); // created outside the paths that mark it
      const home = Math.hypot(mob.spawnX - m.x, mob.spawnY - m.y), step = chaseSpeed(m.map, m.boss) * MONSTER_STEP_MS / 1000;
      const go = (x: number, y: number, dist: number, by: number) => { m.x += (x - m.x) / dist * by; m.y += (y - m.y) / dist * by; };
      if (home > MONSTER_LEASH_RANGE) mob.returning = true;
      if (mob.returning) {
        if (home > 30) { go(mob.spawnX, mob.spawnY, home, Math.min(step * HOMING, home)); return; }
        mob.returning = false; m.hp = m.maxHp; m.resetFight(); this.monsterDamage.delete(m.id);
      }
      const prey = this.preyOf(m);
      if (!prey) {
        if (home > 30) {
          m.clearControl();
          go(mob.spawnX, mob.spawnY, home, Math.min(step, home));
        } else m.movementFactor(now);
        return;
      }
      const factor = m.movementFactor(now) * this.domainMove(m, now);
      if (!factor || prey.dist <= MELEE_RANGE) return;
      go(prey.player.x, prey.player.y, prey.dist, Math.min(step * factor, prey.dist - MELEE_RANGE + 8)); // a little inside, so the blow lands
      if (canShoot(m)) this.shoot(m, prey.id, prey.player);
    });
  }
  private signups = new Set<string>();
  private fieldStart = 0;
  private fieldEnd = 0;
  private fieldScore = [0, 0];
  private nextPoint = 0;
  private fighters = new Map<string, {
    offline?: { x: number; y: number; hp: number; mp: number; cooldowns?: Map<string, number> };
    side: number; revive: number; moved: boolean; active: boolean;
    before: { map: string; x: number; y: number; hp: number; mp: number; maxHp: number; maxMp: number; speed: number; power: number; bonus: number };
  }>();

  private eligible(id: string) {
    const sid = this.sessionByCharacter.get(id), p = sid && this.state.players.get(sid);
    return sid && p && !p.map.startsWith('bicanh:') && !p.hits && !p.pendingPill && !this.isDown(p)
      && !this.sessions.disconnectedAt.has(sid) ? { sid, p } : undefined;
  }

  private tickField() {
    const now = worldClock.now(), { signing, start, end } = fieldTime(now);
    if (signing) {
      if (this.fieldStart !== start) {
        this.fieldStart = start;
        this.broadcast('toast', 'Huyết Sa Chiến Trường mở lúc 21 giờ. Ghi danh để tham chiến!');
      }
      for (const [sid, id] of this.characterIds) this.clients.getById(sid)?.send('battlefield', {
        joined: this.signups.has(id), count: this.signups.size, seconds: Math.ceil((start - now) / 1000),
      });
      return;
    }
    if (this.fieldStart && this.fieldStart <= now) {
      this.fieldStart = 0;
      this.broadcast('battlefield', null);
      const entries = [...this.signups].flatMap(id => {
        const entry = this.eligible(id);
        return entry ? [{ id, party: entry.p.partyId }] : [];
      });
      const teams = splitSides(entries);
      this.signups.clear();
      if (!teams || now >= end || now < start) {
        this.broadcast('toast', 'Hủy trận Huyết Sa vì không đủ 10 người hoặc không thể chia hai phe 5–10 người');
        return;
      }
      this.fieldEnd = end;
      this.nextPoint = now + 5000;
      this.fieldScore = [0, 0];
      teams.forEach((team, side) => {
        for (const id of team) {
          const { sid, p } = this.eligible(id)!;
          this.endEffect(sid, p);
          this.endDialogue(p);
          const { map, x, y, hp, mp, maxHp, maxMp, speed, power, bonus } = p;
          const before = { map, x, y, hp, mp, maxHp, maxMp, speed, power, bonus };
          this.fighters.set(id, { side, before, revive: 0, moved: false, active: false });
          this.sessions.dungeonReturn.set(sid, { map, x, y });
          Object.assign(p, arenaStats, CAMPS[side], { map: FIELD, meditating: false, speed: BASE_SPEED, banner: SIDES[side] });
          p.hp = p.maxHp; p.mp = p.maxMp;
          void this.savePlayer(sid);
        }
      });
      for (const { id } of entries) if (!this.fighters.has(id)) this.toast(this.sessionByCharacter.get(id)!, 'Hết chỗ phù hợp cho đội của bạn');
    }
    if (!this.fieldEnd) return;
    const remaining = [0, 0], holders = [0, 0];
    for (const [id, f] of this.fighters) {
      const sid = this.sessionByCharacter.get(id), p = sid && this.state.players.get(sid);
      if (!p || !sid || p.map !== FIELD) continue;
      remaining[f.side]++;
      if (f.revive && now >= f.revive) {
        Object.assign(p, CAMPS[f.side], { hp: p.maxHp, mp: p.maxMp });
        f.revive = 0;
      }
      if (!f.revive && !this.sessions.disconnectedAt.has(sid) && distance(p, POINT) <= RADIUS) {
        holders[f.side]++;
        f.active = true;
      }
    }
    if (now >= this.fieldEnd || !remaining[0] || !remaining[1]) {
      const diff = !remaining[0] || !remaining[1] ? remaining[0] - remaining[1] : this.fieldScore[0] - this.fieldScore[1];
      this.endField(diff === 0 ? -1 : diff > 0 ? 0 : 1);
      return;
    }
    if (now >= this.nextPoint) {
      this.nextPoint += 5000;
      if (!!holders[0] !== !!holders[1]) this.fieldScore[holders[0] ? 0 : 1]++;
    }
    for (const [id, f] of this.fighters) {
      const sid = this.sessionByCharacter.get(id);
      if (sid) this.clients.getById(sid)?.send('battlefield', {
        side: f.side, score: this.fieldScore, seconds: Math.ceil((this.fieldEnd - now) / 1000),
        revive: Math.max(0, Math.ceil((f.revive - now) / 1000)),
      });
    }
  }

  private endField(winner: number) {
    const score = this.fieldScore.join('–'), turn = this.fieldEnd;
    this.fieldEnd = 0;
    for (const [id, f] of this.fighters) {
      const sid = this.sessionByCharacter.get(id), p = sid && this.state.players.get(sid);
      if (sid && p && p.map === FIELD) {
        this.sessions.dungeonReturn.delete(sid);
        Object.assign(p, f.before, { banner: '' });
        this.settleChannel(sid, p);
        this.clients.getById(sid)?.send('battlefield', null);
        this.toast(sid, 'Huyết Sa ' + score + (winner < 0 ? ' hòa' : ' · ' + SIDES[winner] + ' thắng'));
      }
      void withCharacters([id], async chars => {
        const c = chars.get(id);
        if (!c) return;
        const record = c.state.battlefield ??= { wins: 0, losses: 0, draws: 0 };
        if (record.turn >= turn) return;
        record.turn = turn;
        record[winner < 0 ? 'draws' : winner === f.side ? 'wins' : 'losses']++;
        if (winner === f.side && f.moved && f.active) record.medal = true;
      }).catch(error => console.error('Không lưu được kết quả Huyết Sa', error));
    }
    this.fighters.clear();
  }

  private fieldSkill(client: Client, p: Player, skill: VfxMessage['skill'], skillName: string, pay: () => boolean) {
    const f = this.fighters.get(this.characterIds.get(client.sessionId)!);
    if (!f || f.revive || worldClock.now() >= this.fieldEnd) return;
    const cast = { skill, skillName, weapon: p.weapon, realm: p.realm, from: p.name, fromId: client.sessionId, fromKind: 'player' as const, x: p.x, y: p.y };
    if (skill === 'e' || (p.weapon === 'Trượng' && skill === 'r')) {
      if (!pay()) return;
      this.vfx(FIELD, { ...cast, tx: p.x, ty: p.y, dmg: -this.heal(p, arenaHealPct(p.weapon, skill)!) });
      return;
    }
    if (distance(p, CAMPS[f.side]) <= RADIUS) return this.toast(client.sessionId, 'Rời trại để tấn công');
    let enemyId = '';
    let target: Player | undefined, best = fieldReach(skill);
    for (const [id, enemy] of this.fighters) {
      if (enemy.side === f.side || enemy.revive) continue;
      const other = this.state.players.get(this.sessionByCharacter.get(id)!);
      if (!other || other.map !== FIELD || distance(other, CAMPS[enemy.side]) <= RADIUS) continue;
      const d = distance(p, other);
      if (d <= best) { best = d; target = other; enemyId = id; }
    }
    if (!target) return this.reply(client, skill, false, 'Không có đối thủ trong tầm');
    if (!pay()) return;
    f.active = true;
    const { hpDamage: raw } = resolveDamage({ skill, weapon: p.weapon, power: arenaStats.power, bonus: 0, hp: target.hp });
    const hpDamage = strikeDamage(p, raw);
    target.hp -= hpDamage;
    this.vfx(FIELD, { ...cast, tx: target.x, ty: target.y, dmg: hpDamage });
    if (!target.hp) {
      this.fieldScore[f.side] += 5;
      this.fighters.get(enemyId)!.revive = worldClock.now() + 5000;
    }
  }

  private readonly tribulations = new Tribulations({
    player: sessionId => this.state.players.get(sessionId),
    characterId: sessionId => this.characterIds.get(sessionId),
    connected: sessionId => !this.sessions.disconnectedAt.has(sessionId),
    isDown: p => this.isDown(p),
    toast: (sessionId, text) => { if (text) this.toast(sessionId, text); },
    reply: (client, ok, text) => this.reply(client, 'tribulation', ok, text),
    send: (sessionId, type, message) => { this.clients.getById(sessionId)?.send(type, message); },
    vfx: (map, payload) => this.vfx(map, payload),
    damage: (sessionId, p, amount, onlyOn) => { void this.damage(sessionId, p, amount, dmg => this.clients.getById(sessionId)?.send('shotHit', { map: onlyOn, targetId: sessionId, dmg }), onlyOn); },
    save: sessionId => this.savePlayer(sessionId),
    reload: sessionId => this.reloadPlayer(sessionId),
    addMonster: m => this.addMonster(m),
    createMonster: () => new Monster(),
    removeRealm: map => this.removeRealm(map),
    settleChannel: (sessionId, p) => this.settleChannel(sessionId, p),
    prepare: (sessionId, p) => { p.meditating = false; this.endDialogue(p); this.endEffect(sessionId, p); },
    settled: (sessionId, p, done) => this.settleTribulation(sessionId, p, done),
    setReturn: (sessionId, back) => { this.sessions.dungeonReturn.set(sessionId, back); },
    clearReturn: sessionId => { this.sessions.dungeonReturn.delete(sessionId); },
    clock: this.clock,
    roll: () => this.roll(),
  });
  private readonly duels = new Duels({
    settle: (id, p) => this.settleChannel(id, p),
    find: id => {
      const sessionId = this.sessionByCharacter.get(id), p = sessionId && this.state.players.get(sessionId);
      return sessionId && p ? { sessionId, p } : undefined;
    },
    connected: sessionId => !this.sessions.disconnectedAt.has(sessionId),
    busy: id => {
      const sid = this.sessionByCharacter.get(id), p = sid && this.state.players.get(sid);
      if (!sid || !p || this.sessions.disconnectedAt.has(sid)) return 'đang mất kết nối';
      if (this.isDown(p) || p.retryingHit) return 'đang trọng thương';
      if (p.map.startsWith('bicanh:')) return 'đang ở trong bí cảnh, tháp hoặc chiến trường';
      if (this.signups.has(id)) return 'đã ghi danh Huyết Sa';
      return p.hits || p.pendingPill ? 'đang bận giao tranh, hãy thử lại' : '';
    },
    send: (id, type, message) => { this.clients.getById(this.sessionByCharacter.get(id) ?? '')?.send(type, message); },
    prepare: (sessionId, p) => {
      this.endEffect(sessionId, p);
      this.endDialogue(p);
      for (const skill of Object.keys(SKILLS[p.weapon])) this.sessions.setCooldown(sessionId, skill, 0);
      this.clients.getById(sessionId)?.send('cooldownCut', { skills: Object.keys(SKILLS[p.weapon]), ms: Math.max(...Object.keys(SKILLS[p.weapon]).map(k => this.castStats(p,k).cooldown)) });
    },
    save: sessionId => void this.savePlayer(sessionId),
    vfx: (map, payload) => this.vfx(map, payload),
  });
  private async onDuel(client: Client, data?: { action?: unknown; to?: unknown; id?: unknown }) {
    const me = this.characterIds.get(client.sessionId), action = data?.action;
    try {
      if (!me) throw new GameError('Cần có nhân vật để thách đấu');
      if (action === 'invite') this.reply(client, 'duel', true, await this.duels.invite(me, this.characterIds.get(String(data?.to)) ?? ''));
      else if (action === 'accept' || action === 'refuse') this.reply(client, 'duel', true, this.duels.answer(me, data?.id, action === 'accept'));
    } catch (error) {
      if (!(error instanceof GameError)) console.error('[room] duel request failed:', me, error);
      this.reply(client, 'duel', false, error instanceof GameError ? error.message : 'Chưa gửi được lời thách đấu, hãy thử lại');
    }
  }

  onDispose() {
    if (clusterWorld === this) clusterWorld = undefined;
    openWorlds.delete(this);
  }

  onCreate() {
    if (process.env.CLUSTER_ID) claimWorld(this); else refuseOverflow();
    openWorlds.add(this);
    this.onMessage('battlefield', (client, join: unknown) => {
      const id = this.characterIds.get(client.sessionId);
      if (!id || !fieldTime(worldClock.now()).signing) return;
      if (join === false) this.signups.delete(id);
      else if (join === true && this.eligible(id)) this.signups.add(id);
      else return this.toast(client.sessionId, 'Hãy rời bí cảnh và hồi phục trước khi ghi danh');
      this.toast(client.sessionId, join ? 'Đã ghi danh Huyết Sa' : 'Đã hủy ghi danh');
    });
    this.clock.setInterval(() => this.tickField(), 1000);
    this.onMessage('duel', (client, data) => void this.onDuel(client, data));
    this.clock.setInterval(() => this.duels.tick(), 100);
    const state = new WorldState();
    for (const n of NPCS) { const npc = new Npc(); Object.assign(npc, n); state.npcs.push(npc); }
    for (const m of MONSTERS) { const mob = new Monster(); Object.assign(mob, m, { channel: this.firstChannel(m.map) }); markSpawn(mob); state.monsters.set(mob.id, mob); }
    for (const p of PORTALS) { const portal = new Portal(); Object.assign(portal, p, { realm: realmOfMap(p.to, MONSTERS) }); state.portals.push(portal); }
    state.announcement = announcementState();
    this.setState(state);
    this.walkNpcs();
    this.fillCamps();
    this.clock.setInterval(() => this.fillCamps(), 1000);
    this.clock.setInterval(() => this.walkNpcs(), 1000);
    this.clock.setInterval(() => this.closeChannels(), 5000);
    this.onMessage('mapChannels', client => { const p = this.state.players.get(client.sessionId); if (p) this.sendChannels(client, p); });
    this.onMessage('switchChannel', (client, to: unknown) => { const p = this.state.players.get(client.sessionId); if (p) this.switchChannel(client, p, to); });
    void this.worldBoss.tick();
    this.clock.setInterval(() => void this.worldBoss.tick(), 1000);
    void this.tickEvents();
    this.clock.setInterval(() => void this.tickEvents(), 1000);
    this.onMessage('pickHerb', client => void this.pickNightHerb(client));
    this.clock.setInterval(() => { this.state.time = worldClock.now(); this.state.players.forEach(p => this.startHuntDay(p)); }, 10_000);
    this.clock.setInterval(() => { this.state.players.forEach((_p, id) => void this.savePlayer(id)); }, 30000);
    this.onMessage('move', (client, data?: { x?: number; y?: number }) => {
      const p = this.state.players.get(client.sessionId); if (!p || p.retryingHit || this.isDown(p)) return;
      const to = { x: Number(data?.x) || p.x, y: Number(data?.y) || p.y };
      // Quãng đường được phép tích lũy theo thời gian (tối đa 40px) nên gói tin đến dồn cục vẫn đi đủ.
      const nowMs = Date.now();
      p.moveBudget = Math.min(40, p.moveBudget + (nowMs - (p.lastMove || nowMs)) * p.speed / 1000);
      p.lastMove = nowMs;
      const at = walk(p.map, p, to, p.moveBudget); // water, houses and trees stop everybody, riders and sword flyers too
      p.moveBudget -= Math.min(p.moveBudget, Math.hypot(at.x - p.x, at.y - p.y));
      if (at.x !== p.x || at.y !== p.y) {
        if (p.map === FIELD) {
          const f = this.fighters.get(this.characterIds.get(client.sessionId)!);
          if (f && distance(at, CAMPS[f.side]) > RADIUS) f.moved = true;
        }
        this.endDialogue(p, nowMs);
        p.meditating = false;
      }
      p.x = at.x; p.y = at.y;
      this.tickDomains(nowMs);
    });
    // Only for the play statistics: the server has no other way to tell the auto-farm from playing by hand.
    this.onMessage('autoFarm', (client, on: unknown) => {
      const played = this.sessions.play.get(client.sessionId); if (!played) return;
      countPlayed(played);
      played.auto = on === true;
    });
    this.clock.setInterval(() => void this.writePlayed(this.sessions.play.keys()), 60_000);
    this.onMessage('meditate', (client, on: unknown) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      p.meditating = !arenaName(p.map) && !isTribulation(p.map) && on === true && !p.retryingHit && !this.isDown(p) && !this.dialogueUntil(p);
    });
    this.onMessage('destinations', client => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const destinations = Object.entries(MAPS)
        .filter(([id]) => id !== baseMap(p.map) && p.visitedMaps.has(id) && PORTALS.some(pt => pt.to === id))
        .map(([id, map]) => ({ id, name: map.name }));
      client.send('destinations', destinations);
    });
    this.onMessage('travel', client => {
      const p = this.state.players.get(client.sessionId); if (!p || p.retryingHit || this.isDown(p)) return;
      const portal = PORTALS.find(pt => pt.map === baseMap(p.map) && canTake(pt, p));
      if (!portal) { this.reply(client, 'interact', false, 'Hãy đứng gần cổng truyền tống hoặc bước vào khu ruộng'); return; }
      this.arrive(client, p, portal, 'interact');
    });
    this.onMessage('teleport', (client, id: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const refuse = (text: string) => this.reply(client, 'teleport', false, text);
      if (this.isDown(p) || p.retryingHit) return refuse('Đang trọng thương, chờ hồi sinh');
      if (p.map.startsWith('bicanh:')) return refuse('Không thể dịch chuyển trong bí cảnh');
      const portal = PORTALS.find(pt => pt.to === id);
      if (!portal || !p.visitedMaps.has(portal.to)) return refuse('Bạn chưa tới bản đồ này');
      if (portal.to === baseMap(p.map)) return refuse('Bạn đang ở bản đồ này');
      this.arrive(client, p, portal, 'teleport');
    });
    this.onMessage('domain', client => {
      const p = this.state.players.get(client.sessionId); if (p) this.tryOpenDomain(client, p);
    });
    this.onMessage('skill', (client, action: string) => {
      const p = this.state.players.get(client.sessionId); if (!p || p.retryingHit || this.isDown(p)) return;
      const soul = action === 'soul1' || action === 'soul2' ? action : undefined;
      const chosen = soul && soulSlots(p)[soul === 'soul1' ? 0 : 1];
      if (soul && (!chosen || isTribulation(p.map))) return this.reply(client, soul, false, 'Không thể dùng hồn kỹ lúc này');
      const counter = action === 'counter';
      if (counter && arenaName(p.map)) return;
      const skill = chosen || counter ? 'normal' : action;
      if (skill !== 'normal' && skill !== 'q' && skill !== 'w' && skill !== 'e' && skill !== 'r') return;
      this.endDialogue(p);
      const now = Date.now();
      const cast = this.castStats(p, skill);
      const key = chosen ? 'soul-ring-' + chosen.slot : skill;
      if (chosen) {
        cast.mp = 0;
        cast.cooldown = chosen.cooldown;
      }
      const { cooldown: cdMs, mp: mpCost, range, vfxTier } = cast;
      if (now - this.sessions.cooldownAt(client.sessionId, key) < cdMs) return;
      if (chosen) cast.multiplier = soulMultiplier(p, chosen, k => this.castStats(p, k));
      const skillName = chosen?.name || SKILLS[p.weapon]?.[skill] || skill;
      // Chỉ trừ MP + vào cooldown khi chiêu thật sự có mục tiêu (chiêu 'e'
      // tự hồi máu nên mục tiêu là chính mình). Đánh hụt không mất gì.
      const payCost = (): boolean => {
        if (p.mp < mpCost) { this.reply(client, skill, false, 'Không đủ linh lực (MP)'); return false; }
        p.mp -= mpCost; this.sessions.setCooldown(client.sessionId, key, now); p.meditating = false; return true;
      };
      if (p.map === FIELD) return this.fieldSkill(client, p, skill, skillName, payCost);
      if (inDuel(p)) return this.duels.skill(this.characterIds.get(client.sessionId)!, p, cast.multiplier, { skill, skillName, soul, fromId: client.sessionId }, payCost, text => this.reply(client, action, false, text));
      if (skill === 'e') {
        if (isTribulation(p.map)) { this.reply(client, skill, false, 'Không hồi máu trong thiên kiếp'); return; }
        if (!payCost()) return;
        const e = healSkill(p.weapon), healed = this.heal(p, cast.healPct), mpBefore = p.mp;
        if (e.mpPct) p.mp = Math.min(p.maxMp, p.mp + healAmount(p.maxMp, e.mpPct));
        this.startEffect(client.sessionId, p, e);
        this.reply(client, skill, true, `${skillName}: hồi ${healed} HP${e.mpPct ? `, ${p.mp - mpBefore} linh lực` : ''}`);
        this.vfx(p.map, { skillName, skill, weapon: p.weapon, realm: p.realm, vfxTier, from: p.name, fromId: client.sessionId, fromKind: 'player', dmg: -healed, heals: this.supportParty(p, e, now), x: p.x, y: p.y, tx: p.x, ty: p.y });
        return;
      }
      if (skill === 'r' && p.weapon === 'Trượng') {
        const { targets, wait } = staffHealTargets(p, this.state.players.entries(), (pl, id) => this.staffHealWait(pl, id, now));
        if (!targets.length) {
          this.reply(client, skill, false, skillName + (Number.isFinite(wait)
            ? `: chờ thêm ${Math.ceil(wait / 1000)} giây để nhận hồi máu` : ': không ai trong tầm cần hồi máu'));
          return;
        }
        if (!payCost()) return;
        const heals = targets.map(pl => {
          const amount = this.heal(pl, cast.healPct);
          if (amount * 100 >= pl.maxHp * STAFF_HEAL.lockPct) pl.staffHealUntil = now + cdMs;
          return { x: pl.x, y: pl.y, amount };
        });
        this.reply(client, skill, true, `${skillName}: hồi máu cho ${heals.length} người`);
        this.vfx(p.map, { skillName, skill, weapon: p.weapon, realm: p.realm, vfxTier, from: p.name, fromId: client.sessionId, fromKind: 'player', heals, x: p.x, y: p.y, tx: p.x, ty: p.y });
        this.pullInDomain(p, now);
        return;
      }
      // Only monsters: no strike ever lands on another player.
      let target: Monster | undefined; let best = 1e9;
      this.state.monsters.forEach(m => {
        if (!m.alive || m.hidden || !sameChannel(m, p)) return;
        if (counter && (m.returning || now >= (m.fight.counterUntil.get(p) ?? 0))) return;
        const d = reachTo(p, m);
        if (d < best) { best = d; target = m; }
      });
      if (counter && (!target || best > range)) return;
      if (!target || best > range) { this.reply(client, action, false, skillName + ': không có quái trong tầm'); return; }
      if (!payCost()) return;
      p.lastCombatAt = now;
      p.portalSafeUntil = 0;
      p.npcSafeBlockedUntil = Math.max(p.npcSafeBlockedUntil, now + NPC_SAFE_COMBAT_MS);
      if (target.boss) p.dialogueBlockedUntil = Math.max(p.dialogueBlockedUntil, now + TALK_REENTRY_MS);
      if (chosen) cast.multiplier *= soulBonus(p.weapon, best, target);
      const targets = chosen || counter ? [target] : this.strikeList(client.sessionId, p, skill, target);
      const [main, ...others] = targets.map((mob, i) => {
        const { dmg, tier, behind, ticks, reduced, trueShare } = this.strikeOn(p, mob, skill, cast, strikeSharePct(i), client.sessionId);
        // Splash goes through hitMonster() like a main hit, so a chieftain's shield and thorns count it the same way. Control and drain stay on the main target.
        const effect = chosen ? chosen.slot === 2 ? 'slow' : undefined : strikeEffect(p.weapon, skill);
        let { hpDamage, absorbedByShield, finalDamage } = this.hitMonster(client.sessionId, p, mob, dmg, now, i ? undefined : effect, i || chosen ? 0 : cast.drainPct);
        if (chosen) for (const proc of soulProcs({ amount: hpDamage }, chosen, p.weapon, p.hp < p.maxHp)) {
          if (proc.kind === 'drain') p.hp = Math.min(p.maxHp, p.hp + proc.amount);
          else if (mob.hp > 0 && proc.kind === 'poison') {
            if (!mob.returning) this.wounds.start(mob, client.sessionId, 'poison', [proc.amount], now, false, chosen.slot);
          } else if (mob.hp > 0) {
            const extra = this.hitMonster(client.sessionId, p, mob, proc.amount, now, undefined, 0, proc.noProc);
            hpDamage += extra.hpDamage; absorbedByShield += extra.absorbedByShield; finalDamage += extra.finalDamage;
          }
        }
        const burst = this.woundMonster(client.sessionId, p, mob, skill, ticks, now, i > 0);
        return { dmg: finalDamage, hpDamage, absorbedByShield, burst, hitTier: tier, behind, reduced, trueShare };
      });
      if (!chosen) this.cutCooldowns(client, p, skill, now);
      this.vfx(p.map, { skillName, skill, soul, weapon: p.weapon, realm: p.realm, vfxTier, from: p.name, fromId: client.sessionId, fromKind: 'player', target: target.name, targetId: target.id, targetKind: 'monster', ...main, x: p.x, y: p.y, tx: target.x, ty: target.y,
        ...(others.length && { others: others.map((hit, i) => { const { id, x, y } = targets[i + 1]; return { id, x, y, ...hit }; }) }) });
      for (const mob of targets) if (mob.hp <= 0) this.killMonster(mob, client.sessionId, now);
      if (skill === 'r') this.pullInDomain(p, now);
    });
    this.onMessage('artifact', (client) => {
      const p = this.state.players.get(client.sessionId); if (!p || p.retryingHit || this.isDown(p)) return;
      const arena = arenaName(p.map); if (arena) return this.reply(client, 'artifact', false, 'Không dùng được trong ' + arena);
      this.endDialogue(p);
      const now = Date.now();
      if (now - this.sessions.cooldownAt(client.sessionId, 'artifact') < COOLDOWN_MS.artifact) { this.reply(client, 'artifact', false, 'Pháp bảo đang hồi chiêu'); return; }
      this.sessions.setCooldown(client.sessionId, 'artifact', now); p.meditating = false;
      const healed = this.heal(p, artifactHealPct(p.artifact)), mpBefore = p.mp;
      const mpPct = artifactMpPct(p.artifact);
      if (mpPct) p.mp = Math.min(p.maxMp, p.mp + healAmount(p.maxMp, mpPct));
      if (p.artifact === 'Nghịch Mệnh Châu') {
        if (p.lastCombatAt > 0 && now - p.lastCombatAt <= ARTIFACT_COMBAT_MS) {
          const paid = this.earnHunt(client.sessionId, p, 10); this.levelUp(client.sessionId, p);
          this.reply(client, 'artifact', true, `Nghịch Mệnh Châu: +${paid} tu vi, hồi ${healed} HP`);
        } else {
          this.reply(client, 'artifact', true, `Nghịch Mệnh Châu: hộ thể hồi ${healed} HP (cần vừa giao tranh để nhận tu vi)`);
        }
      } else this.reply(client, 'artifact', true, `${p.artifact}: hộ thể hồi ${healed} HP${mpPct ? `, ${p.mp - mpBefore} linh lực` : ''}`);
      this.vfx(p.map, { skillName: p.artifact, skill: 'artifact', weapon: p.weapon, realm: p.realm, from: p.name, fromId: client.sessionId, fromKind: 'player', dmg: -healed, x: p.x, y: p.y, tx: p.x, ty: p.y });
    });
    this.onMessage('equipArtifact', (client, name: string) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      if (['Nghịch Mệnh Châu','Phá Hồn Tiên','Phong Tiên Ấn'].includes(name)) {
        p.artifact = name;
        void this.savePlayer(client.sessionId);
        this.reply(client, 'equipArtifact', true, 'Đã trang bị pháp bảo: ' + name);
      } else this.reply(client, 'equipArtifact', false, 'Không có pháp bảo này');
    });
    this.onMessage('pvp', () => { /* Legacy clients. Huyết Sa uses only skill and server-side target selection. */ });
    // AI quái: đuổi theo và đánh trả người chơi gần nhất cùng map; hồi MP dần.
    // Boss không với tới thì phóng linh đạn, nên giữ khoảng cách không còn an toàn.
    // Leash: bị kéo xa điểm spawn > MONSTER_LEASH_RANGE thì bỏ đuổi, chạy về
    // bãi (moveMonsters, hồi máu dần, không đánh trả) tới khi gần bãi mới hoạt động lại.
    this.clock.setInterval(() => {
      const now = Date.now();
      this.state.players.forEach((pl, id) => {
        if (this.isDown(pl) || pl.retryingHit || this.sessions.disconnectedAt.has(id) || this.dialogueUntil(pl, now)) return;
        const rested = now - pl.lastCombatAt >= REST_DELAY_MS, sits = rested && pl.meditating;
        pl.mp = Math.min(pl.maxMp, pl.mp + mpRegen(pl.maxMp) * (sits ? MEDITATE_REGEN.mp : 1));
        if (arenaName(pl.map) || isTribulation(pl.map)) return;
        if (pl.hp < pl.maxHp && rested) {
          pl.hp = Math.min(pl.maxHp, pl.hp + Math.ceil(pl.maxHp / 10) * (sits ? MEDITATE_REGEN.hp : 1));
        }
        if (sits) this.meditate(id, pl);
        if (sits && pl.realm === 'Thông Mạch' && pl.layer === TOP_LAYER) pl.kienTuongMs = Math.min(60_000, pl.kienTuongMs + TICK_MS);
      });
      this.state.monsters.forEach(m => {
        if (!m.alive) return;
        if ((m as any).returning) {
          m.hp = Math.min(m.maxHp, m.hp + Math.ceil(m.maxHp * 0.1));
          if (m.hp === m.maxHp) this.monsterDamage.delete(m.id); // back to full: earlier damage no longer counts
          return;
        }
        if (m.hidden || m.control.stunned(now) || now < m.fight.blowAt || roleRules(m).shot) return;
        const prey = this.preyOf(m);
        if (prey && prey.dist <= MELEE_RANGE + bodyOf(m) && (!this.camps.has(m.id) || clearStep(m.map, m, prey.player))) {
          m.fight.blowAt = now + (roleRules(m).blowMs ?? 0) - TICK_MS / 2; // half a tick early, so a late timer does not cost it a whole one
          this.monsterHit(m, prey.id, prey.player, dealt => this.vfx(m.map, { skillName: m.name + ' tấn công', skill: 'normal', weapon: m.name.startsWith('Tâm Ma') ? prey.player.weapon : 'Quyền', from: m.name, fromId: m.id, fromKind: 'monster', target: prey.player.name, targetId: prey.id, targetKind: 'player', dmg: dealt, x: m.x, y: m.y, tx: prey.player.x, ty: prey.player.y }));
        }
      });
    }, TICK_MS);
    this.clock.setInterval(() => this.moveMonsters(), MONSTER_STEP_MS);
    this.clock.setInterval(() => this.tickDomains(), MONSTER_STEP_MS);
    this.clock.setInterval(() => this.tickWounds(), WOUND_STEP_MS);
    // Boss báo vùng đỏ rồi mới đánh đúng vùng đó, và giãn nhịp giữa các boss cùng bản đồ
    // để không nổ cùng lúc và chồng lên nhau.
    this.clock.setInterval(() => {
      const now = Date.now();
      const firedMaps = new Set<string>();
      // A boss shared by all channels comes first and keeps the gap to those of every channel. While it waits for one, they hold back.
      const casters = [...this.state.monsters.values()].filter(m => m.boss || m.tier === 'chieftain').sort((a, b) => Number(a.channel > 0) - Number(b.channel > 0));
      const resting = (zone: string) => (this.mapUltReadyAt.get(zone) || 0) > now;
      casters.forEach(m => {
        // A chieftain only takes turns with the others of its camp: the next camp is out of sight.
        const slam = m.boss ? BOSS_ULT : CHIEFTAIN_SLAM, zone = m.boss ? zoneOf(m) : `${zoneOf(m)} ${m.id.slice(0, m.id.lastIndexOf(':'))}`;
        if (!m.alive || m.hidden || m.returning || firedMaps.has(zone) || resting(zone)) return;
        if (m.boss && (firedMaps.has(m.map) || resting(m.map))) return;
        if ((this.bossUltReadyAt.get(m.id) || 0) > now) return;
        let hasNearby = false;
        this.state.players.forEach((pl, id) => {
          if (sameChannel(pl, m) && !this.sessions.disconnectedAt.has(id) && !this.isProtected(pl, now) && Math.hypot(pl.x - m.x, pl.y - m.y) <= slam.triggerRange) hasNearby = true;
        });
        if (!hasNearby) return;
        firedMaps.add(zone);
        if (m.boss && !m.channel && this.channels.open(m.map).some(channel => resting(zoneOf({ map: m.map, channel })))) return;
        this.bossUltReadyAt.set(m.id, now + slam.everyMs);
        this.mapUltReadyAt.set(zone, now + BOSS_ULT.mapGapMs);
        const { map, x, y } = m, blast = m.hit ? m.hit * 3 : m.boss ? BOSS_ULT.damage : m.blow * CHIEFTAIN_SLAM.hits;
        const area = { weapon: 'Đao', from: m.name, fromId: m.id, fromKind: 'monster' as const, x, y, tx: x, ty: y, radius: slam.radius, warningMs: slam.warningMs };
        this.vfx(map, { ...area, skillName: '⚠ ' + m.name + ' sắp tung tuyệt kỹ, rời vùng đỏ!', skill: 'telegraph' });
        this.clock.setTimeout(() => {
          if (!m.alive || m.map !== map) return;
          const guarded: Record<string, number> = {}; // who takes less than everybody else in the zone
          this.state.players.forEach((pl, id) => { const dmg = this.taken(pl, blast); if (sameChannel(pl, m) && dmg !== blast) guarded[id] = dmg; });
          this.vfx(map, { ...area, skillName: m.name + ' tuyệt kỹ!', skill: 'r', dmg: blast, guarded });
          this.state.players.forEach((pl, id) => {
            if (!sameChannel(pl, m) || this.isDown(pl) || pl.retryingHit || this.sessions.disconnectedAt.has(id) || Math.hypot(pl.x - x, pl.y - y) >= slam.radius) return;
            this.monsterHit(m, id, pl, undefined, undefined, blast);
          });
        }, slam.warningMs);
      });
    }, 1000);
    // Nobody calls the boss any more. The handler stays because Colyseus disconnects a client whose message has none.
    this.onMessage('worldBoss', (client) => this.reply(client, 'worldBoss', false, `Boss thế giới tự xuất hiện lúc ${BOSS_HOURS_TEXT} mỗi ngày`));
    this.onMessage('dungeon', (client, action: string) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      const arena = arenaName(p.map); if (arena) return this.reply(client, 'dungeon', false, 'Không dùng được trong ' + arena);
      if (this.isDown(p)) { this.reply(client, 'dungeon', false, 'Đang trọng thương, chờ hồi sinh'); return; }
      // A tower floor is left by its own message and has no chest.
      if (isTower(p.map) && (action === 'chest' || action === 'leave')) { this.reply(client, 'dungeon', false, 'Bạn đang ở Tháp Thử Thách'); return; }
      if (isTribulation(p.map) && (action === 'chest' || action === 'leave')) { this.reply(client, 'dungeon', false, 'Bạn đang độ thiên kiếp'); return; }
      if (action === 'enter') {
        const no = this.dungeonRefusal(client.sessionId, p);
        if (no) this.reply(client, 'dungeon', false, no); else this.enterDungeon([client.sessionId]);
      } else if (action === 'party') { this.callParty(client, p);
      } else if (action === 'accept' || action === 'refuse') { this.answerCall(client, p, action === 'accept');
      } else if (action === 'chest') {
        if (!p.map.startsWith('bicanh:') || this.sessions.dungeonClaimed.has(client.sessionId)) { this.reply(client, 'dungeon', false, 'Rương đã mở hoặc chưa vào bí cảnh'); return; }
        let alive = 0, level = 1; this.state.monsters.forEach(m => { if (m.map === p.map) { level = m.level; if (m.alive) alive++; } });
        if (alive > 0) { this.reply(client, 'dungeon', false, 'Còn ' + alive + ' quái trong bí cảnh'); return; }
        this.sessions.dungeonClaimed.add(client.sessionId);
        p.dungeonChestState = 'claimed';
        const { stones, cultivation, pills } = dungeonChest(level);
        p.spiritStones += stones; p.cultivation += cultivation; this.levelUp(client.sessionId, p);
        p.pendingItems['Ngưng Khí Đan'] = (p.pendingItems['Ngưng Khí Đan'] || 0) + pills;
        const offered = this.characterIds.has(client.sessionId) ? rollDungeonRing(p.realm, p.soulPity.dungeon, () => this.roll()) : { pity: p.soulPity.dungeon };
        p.soulPity = { ...p.soulPity, dungeon: offered.pity };
        const ringNote = offered.ring ? this.keepRing(p, makeRing({ ...offered.ring, id: randomUUID() })) : '';
        void this.savePlayer(client.sessionId);
        this.reply(client, 'dungeon', true, `Mở rương bí cảnh: +${stones} Linh Thạch, +${cultivation} tu vi, +${pills} Ngưng Khí Đan${ringNote}`);
      } else if (action === 'leave') {
        if (!p.map.startsWith('bicanh:')) { this.reply(client, 'dungeon', false, 'Bạn không ở trong bí cảnh'); return; }
        const back = this.sessions.dungeonReturn.get(client.sessionId) ?? { map: 'village', ...VILLAGE_SPAWN };
        this.leaveDungeon(client.sessionId, p.map);
        p.meditating = false;
        this.endEffect(client.sessionId, p);
        Object.assign(p, back);
        this.settleChannel(client.sessionId, p);
        this.reply(client, 'dungeon', true, 'Đã rời bí cảnh');
      }
    });
    this.onMessage('tribulation', (client, payload: unknown) => {
      if (payload === 'leave') { void this.tribulations.leave(client); return; }
      void this.tribulations.start(client, payload);
    });
    this.onMessage('tower', (client, action: unknown) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      if (action !== 'leave') { void this.climbTower(client, action); return; }
      if (!isTower(p.map) || this.isDown(p)) { this.reply(client, 'tower', false, 'Bạn không ở trong tháp'); return; }
      this.exitTower(client.sessionId, p, 'Đã rời Tháp Thử Thách');
      this.reply(client, 'tower', true, 'Đã rời tháp');
    });
    // 'setBonus' từ client bị bỏ qua hoàn toàn: bonus do server tự tính từ
    // state DB khi join + mỗi lần syncState (computeBonus). Giữ handler rỗng
    // vì Colyseus đá client gửi message không có handler — client cũ còn gửi
    // setBonus sẽ không bị disconnect, nhưng số nó gửi không có tác dụng gì.
    this.onMessage('setBonus', () => { /* bỏ qua, xem computeBonus */ });
    this.onMessage('chat', async (client, value: unknown) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      const request = readChat(value);
      if (!request) return client.send('toast', 'Kênh chat hoặc người nhận không hợp lệ');
      const clean = request.text.trim().slice(0, 200);
      if (!clean) return;
      const now = Date.now();
      const times = (this.sessions.chatTimes.get(client.sessionId) || [])
        .filter(t => now - t < CHAT_RATE_LIMIT.windowMs);
      if (times.length >= CHAT_RATE_LIMIT.maxMessages) {
        this.sessions.chatTimes.set(client.sessionId, times);
        client.send('toast', 'Chat quá nhanh, hãy chờ vài giây rồi gửi tiếp');
        return;
      }
      times.push(now); this.sessions.chatTimes.set(client.sessionId, times);
      request.text = maskBannedWords(clean);
      try {
        await routeChat(client, this.characterIds.get(client.sessionId), p.name, request, clean);
      } catch (error) {
        console.error('[room] chat failed:', error);
        client.send('toast', 'Chưa gửi được tin nhắn, vui lòng thử lại');
      }
    });
    this.onMessage('ackEconomyNotices', ackEconomyNotices);
    // Client gửi sau mỗi lần gọi API làm thay đổi Linh Thạch/tu vi/trang bị
    // (mua bán, luyện đan, nhận thưởng...) để room nạp lại số liệu + tính lại
    // bonus từ DB, tránh room giữ số cũ rồi ghi đè. Phần thưởng phía room chưa
    // kịp save (delta so với savedBase) được cộng thêm để không mất công đánh quái.
    this.onMessage('syncState', async (client) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      const now = Date.now();
      if (now - (this.sessions.syncTimes.get(client.sessionId) || 0) < 500) return; // chống spam truy vấn DB
      this.sessions.syncTimes.set(client.sessionId, now);
      if (!this.characterIds.get(client.sessionId)) return;
      await this.reloadPlayer(client.sessionId);
    });
    // Nói chuyện với NPC: trả lời thoại, lần đầu gặp mỗi NPC được thưởng
    // Linh Thạch + tu vi (ghi vào state.npcTalked trong DB qua savePlayer).
    // Payload: 'npc-ly' hoặc { npcId: 'npc-ly' } / { id: 'npc-ly' }.
    this.onMessage('npcTalkEnd', client => {
      const p = this.state.players.get(client.sessionId);
      if (p) this.endDialogue(p);
    });
    this.onMessage('npcTalkRenew', (client, npcId: unknown) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      const now = Date.now(), until = this.dialogueUntil(p, now);
      const talk = p.dialogue;
      if (!until || !talk || talk.npc.id !== npcId) return;
      if (until - now <= TALK_RENEW_WINDOW_MS) talk.until = now + TALK_PROTECTION_MS;
      client.send('npcTalkProtection', { npcId, remainingMs: talk.until - now });
    });
    this.onMessage('npcTalk', async (client, data: string | { npcId?: string; id?: string; protect?: boolean }) => {
      const p = this.state.players.get(client.sessionId); if (!p || this.isDown(p)) return;
      const npcId = typeof data === 'string' ? data : String(data?.npcId || data?.id || '');
      const npc = this.state.npcs.find(n => n.id === npcId); // the live one: people walk around
      if (!npc) {
        client.send('npcTalk', { npcId, dialogue: null, firstTime: false, reward: null, error: 'NPC không tồn tại' });
        client.send('toast', 'Không tìm thấy NPC này');
        return;
      }
      const protect = typeof data === 'object' && data?.protect === true;
      if (protect && p.hits) {
        // Settle already queued hits before granting protection. Closing or acting cancels this request.
        const request = Symbol();
        p.pendingDialogue = request;
        await p.hits;
        if (p.pendingDialogue !== request) return;
        p.pendingDialogue = undefined;
        if (this.state.players.get(client.sessionId) !== p || this.sessions.disconnectedAt.has(client.sessionId) || this.isDown(p)) return;
      }
      if (npc.map !== baseMap(p.map) || Math.hypot(npc.x - p.x, npc.y - p.y) > NPC_TALK_RANGE) {
        client.send('npcTalk', { npcId, name: npc.name, role: npc.role, dialogue: null, firstTime: false, reward: null, error: 'too_far' });
        client.send('toast', 'Hãy lại gần ' + npc.name + ' rồi nói chuyện');
        return;
      }
      const now = Date.now();
      let protectionUntil = 0;
      if (protect) {
        const active = this.dialogueUntil(p, now);
        if (p.dialogue?.npc === npc) protectionUntil = active;
        else if (!active && now >= p.dialogueBlockedUntil) {
          protectionUntil = now + TALK_PROTECTION_MS;
          p.dialogue = { npc, map: p.map, until: protectionUntil };
          p.meditating = false;
        }
      }
      let talked = this.sessions.npcTalked.get(client.sessionId);
      if (!talked) { talked = new Set(); this.sessions.npcTalked.set(client.sessionId, talked); }
      const firstTime = !talked.has(npcId);
      if (firstTime) { // đánh dấu đồng bộ trước mọi await để 2 tin nhắn liên tiếp không nhận thưởng 2 lần
        talked.add(npcId);
        p.spiritStones += NPC_TALK_REWARD.spiritStones;
        p.cultivation += NPC_TALK_REWARD.cultivation;
        this.levelUp(client.sessionId, p);
        void this.savePlayer(client.sessionId); // lưu thưởng + state.npcTalked ngay
      }
      client.send('npcTalk', {
        npcId, name: npc.name, role: npc.role, dialogue: npc.dialogue, firstTime,
        reward: firstTime ? { ...NPC_TALK_REWARD } : null,
        protectionUntil, remainingMs: Math.max(0, protectionUntil - now),
        safeZone: this.inNpcSafeZone(p, now),
        spiritStones: p.spiritStones, cultivation: p.cultivation,
      });
      client.send('toast', npc.name + ': ' + npc.dialogue +
        (firstTime ? ` (+${NPC_TALK_REWARD.spiritStones} Linh Thạch, +${NPC_TALK_REWARD.cultivation} tu vi)` : ''));
    });
  }
  // Nạp lại số liệu từ DB sau khi API đổi nhân vật. Phần room kiếm được mà chưa lưu (chênh với
  // savedBase) được cộng thêm để không mất công đánh quái.
  private async loadSocial(characterId: string, guildId?: string | null) {
    const [guild, party, friends, moderation] = await Promise.all([
      guildId ? first(pool, qb.selectFrom('guilds').select('level').where('id', '=', guildId)) : undefined,
      first(pool, partyOf(characterId)),
      friendNames(characterId),
      this.loadModeration(characterId),
    ]);
    return {
      ...moderation,
      friends, guildLevel: guild?.level ?? 0,
      partyId: party?.party_id ?? '',
    };
  }
  private async loadModeration(characterId: string) {
    const [blocks, account] = await Promise.all([
      run(pool, qb.selectFrom('blocks as b').innerJoin('characters as c', 'c.id', 'b.blocked_id').select(['c.id', 'c.name']).where('b.blocker_id', '=', characterId)),
      first(pool, qb.selectFrom('users as u').innerJoin('characters as c', 'c.user_id', 'u.id').select('u.muted_until').where('c.id', '=', characterId)),
    ]);
    return {
      blocked: new Set(blocks.map(row => row.id)), blockedNames: blocks.map(row => row.name),
      mutedUntil: account?.muted_until?.getTime() ?? 0,
    };
  }
  private async reloadPlayer(sessionId: string) {
    const characterId = this.characterIds.get(sessionId); if (!characterId) return;
    await withCharacterLock(characterId, async () => {
      try {
        const c = await first(pool, qb.selectFrom('characters').selectAll().where('id', '=', characterId));
        const p = this.state.players.get(sessionId);
        if (!c || !p || this.characterIds.get(sessionId) !== characterId) return;
        const base = this.sessions.savedBase.get(sessionId) ?? { spiritStones: p.spiritStones, cultivation: p.cultivation };
        p.spiritStones = c.spirit_stones + (p.spiritStones - base.spiritStones);
        p.cultivation = c.cultivation + (p.cultivation - base.cultivation);
        this.sessions.savedBase.set(sessionId, { spiritStones: c.spirit_stones, cultivation: c.cultivation });
        this.adoptRealm(p, c);
        const state = withDefaults(c).state;
        const social = await this.loadSocial(characterId, state.guildId);
        const newParty = p.partyId !== social.partyId;
        if (newParty) this.endPartyGuard(sessionId, p);
        Object.assign(p, social);
        if (newParty) this.tellPartyChannel(sessionId, p);
        p.guildId = state.guildId ?? null;
        const client = this.clients.getById(sessionId);
        if (client) this.sendContacts(client, p);
        this.applyStats(p, state);
        const bag = readBag(state);
        p.soulRings = bag.rings; p.soulRingHold = bag.hold; p.soulPity = bag.pity;
        p.soulAbsorbed = Array.isArray(state.soulAbsorbed) ? state.soulAbsorbed : Array.isArray(state.absorbedRings) ? state.absorbedRings : [];
        p.woundUntil = Number(state.woundUntil) || 0;
        p.kienTuongMs = Number(state.kienTuongMs) || (state.kienTuong ? 60_000 : 0);
        p.pendingTrial = state.tribulationTrial;
        p.onboardingStep = normalizeOnboardingStep(c.onboarding_step);
        this.levelUp(sessionId, p);
        this.clients.getById(sessionId)?.send('syncState', { spiritStones: p.spiritStones, cultivation: p.cultivation, bonus: p.bonus, realm: p.realm, layer: p.layer, onboardingStep: p.onboardingStep, synced: true });
      } catch (e) {
        console.error('[room] reload failed:', characterId, e);
        this.toast(sessionId, 'Chưa đồng bộ được Linh Thạch/tu vi từ máy chủ');
      }
    });
  }
  // Cảnh giới chỉ đổi qua API (độ kiếp, cầu Chí Tôn) nên DB luôn đúng; tầng tăng trong room.
  private adoptRealm(p: Player, row: { realm: string; layer: number }) {
    if (row.realm === p.realm) { p.layer = Math.max(p.layer, row.layer); return; }
    p.realm = row.realm; p.layer = row.layer;
    this.applyStats(p, (row as any).state); this.refill(p);
  }
  // Lưu nhân vật xuống DB với hàng đã khóa: Linh Thạch/tu vi cộng phần chênh so với savedBase,
  // state được trộn vào bản mới nhất, không bao giờ ghi realm.
  // leaving: there is no later save, so a failed write moves to `unsaved` instead of staying in the room.
  async savePlayer(sessionId: string, leaving = false) {
    const characterId = this.characterIds.get(sessionId);
    if (!characterId || !this.state.players.has(sessionId)) return;
    try {
      await withCharacterLock(characterId, () => this.saveLocked(sessionId, characterId, leaving));
    } catch (e) { countSaveError(); console.error('[room] save failed, will retry:', characterId, e); }
  }
  private async saveLocked(sessionId: string, characterId: string, leaving = false) {
    const p = this.state.players.get(sessionId);
    if (!p || this.characterIds.get(sessionId) !== characterId) return; // đã bị session mới tiếp quản
    await this.waitForCombat(p);
    const base = this.sessions.savedBase.get(sessionId) ?? { spiritStones: p.spiritStones, cultivation: p.cultivation };
    const deltaStones = p.spiritStones - base.spiritStones;
    const deltaCultivation = p.cultivation - base.cultivation;
    const events = p.pendingDaily.slice();
    const items = { ...p.pendingItems };
    const rings = p.pendingRings.slice();
    const snap = snapshotPlayerFields(p);
    const talked = [...(this.sessions.npcTalked.get(sessionId) || [])];
    const dungeonExit = this.sessions.dungeonReturn.get(sessionId);
    // In a fight between players what is saved is what they came with.
    const beforeMatch = () => p.map === FIELD ? this.fighters.get(characterId)?.before : inDuel(p) ? this.duels.before(characterId) : undefined;
    // A failed departure can retry after the match is over and the player has left the room.
    const departedField = leaving ? beforeMatch() : undefined;
    let savedHit: string | undefined;
    let savedBag: { rings: SoulRing[]; hold: SoulRing[] } | undefined;
    const write = () => tx(async (client) => {
      const c = (await lockCharacters(client, [characterId])).get(characterId)!;
      this.adoptRealm(p, c);
      for (const event of events) {
        if (event.id === 'hunt') countStoryKill(c, event.map);
        if (event.stamp === c.state.quests.daily.stamp) advanceDaily(c, event.id, 1, event.map);
      }
      // A lost COMMIT acknowledgement leaves the outcome unknown until this locked read.
      // Clearing the receipt and returning an interrupted pill share the same row update.
      if (p.pendingPill && p.pendingPill.id === c.state.vitals?.pillId) {
        if (p.pendingPill.defeats !== p.defeats) giveItem(c, 'Hồi Xuân Đan');
        else { p.appliedPill = p.pendingPill.id; this.refill(p); p.pendingPill = undefined; }
      }
      const beforeField = departedField ?? beforeMatch();
      const position = savePosition(beforeField ?? p, dungeonExit);
      savedHit = p.hitId;
      // In the tower what is saved is what the player walked in with, like the position.
      const towerBefore = isTower(p.map) ? this.sessions.towerRuns.get(sessionId)?.before : undefined;
      const challengeBefore = isTribulation(p.map) ? this.tribulations.beforeOf(sessionId) : undefined;
      savePlayerFields(snap, c, { live: p, towerBefore, challengeBefore, fieldBefore: beforeField });
      c.state.npcTalked = [...new Set([...(Array.isArray(c.state.npcTalked) ? c.state.npcTalked : []), ...talked])];
      for (const [item, n] of Object.entries(items)) giveItem(c, item, n);
      let bag = takeHold({ rings: snap.soulRings, hold: snap.soulRingHold, pity: snap.soulPity, grant: readBag(c.state).grant });
      for (const ring of rings) bag = receiveRing(bag, ring).bag;
      writeBag(c.state, bag);
      savedBag = { rings: bag.rings, hold: bag.hold };
      const [map, x, y] = position;
      await updateCharacter(client, characterId, {
        map, x, y, layer: p.layer, cultivation: c.cultivation + deltaCultivation,
        spirit_stones: c.spirit_stones + deltaStones, state: JSON.stringify(c.state),
      });
      // A newer hit may have landed while the character update was in flight.
      if (savedHit) await run(client, qb.deleteFrom('damage_checkpoints').where('character_id', '=', characterId).where('hit_id', '=', savedHit));
    });
    try { await write(); } catch (error) {
      if (!leaving) throw error;
      countSaveError();
      console.error('[room] save failed, will retry:', characterId, error);
      WorldRoom.unsaved.set(characterId, write);
      void this.retryUnsaved(characterId);
      // Keep the checkpoint and pill receipt on the player captured by the retry.
      this.sessions.savedBase.set(sessionId, { spiritStones: base.spiritStones + deltaStones, cultivation: base.cultivation + deltaCultivation });
      for (const [item, n] of Object.entries(items)) p.pendingItems[item] -= n;
      p.pendingRings.splice(0, rings.length);
      return;
    }
    p.pendingDaily.splice(0, events.length);
    p.pendingRings.splice(0, rings.length);
    if (savedBag) { p.soulRings = savedBag.rings; p.soulRingHold = savedBag.hold; }
    p.appliedPill = undefined;
    if (p.hitId === savedHit) p.hitId = undefined;
    // Session khác không thể tiếp quản giữa chừng vì tiếp quản cũng dùng withCharacterLock.
    p.pendingPill = undefined;
    for (const [item, n] of Object.entries(items)) p.pendingItems[item] -= n;
    this.sessions.savedBase.set(sessionId, { spiritStones: base.spiritStones + deltaStones, cultivation: base.cultivation + deltaCultivation });
  }
  async onJoin(client: Client, options: { token?: string; expectedSession?: number } = {}) {
    if (typeof options.token !== 'string' || !options.token) {
      throw new ServerError(401, 'Cần đăng nhập để vào thế giới');
    }
    const userId = await verifyToken(options.token);
    if (!userId) throw new ServerError(401, 'Phiên đăng nhập đã hết hạn, hãy đăng nhập lại');
    await assertNotBanned(userId);
    const characterId = await myCharacterId(userId);
    const p = new Player();
    let talked = new Set<string>();
    let registered = false;
    try {
      // Khóa theo nhân vật để tiếp quản không đua với save/reload đang chạy
      await withCharacterLock(characterId, async () => {
        // Again inside the lock: the password may have changed since the check above.
        if (!await verifyToken(options.token!)) throw new ServerError(401, 'Phiên đăng nhập đã hết hạn, hãy đăng nhập lại');
        if (onlineCharacters.has(characterId) && !this.sessionByCharacter.has(characterId)) {
          throw new Error('Nhân vật đang chơi ở phòng khác. Hãy thoát phiên cũ trước khi vào lại.');
        }
        // Check expectedSession before writeUnsaved so a stale tab racing in is refused without flushing or delaying.
        const expected = options.expectedSession;
        if (expected !== undefined) {
          if (!Number.isSafeInteger(expected) || expected < 0 || expected > 2_147_483_647) {
            throw new ServerError(STALE_SESSION_CODE, 'Nhân vật đã đăng nhập ở phiên khác');
          }
          const cur = await first(pool, qb.selectFrom('characters').select('session_seq').where('id', '=', characterId));
          if (!cur) throw new Error(ACCOUNT_DELETED);
          if (cur.session_seq !== expected) {
            throw new ServerError(STALE_SESSION_CODE, 'Nhân vật đã đăng nhập ở phiên khác');
          }
        }
        await this.writeUnsaved(characterId).catch((e) => {
          console.error('[room] join refused, earlier progress not saved yet:', characterId, e);
          throw new Error('Chưa lưu xong tiến độ của lần chơi trước. Hãy thử lại sau giây lát.');
        });
        const row = await first(pool, qb.selectFrom('characters').selectAll().where('id', '=', characterId));
        if (!row) throw new Error(ACCOUNT_DELETED);
        const c = withDefaults(row);
        if (c.state.vitals?.pillReserved) await recoverReservedPill(characterId);
        Object.assign(p, {
          guildId: c.state.guildId ?? null, guest: false,
          name: c.name, weapon: c.weapon, gender: c.gender, realm: c.realm,
        });
        loadPlayerFields(p, c, {});
        Object.assign(p, await this.loadSocial(characterId, c.state.guildId));
        this.applyStats(p, c.state);
        const hit = await first(pool, qb.selectFrom('damage_checkpoints').selectAll().where('character_id', '=', characterId));
        loadPlayerFields(p, c, { hit }, true);
        let dbBase = { spiritStones: p.spiritStones, cultivation: p.cultivation };
        talked = new Set(Array.isArray(c.state.npcTalked) ? c.state.npcTalked : []);
        const oldSession = this.sessionByCharacter.get(characterId);
        const stale = readAttempt(c.state.tribulationTrial);
        if (stale && !(oldSession && this.state.players.get(oldSession))) {
          abortPending(c);
          const { before } = stale;
          await run(pool, qb.updateTable('characters').set({ state: JSON.stringify(c.state), map: before.map, x: Math.round(before.x), y: Math.round(before.y) })
            .where('id', '=', characterId));
          p.map = stale.before.map; p.x = stale.before.x; p.y = stale.before.y;
          p.hp = stale.before.hp; p.mp = stale.before.mp;
          p.soulRings = readBag(c.state).rings;
          p.pendingTrial = undefined;
          this.applyStats(p, c.state);
        }
        const oldPlayer = oldSession && oldSession !== client.sessionId
          ? this.state.players.get(oldSession) : undefined;
        if (oldSession && oldPlayer) {
          // Join lại bằng token khi nhân vật còn trong room (đang grace period
          // chờ reconnect, hoặc session cũ còn treo): chuyển nguyên trạng thái
          // trong room sang session mới thay vì tạo nhân vật trùng từ DB.
          // Chỉ số suy ra (máu tối đa, bonus) giữ bản vừa tính từ DB; phần còn lại lấy từ room vì mới hơn.
          await this.waitForCombat(oldPlayer);
          this.endDialogue(oldPlayer);
          const isDown = this.isDown(oldPlayer);
          this.adoptRealm(oldPlayer, c);
          takeoverPlayerFields(p, oldPlayer, { isDown });
          this.applyStats(p, c.state);
          takeoverPlayerFields(p, oldPlayer, { isDown }, true);
          talked = new Set([...talked, ...(this.sessions.npcTalked.get(oldSession) || [])]);
          dbBase = this.sessions.savedBase.get(oldSession) ?? dbBase;
          this.sessions.transfer(oldSession, client.sessionId);
          this.tribulations.transfer(oldSession, client.sessionId);
          if (p.map === FIELD) p.banner = oldPlayer.banner;
          this.state.players.delete(oldSession);
          this.characterIds.delete(oldSession);
          // Nếu session cũ vẫn còn kết nối (đăng nhập trùng) thì đá ra;
          // onLeave của nó có guard nên không xóa nhầm session mới.
          try { this.kickClient(oldSession, 4000, 'Nhân vật đã đăng nhập ở phiên khác'); } catch { /* đã rớt mạng */ }
        }
        const fighter = this.fighters.get(characterId);
        if (fighter?.offline && this.fieldEnd > worldClock.now()) {
          const { map, x, y } = fighter.before;
          this.sessions.dungeonReturn.set(client.sessionId, { map, x, y });
          const { cooldowns, ...position } = fighter.offline;
          if (cooldowns) this.sessions.cooldowns.set(client.sessionId, cooldowns);
          Object.assign(p, arenaStats, position, { map: FIELD, speed: BASE_SPEED, banner: SIDES[fighter.side] });
          fighter.offline = undefined;
        }
        const duelCooldowns = this.duels.resume(characterId, p);
        if (duelCooldowns) this.sessions.cooldowns.set(client.sessionId, duelCooldowns);
        Object.assign(p, nearestGround(p.map, p)); // saved in a lake or a house, before those stopped anybody or before the house stood there
        this.characterIds.set(client.sessionId, characterId);
        this.sessionByCharacter.set(characterId!, client.sessionId);
        this.sessions.savedBase.set(client.sessionId, dbBase);
        this.sessions.npcTalked.set(client.sessionId, talked);
        // A takeover keeps the time not yet written; the new tab starts with the auto-farm off.
        const played = this.sessions.play.get(client.sessionId) ?? newPlayed();
        countPlayed(played);
        Object.assign(played, { since: Date.now(), auto: false });
        this.sessions.play.set(client.sessionId, played);
        this.settleChannel(client.sessionId, p, client);
        this.state.players.set(client.sessionId, p);
        if (!arenaName(p.map) && this.isDown(p)) this.defeat(client.sessionId, p); // hẹn giờ hồi sinh của phiên cũ không còn tác dụng
        const sessionId = client.sessionId;
        onlineCharacters.set(characterId!, {
          sessionId, contacts: p, chatClient: () => this.sessions.disconnectedAt.has(sessionId) ? undefined : this.clients.getById(sessionId),
          activityPosition: () => this.sessions.disconnectedAt.has(sessionId) || this.isDown(p) || this.state.players.get(sessionId) !== p ? undefined : p,
          flush: () => this.savePlayer(sessionId), reload: () => this.reloadPlayer(sessionId),
          waitForHits: () => this.waitForCombat(p),
          withLockAndSave: fn => withCharacterLock(characterId!, async () => {
            if (this.state.players.get(sessionId) !== p) throw new GameError('Phiên chơi đã thay đổi');
            const result = await fn();
            await this.saveLocked(sessionId, characterId!);
            return result;
          }),
          preparePill: id => {
            const defeats = p.defeats;
            p.pendingPill = { id, defeats };
            return () => {
              if (p.defeats !== defeats) return false;
              p.appliedPill = id;
              p.pendingPill = undefined;
              this.refill(p);
              return true;
            };
          },
          startTribulation: async () => {
            const live = this.clients.getById(sessionId);
            if (!live) throw new GameError('Cần vào game để độ kiếp');
            const lack = await this.tribulations.startRest(live);
            if (lack) throw new GameError(lack);
            return { started: true as const, durationMs: CHALLENGE_MS };
          },
          skillLocked: () => !!arenaName(p.map) || !!p.hits || !!p.retryingHit || Date.now() - p.lastCombatAt < SWITCH_CALM_MS,
          arena: () => arenaName(p.map),
          canHeal: () => !arenaName(p.map) && !!this.clients.getById(sessionId) && !this.sessions.disconnectedAt.has(sessionId) && !this.isDown(p),
          heal: () => this.refill(p), isFull: () => p.hp >= p.maxHp && p.mp >= p.maxMp,
          remove: () => this.removeCharacter(sessionId),
          kick: (reason) => this.expel(sessionId, reason),
        });
        registered = true;
        // A ban, mute or block committed while this join was loading found no session to reach: look again now
        // that there is one. Still under the character lock so a newer reload queues after this and session_seq
        // only increments once every failable step has succeeded.
        await assertNotBanned(userId!);
        const expelled = this.sessions.expelled.get(client.sessionId);
        if (expelled) throw new Error(expelled);
        Object.assign(p, await this.loadModeration(characterId!));
        const updated = await first(pool, qb.updateTable('characters').set(eb => ({ session_seq: eb('session_seq', '+', 1) })).where('id', '=', characterId!)
          .$if(expected !== undefined, q => q.where('session_seq', '=', expected!)).returning('session_seq'));
        if (!updated) {
          const exists = await first(pool, qb.selectFrom('characters').select('id').where('id', '=', characterId!));
          if (!exists) throw new Error(ACCOUNT_DELETED);
          throw new ServerError(STALE_SESSION_CODE, 'Nhân vật đã đăng nhập ở phiên khác');
        }
        p.sessionSeq = updated.session_seq;
      });
    } catch (error) {
      if (registered) await this.onLeave(client);
      throw error;
    }
    this.openView(client, p);
    this.sendContacts(client, p);
    openInbox(client, characterId);
    const news = this.worldBoss.news(); if (news) client.send('toast', news);
    if (this.state.events) client.send('toast', this.state.events);
  }
  /** Puts a session out for good. Reaches a connected client only; one that dropped is turned away in onReconnect. */
  private expel(sessionId: string, reason: string) {
    this.sessions.expelled.set(sessionId, reason);
    if (this.clients.getById(sessionId)) this.kickClient(sessionId, 4000, reason);
  }
  /** The character was deleted: drop it without saving. onLeave clears what is left of the session. */
  private removeCharacter(sessionId: string) {
    const characterId = this.characterIds.get(sessionId); if (!characterId) return;
    const p = this.state.players.get(sessionId);
    if (p?.map.startsWith('bicanh:')) this.leaveDungeon(sessionId, p.map);
    this.state.players.delete(sessionId);
    this.characterIds.delete(sessionId);
    this.sessionByCharacter.delete(characterId);
    onlineCharacters.delete(characterId);
    this.expel(sessionId, ACCOUNT_DELETED);
  }
  // Rớt mạng (không chủ động rời): lưu ngay nhưng giữ nguyên player trong
  // room suốt grace period để reconnect bằng reconnection token của Colyseus
  // hoặc join lại bằng token đăng nhập đều giữ được nhân vật.
  onDrop(client: Client) {
    const p = this.state.players.get(client.sessionId); if (!p) return;
    p.meditating = false;
    this.endDialogue(p);
    this.endEffect(client.sessionId, p);
    this.sessions.disconnectedAt.set(client.sessionId, Date.now());
    const played = this.sessions.play.get(client.sessionId);
    if (played) { countPlayed(played); played.since = 0; } // the grace period is not time played
    void (async () => {
      if (isTribulation(p.map) || this.tribulations.runOf(client.sessionId)) {
        await this.tribulations.abort(client.sessionId, p, 'Mất kết nối giữa thiên kiếp: hồn hoàn, đan và tu vi được giữ nguyên');
      }
      await this.savePlayer(client.sessionId);
    })();
    try {
      const reconnection = this.allowReconnection(client, RECONNECT_GRACE_SECONDS);
      void Promise.resolve(reconnection).catch(() => { /* hết grace: framework gọi onLeave để dọn */ });
    } catch { /* không cho reconnect được: framework gọi onLeave để dọn */ }
  }
  onReconnect(client: Client) {
    this.sessions.disconnectedAt.delete(client.sessionId);
    const p = this.state.players.get(client.sessionId);
    const id = this.characterIds.get(client.sessionId);
    // The reason travels with the close: a message sent now would not arrive before it.
    const expelled = this.sessions.expelled.get(client.sessionId);
    if (expelled) { client.leave(4000, expelled); return; }
    if (!p || (id && onlineCharacters.get(id)?.sessionId !== client.sessionId)) {
      // Trong lúc chờ, nhân vật đã được session mới join bằng token tiếp quản
      client.leave(4000, 'Nhân vật đã đăng nhập ở phiên khác');
      return;
    }
    if (id) openInbox(client, id);
    const played = this.sessions.play.get(client.sessionId);
    if (played) played.since = Date.now();
    this.openView(client, p);
    this.sendContacts(client, p);
    client.send('toast', 'Đã kết nối lại, nhân vật được giữ nguyên');
  }
  // Rời hẳn: chủ động leave, hoặc hết grace period mà không reconnect.
  async onLeave(client: Client) {
    client.view?.dispose(); client.view = undefined;
    const sessionId = client.sessionId;
    const characterId = this.characterIds.get(sessionId);
    // Drop this player's damage before the last save: a share paid after it would be lost,
    // and one kept for somebody who is gone would shrink what the others get.
    this.sessions.dropDamage(sessionId);
    this.sessions.disconnectedAt.set(sessionId, Date.now());
    const leaving = this.state.players.get(sessionId);
    if (leaving) {
      this.endEffect(sessionId, leaving);
      this.endDialogue(leaving);
      await leaving.hits;
    }
    const played = this.writePlayed([sessionId]); // takes the time now, before the saves below add to it
    if (leaving && (isTribulation(leaving.map) || this.tribulations.runOf(sessionId))
      && (!characterId || this.sessionByCharacter.get(characterId) === sessionId)) {
      await this.tribulations.onLeave(sessionId, leaving);
    }
    await this.savePlayer(sessionId, true);
    await played;
    const left = this.state.players.get(sessionId);
    if (left?.map === FIELD && characterId) {
      const fighter = this.fighters.get(characterId);
      const { x, y, hp, mp } = left;
      if (fighter) fighter.offline = { x, y, hp, mp, cooldowns: this.sessions.cooldowns.get(sessionId) };
    }
    if (characterId && this.sessionByCharacter.get(characterId) === sessionId) this.duels.leave(characterId, left, this.sessions.cooldowns.get(sessionId));
    if (left?.map.startsWith('bicanh:')) this.leaveDungeon(sessionId, left.map);
    this.state.players.delete(sessionId);
    this.characterIds.delete(sessionId);
    if (characterId && this.sessionByCharacter.get(characterId) === sessionId) {
      this.sessionByCharacter.delete(characterId);
      if (onlineCharacters.get(characterId)?.sessionId === sessionId) onlineCharacters.delete(characterId);
    }
    this.sessions.clear(sessionId);
    // Only final departure reaches here. A replacement session keeps its party.
    if (characterId && left?.partyId && !onlineCharacters.has(characterId)) {
      await leaveParty(characterId, left.partyId).catch(error => console.error('Party departure failed', error));
    }
  }
}
