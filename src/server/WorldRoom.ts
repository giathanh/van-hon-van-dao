import { advanceDaily } from './daily-quests.js';
import { leaveParty } from './party.js';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { containsBannedWord, maskBannedWords } from './text-filter.js';
import { VILLAGE_SPAWN } from './map-size.js';
import { Room, Client, ServerError } from '@colyseus/core';
import { Schema, MapSchema, ArraySchema, StateView, type, view } from '@colyseus/schema';
import { APPEARANCE, appearanceOf } from './appearance.js';
import { wornDaoAnh } from './dao-anh.js';
import { lookCode } from './fashion-rules.js';
import { BOSS_RESPAWN_MS, DUNGEON, MAPS, MOB_RESPAWN_MS, MONSTERS, NPCS, PORTALS } from './world.js';
import { worldClock } from './clock.js';
import { placeOf } from './village-life.js';
import { assertNotBanned, verifyToken } from './auth.js';
import { ACCOUNT_DELETED, periodStamps, lockCharacters, recoverReservedPill, myCharacterId, onlineCharacters, GameError, giveItem, tx, withCharacterLock, withCharacters, withDefaults } from './character.js';
import { ackEconomyNotices, openInbox } from './economy-notices.js';
import { countSaveError } from './metrics.js';
import { announcementState } from './announcement.js';
import { chatGuests, friendNames, readChat, routeChat } from './chat.js';
import { pool } from './db.js';
import { TOWER_REALM, TOWER_TIME_MS, floorFor, guardian, isTower } from './tower-rules.js';
import { recordFloor, towerBest } from './tower.js';
import { computeBonus, derivedStats, guildBonusPct, partyBonusPct, realmOfMap } from './stats.js';
import { pickByWeight, rollDrop } from './drops.js';
import { FARM_MAP, baseMap } from './farm-rules.js';
import { canTake } from './passages.js';
import { nearestGround, walk } from './terrain.js';
import { BOSS_SHOT, COOLDOWN_MS, HOMING, LAYER_CULTIVATION, MEDITATE_PAY_MS, MEDITATE_REGEN, MONSTER_SIGHT, MONSTER_STEP_MS, NPC_SAFE_COMBAT_MS, NPC_SAFE_RADIUS, NPC_TALK_RANGE, PORTAL_SAFE_MS, SKILLS, SKILL_STATS, TOP_LAYER, artifactHealPct, canShoot, chaseSpeed, healAmount, meditationDailyCap, meditationGain, meleeDamage, mpRegen, splitReward } from './rules.js';
import { BOSS_HOURS_TEXT, WORLD_BOSS, WORLD_BOSS_HP, WORLD_BOSS_HP_PER_EXTRA, WORLD_BOSS_ID, bossTurn, minutesUntil } from './world-boss.js';
import { NIGHT_HERB, STORM_BEAST, herbTurn, minutesTo, stormTurn } from './world-events.js';
import { ONBOARDING_DONE, normalizeOnboardingStep } from './onboarding-rules.js';
import type { VfxMessage } from './vfx.js';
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
const TICK_MS = 1100; // monsters act, players recover
const DOWN_MS = 1200; // ngã xuống (hp = 0) rồi mới hồi sinh, đủ cho client diễn khung chết
const BOSS_HONOR = 10;
const WORLD_BOSS_HONOR = 30;
type TowerRun = { map: string; floor: number; before: { hp: number; mp: number }; timer: { clear(): void } };
// Ghi điểm spawn (bãi) của quái phía server, không đồng bộ xuống client;
// AI dùng để leash quái về bãi khi bị kéo quá xa.
function markSpawn(m: Monster) {
  (m as any).spawnX = m.x; (m as any).spawnY = m.y; (m as any).returning = false;
}
const OWNER = 1; // view tag of the fields only the player themselves receives
export class Player extends Schema {
  visitedMaps = new Set(['village']);
  @type('string') name = 'Đạo hữu';
  @type('number') x = VILLAGE_SPAWN.x; @type('number') y = VILLAGE_SPAWN.y;
  @type('string') map = 'village';
  @type('string') realm = 'Ngưng Khí'; @type('number') layer = 1;
  @type('string') weapon = 'Kiếm';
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
  @view(OWNER) @type('number') kills = 0; // the quest tracker shows it
  @view(OWNER) @type('number') sessionSeq = 0; // monotonic join number so a reloading tab knows whether a newer session took over
  @view(OWNER) @type('number') onboardingStep: number = ONBOARDING_DONE; // private to the owner; 0..5 while active, 6 when done or skipped
  @type('string') partyId = ''; @type('string') guildId: string | null = null; // the client shows who shares a party or guild
  @type('boolean') meditating = false; // everybody sees who sits
  @type('boolean') guest = true; // plays without a character: nobody can befriend, invite or trade with them
  // Không có @type nên chỉ tồn tại phía server
  meditatedMs = 0; // towards the next payment
  meditation = { day: '', gained: 0 }; // cultivation from meditation today; replaced, never changed in place, so a running save keeps its copy
  lastCombatAt = 0;
  dialogue?: { npc: Npc; map: string; until: number };
  dialogueBlockedUntil = 0;
  npcSafeBlockedUntil = 0;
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
  crowd = 1; // server only: how many people it was made for, its health and reward are that many times one player's
  hit = 0; // server only: damage of its blows where the level does not give it, see guardian()
}
export class Portal extends Schema {
  @type('string') id = ''; @type('string') map = ''; @type('number') x = 0; @type('number') y = 0;
  @type('string') to = ''; @type('number') tx = 0; @type('number') ty = 0; @type('string') label = '';
  @type('string') realm = ''; // the one to have over there, see realmOfMap(): clients know the monsters of their own map only
}
export class WorldState extends Schema {
  // @view(): a client receives only the entries added to its StateView, see WorldRoom.showSameMap()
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
export class WorldRoom extends Room<{ state: WorldState }> {
  maxClients = 200;
  // Trạng thái phía server (không đồng bộ xuống client), khóa theo sessionId
  // trừ sessionByCharacter khóa theo characterId.
  private characterIds = new Map<string, string>(); // sessionId -> characterId
  private sessionByCharacter = new Map<string, string>(); // characterId -> sessionId đang giữ nhân vật
  private cooldowns = new Map<string, number>(); // sessionId+skill -> mốc dùng chiêu gần nhất
  private monsterDamage = new Map<string, Map<string, number>>(); // monsterId -> (sessionId -> damage since it last had full HP)
  private chatTimes = new Map<string, number[]>(); // sessionId -> các mốc gửi chat trong cửa sổ rate-limit
  private syncTimes = new Map<string, number>(); // sessionId -> mốc syncState gần nhất (chống spam DB)
  private disconnectedAt = new Map<string, number>(); // sessionId đang trong grace period reconnect
  private expelled = new Map<string, string>(); // sessionId -> why it may not reconnect (banned, password changed, deleted)
  private dungeonReturn = new Map<string, { map: string; x: number; y: number }>(); // sessionId -> chỗ đứng trước khi vào bí cảnh
  private dungeonClaimed = new Set<string>(); // sessionId đã mở rương bí cảnh lượt này
  private towerRuns = new Map<string, TowerRun>(); // sessionId -> the floor it is on; dungeonReturn holds the way out
  private bossAt = 0; // the appearance (BossTurn.at) the world boss in the state belongs to
  private bossFighters = new Set<string>(); // who has hit it during that appearance; each made it stronger once
  private bossAnnounced = 0; // the appearance already announced
  private bossLoading = false;
  private static bossSlainAt = 0; // latest appearance that ended in a kill, for all rooms of this process
  private stormAt = 0; // the thunderstorm (EventTurn.at) the rare beast in the state belongs to
  private stormLoading = false;
  private static stormSlainAt = 0; // latest thunderstorm whose beast was killed
  private eventsAnnounced = new Set<string>(); // notices already sent to the room
  private bossUltReadyAt = new Map<string, number>(); // bossId -> mốc được tung tuyệt kỹ tiếp theo
  private bossShotReadyAt = new Map<string, number>(); // bossId -> when it may throw again
  private mapUltReadyAt = new Map<string, number>(); // map -> mốc boss cùng map được báo vùng đỏ tiếp theo
  private dungeonReadyAt = new Map<string, number>(); // characterId (hoặc sessionId của khách) -> mốc được vào lại
  /** Open calls into the secret realm by party id. Holds character ids, so a new login keeps its answer. */
  private dungeonCalls = new Map<string, { from: string; accepted: Set<string>; waiting: Set<string>; timer: { clear(): void } }>();
  private shownOn = new WeakMap<Player | Monster, string>(); // the map each one was on at the last patch
  private npcTalked = new Map<string, Set<string>>(); // sessionId -> npcId đã nhận thưởng lần đầu
  // Mốc spiritStones/cultivation phía DB tại lần join/save/sync gần nhất.
  // savePlayer chỉ cộng phần chênh (delta) phía room vào DB nên API tiêu/nhận
  // Linh Thạch ngoài room không bị room ghi đè, và ngược lại.
  private savedBase = new Map<string, { spiritStones: number; cultivation: number }>();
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
    // Colyseus wraps join failures with the client's token and connection details.
    console.error('[room]', method, method === 'onJoin' ? err.message : err);
  }
  /** Every change of map, whoever makes it, reaches the views here, before anything of the new place is sent. */
  onBeforePatch() {
    this.state.bossHere = !!this.worldBoss()?.alive;
    this.state.announcement = announcementState();
    let moved = false;
    const look = (e: Player | Monster) => { if (this.shownOn.get(e) !== e.map) { this.shownOn.set(e, e.map); moved = true; } };
    this.state.players.forEach(look); this.state.monsters.forEach(look);
    if (moved) for (const client of this.clients) this.showSameMap(client);
  }
  private showSameMap({ sessionId, view }: Client) {
    const me = this.state.players.get(sessionId); if (!me || !view) return;
    const show = (e: Player | Monster) => {
      const here = e.map === me.map;
      if (here !== view.has(e)) { if (here) view.add(e); else view.remove(e); }
    };
    this.state.players.forEach(show); this.state.monsters.forEach(show);
  }
  /** Starts from an empty view, also after a reconnection: the client then gets the full state again. */
  private openView(client: Client, p: Player) {
    client.view?.dispose();
    client.view = new StateView();
    client.view.add(p, OWNER);
    this.showSameMap(client);
  }
  private addMonster(m: Monster) { markSpawn(m); this.state.monsters.set(m.id, m); }
  private vfx(map: string, payload: Omit<VfxMessage, 'map'>) {
    const msg: VfxMessage = { ...payload, map };
    for (const c of this.clients) if (this.state.players.get(c.sessionId)?.map === map) c.send('vfx', msg);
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
  private isProtected(p: Player, now = Date.now()): boolean {
    return this.dialogueUntil(p, now) > 0 || this.inNpcSafeZone(p, now) || this.inPortalGrace(p, now);
  }
  private arrive(client: Client, p: Player, portal: typeof PORTALS[number], action: string) {
    this.endDialogue(p);
    p.meditating = false;
    p.map = portal.to === FARM_MAP ? `${FARM_MAP}:${this.characterIds.get(client.sessionId) ?? client.sessionId}` : portal.to;
    p.x = portal.tx; p.y = portal.ty;
    p.portalSafeMap = p.map;
    p.portalSafeUntil = Date.now() + PORTAL_SAFE_MS;
    p.visitedMaps.add(portal.to);
    this.reply(client, action, true, 'Đã tới ' + MAPS[portal.to as keyof typeof MAPS].name);
  }
  private sendContacts(client: Client, p: Player) {
    client.send('chatContacts', { name: p.name, friends: p.friends, guildId: p.guildId, blocked: p.blockedNames });
  }
  private applyStats(p: Player, state: any) { Object.assign(p, derivedStats(p.realm, p.layer, state)); p.hp = Math.min(p.hp, p.maxHp); p.mp = Math.min(p.mp, p.maxMp); p.mount = String(state?.activeMount || ''); p.wing = String(state?.activeWing || ''); p.look = lookCode(state?.fashion?.worn); p.daoAnh = wornDaoAnh(state); Object.assign(p, appearanceOf(state?.appearance)); }
  /** Pays for a fight and tells the player the exact amounts, so the auto-farm totals never have to guess. */
  private earn(sessionId: string, p: Player, stones: number, cultivation: number, kill: boolean) {
    p.spiritStones += stones; p.cultivation += cultivation;
    this.clients.getById(sessionId)?.send('gain', { stones, cultivation, kill });
  }
  /** Shares the reward of a dead monster by damage. Every contributor gets the kill for their quests, in a party or not. */
  private payKill(target: Monster, finisherId: string) {
    const dealt = this.monsterDamage.get(target.id);
    this.monsterDamage.delete(target.id);
    const team = [...(dealt ?? [])].flatMap(([sid, damage]) => {
      const p = this.state.players.get(sid);
      return p ? [{ sid, p, damage }] : [];
    });
    const damages = team.map(t => t.damage);
    const total = damages.reduce((a, b) => a + b, 0);
    // Split before the guild and party bonus, so the shares add up to exactly what one player alone would get
    // (times the people a secret realm was opened for, whose monsters have that many times the health).
    const stones = splitReward(target.level * 8 * target.crowd, damages), cultivation = splitReward((25 + target.level * 10) * target.crowd, damages);
    const worldBoss = target.id === WORLD_BOSS_ID;
    const drop = rollDrop(target.name, target.crowd), finder = drop ? pickByWeight(damages) : -1; // one piece for one player
    team.forEach(({ sid, p, damage }, i) => {
      const share = damage / total;
      p.kills += 1;
      if (this.characterIds.has(sid)) p.pendingDaily.push({ stamp: periodStamps().daily, id: 'hunt', map: target.map });
      let partySameMap = 0;
      if (p.partyId) {
        this.state.players.forEach((pl, id) => {
          if (pl.partyId === p.partyId && pl.map === p.map && !this.disconnectedAt.has(id)) partySameMap++;
        });
      }
      const extraPct = guildBonusPct(p.guildLevel) + partyBonusPct(partySameMap);
      const mult = 1 + extraPct / 100;
      const stoneReward = Math.round(stones[i] * mult);
      this.earn(sid, p, stoneReward, Math.round(cultivation[i] * mult), true);
      // The only source of Thú Cốt: one per 3 monsters, a shared monster counts as the fraction of damage dealt.
      p.boneShare += share;
      const bone = p.boneShare >= 3 - 1e-9; // thirds do not add up exactly
      if (bone) {
        p.boneShare = Math.max(0, p.boneShare - 3);
        p.pendingItems['Thú Cốt'] = (p.pendingItems['Thú Cốt'] || 0) + 1;
      }
      if (drop && i === finder) p.pendingItems[drop] = (p.pendingItems[drop] || 0) + 1;
      const bossHonor = target.boss && !worldBoss && sid === finisherId ? BOSS_HONOR : 0;
      p.honor += bossHonor;
      this.toast(sid, 'Hạ ' + target.name + ': +' + stoneReward + ' Linh Thạch'
        + (extraPct ? ` (+${extraPct}% bang/đội)` : '')
        + (bossHonor ? `, +${bossHonor} chiến công` : '') + (bone ? ', +1 Thú Cốt' : '') + (drop && i === finder ? `, nhặt được ${drop}!` : ''));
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
    p.cultivation += gain;
    this.levelUp(sessionId, p);
    if (used + gain >= cap) this.toast(sessionId, `Hôm nay đã nhận đủ ${cap} tu vi từ thiền định. Thiền tiếp vẫn hồi khí huyết và linh lực`);
  }
  private levelUp(sessionId: string, p: Player) {
    while (p.realm === 'Ngưng Khí' && p.layer < TOP_LAYER && p.cultivation >= p.layer * LAYER_CULTIVATION) {
      p.layer += 1; p.maxHp += 12; p.power += 2; this.refill(p);
      this.toast(sessionId, '🎉 Đột phá Ngưng Khí tầng ' + p.layer + '!');
    }
  }
  /** Người chơi đang ngã: không đi, không ra chiêu, không ai đánh được, cho tới khi hồi sinh. */
  private isDown(p: Player) { return p.hp <= 0; }
  /** Lên tầng, dùng đan: hồi đầy, trừ khi đang ngã (chỉ revive mới dựng dậy). */
  private refill(p: Player) { if (!this.isDown(p)) { p.hp = p.maxHp; p.mp = p.maxMp; } }
  /** Heals a share of max health and returns what was really gained, for the answer and the number on the map. */
  private heal(p: Player, pct: number): number {
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + healAmount(p.maxHp, pct));
    return p.hp - before;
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
  private damage(sessionId: string, p: Player, amount: number, onHit?: () => void, onlyOn?: string) {
    if (this.isProtected(p)) return;
    const characterId = this.characterIds.get(sessionId);
    // A blow struck in a tower floor must not land on somebody who has left it meanwhile.
    const gone = () => this.state.players.get(sessionId) !== p || (!!onlyOn && p.map !== onlyOn);
    const apply = async () => {
      if (this.isDown(p) || gone() || this.isProtected(p)) return;
      const now = Date.now();
      p.lastCombatAt = now; p.meditating = false;
      if (characterId) {
        const id = randomUUID();
        let before: number;
        let delay = 100;
        do {
          if (gone()) return;
          before = p.hp;
          try {
            await pool.query(
              `insert into damage_checkpoints(character_id,hit_id,hp,mp,last_combat_at,applied_pill) values ($1,$2,$3,$4,$5,$6)
             on conflict (character_id) do update set hit_id=excluded.hit_id,hp=excluded.hp,
               mp=excluded.mp,last_combat_at=excluded.last_combat_at,applied_pill=excluded.applied_pill`,
              [characterId, id, Math.max(0, before - amount), p.mp, now, p.appliedPill]);
            if (gone()) {
              await pool.query('delete from damage_checkpoints where character_id=$1 and hit_id=$2', [characterId, id]);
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
      if (this.isDown(p)) this.defeat(sessionId, p);
      onHit?.();
    };
    const pending = (p.hits ?? Promise.resolve()).then(apply).catch(error => {
      console.error('[room] damage checkpoint failed', characterId, error);
    });
    p.hits = pending;
    void pending.then(() => { if (p.hits === pending) p.hits = undefined; });
    return pending;
  }
  private defeat(sessionId: string, p: Player) {
    p.defeats++;
    p.hp = 0;
    this.clock.setTimeout(() => { if (this.state.players.get(sessionId) === p) this.revive(sessionId, p); }, DOWN_MS);
  }
  private revive(sessionId: string, p: Player) {
    // Falling in the tower costs nothing: the player stands where they entered and may try again at once.
    if (isTower(p.map)) return this.exitTower(sessionId, p, 'Bại trận ở Tháp Thử Thách, hãy thử lại');
    if (p.map.startsWith('bicanh:')) this.leaveDungeon(sessionId, p.map);
    p.hp = 1; p.lastCombatAt = Date.now(); p.map = 'village'; Object.assign(p, VILLAGE_SPAWN);
  }
  /** Forgets this player's visit. The realm itself goes with the last one inside; people who are down or reconnecting still count. */
  private leaveDungeon(sessionId: string, map: string) {
    this.dungeonReturn.delete(sessionId); this.dungeonClaimed.delete(sessionId);
    this.towerRuns.get(sessionId)?.timer.clear(); this.towerRuns.delete(sessionId);
    for (const [id, p] of this.state.players) if (id !== sessionId && p.map === map) return;
    this.removeRealm(map);
  }
  private removeRealm(map: string) {
    for (const m of [...this.state.monsters.values()]) {
      if (m.map === map) { this.monsterDamage.delete(m.id); this.bossUltReadyAt.delete(m.id); this.bossShotReadyAt.delete(m.id); this.state.monsters.delete(m.id); }
    }
    this.mapUltReadyAt.delete(map);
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
    DUNGEON.monsters.forEach((d, i) => {
      const mob = new Monster(), hp = d.hp * crowd;
      Object.assign(mob, { ...d, id: `dungeon-${id}-${i}`, map, hp, maxHp: hp, crowd, alive: true, boss: d.level >= 15 });
      this.addMonster(mob);
    });
    for (const sessionId of sessionIds) {
      const p = this.state.players.get(sessionId)!;
      this.dungeonReadyAt.set(this.dungeonKey(sessionId), Date.now() + DUNGEON_COOLDOWN_MS);
      this.dungeonReturn.set(sessionId, { map: p.map, x: p.x, y: p.y });
      if (this.characterIds.has(sessionId)) p.pendingDaily.push({ stamp: periodStamps().daily, id: 'dungeon' });
      p.meditating = false;
      this.endDialogue(p);
      p.map = map; Object.assign(p, DUNGEON.arrival);
      const client = this.clients.getById(sessionId);
      if (client) this.reply(client, 'dungeon', true, crowd > 1 ? `Đã vào Bí Cảnh cùng đội, ${crowd} người` : 'Đã vào Bí Cảnh');
    }
  }
  /** Asks the party members in this room to come along. Nobody is moved before they agree. */
  private callParty(client: Client, p: Player) {
    const refuse = (text: string) => this.reply(client, 'dungeon', false, text);
    const me = this.characterIds.get(client.sessionId), { partyId } = p;
    if (!me || !partyId) return refuse('Bạn chưa có tổ đội, lập đội ở mục Tông & bang');
    const no = this.dungeonRefusal(client.sessionId, p);
    if (no) return refuse(no);
    if (this.dungeonCalls.has(partyId)) return refuse('Đội đang có lời rủ vào bí cảnh');
    const key = client.sessionId + 'dungeonCall', now = Date.now();
    if (now - (this.cooldowns.get(key) || 0) < DUNGEON_CALL_MS) return refuse('Vừa rủ đội xong, chờ một lát rồi rủ lại');
    const asked = new Map<string, Client>(), names: string[] = [], absent: string[] = [];
    this.state.players.forEach((other, id) => {
      if (id === client.sessionId || other.partyId !== partyId) return;
      const characterId = this.characterIds.get(id), to = this.clients.getById(id);
      const blocked = !characterId || p.blocked.has(characterId) || other.blocked.has(me);
      if (blocked || !to || this.disconnectedAt.has(id) || this.dungeonRefusal(id, other)) { absent.push(other.name); return; }
      asked.set(characterId, to); names.push(other.name);
    });
    const missing = absent.length ? ` Chưa vào được lúc này: ${absent.join(', ')}.` : '';
    if (!asked.size) return refuse('Không có đồng đội nào vào được bí cảnh lúc này.' + missing);
    this.cooldowns.set(key, now);
    this.dungeonCalls.set(partyId, {
      from: me, accepted: new Set([me]), waiting: new Set(asked.keys()),
      timer: this.clock.setTimeout(() => this.closeCall(partyId), DUNGEON_CALL_MS),
    });
    for (const to of asked.values()) to.send('dungeonCall', { from: p.name, ms: DUNGEON_CALL_MS });
    this.reply(client, 'dungeon', true, `Đã rủ ${names.join(', ')}, chờ trả lời trong ${DUNGEON_CALL_MS / 1000} giây.` + missing);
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
      return !!p && p.partyId === partyId && !this.disconnectedAt.has(id) && !this.dungeonRefusal(id, p);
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
      if (p.realm !== TOWER_REALM) return `Tháp Thử Thách mở khi đạt ${TOWER_REALM}`;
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
    const last = this.towerRuns.get(sessionId), map = 'bicanh:thap-' + randomUUID();
    const before = last?.before ?? { hp: p.hp, mp: p.mp };
    if (last) { last.timer.clear(); this.removeRealm(last.map); }
    else this.dungeonReturn.set(sessionId, { map: p.map, x: p.x, y: p.y });
    const mob = new Monster(), { hp, hit } = guardian(floor);
    Object.assign(mob, { id: `tower-${map.slice(-36)}`, name: `Tháp Linh tầng ${floor}`, map, level: floor, hp, maxHp: hp, hit, x: 800, y: 350, boss: true, alive: true });
    this.addMonster(mob);
    const timer = this.clock.setTimeout(() => {
      // By map and not by session id: the player may have joined again meanwhile.
      for (const [id, run] of this.towerRuns) {
        const player = this.state.players.get(id);
        if (run.map === map && player && !this.isDown(player) && this.state.monsters.get(mob.id)?.alive) this.exitTower(id, player, `Hết giờ ở tầng ${floor}, hãy thử lại`);
      }
    }, TOWER_TIME_MS);
    this.towerRuns.set(sessionId, { map, floor, before, timer });
    p.meditating = false;
    this.endDialogue(p);
    p.map = map; Object.assign(p, DUNGEON.arrival);
    p.hp = p.maxHp; p.mp = p.maxMp; // every attempt starts the same
  }
  /** Back to where the climb began, with the health and spirit power of then: the tower is no free healing. */
  private exitTower(sessionId: string, p: Player, text: string) {
    const run = this.towerRuns.get(sessionId), back = this.dungeonReturn.get(sessionId) ?? { map: 'village', ...VILLAGE_SPAWN };
    const mob = this.state.monsters.get(`tower-${p.map.slice(-36)}`); if (mob) mob.alive = false; // its red zone may still be counting down
    this.leaveDungeon(sessionId, p.map);
    p.meditating = false;
    Object.assign(p, back);
    if (run) { p.hp = Math.min(run.before.hp, p.maxHp); p.mp = Math.min(run.before.mp, p.maxMp); }
    this.toast(sessionId, text);
  }
  private async clearFloor(sessionId: string, map: string) {
    const run = this.towerRuns.get(sessionId), characterId = this.characterIds.get(sessionId);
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
  private worldBoss() { return this.state.monsters.get(WORLD_BOSS_ID); }
  /** Brings the world boss, sends it away and announces it, by the world clock. */
  private async tickWorldBoss() {
    const now = worldClock.now(), turn = bossTurn(now), boss = this.worldBoss();
    if (boss && (!turn?.here || turn.at !== this.bossAt || (boss.alive && WorldRoom.bossSlainAt === turn.at))) {
      if (boss.alive) this.broadcast('toast', `🐉 Boss thế giới ${boss.name} đã rời đi`);
      boss.alive = false; // its red zone may still be counting down
      this.state.monsters.delete(boss.id);
      this.monsterDamage.delete(WORLD_BOSS_ID);
      return;
    }
    if (!turn) return;
    if (!turn.here) {
      if (this.bossAnnounced !== turn.at) { this.bossAnnounced = turn.at; this.broadcast('toast', this.bossNews()); }
      return;
    }
    if (boss || this.bossLoading || WorldRoom.bossSlainAt === turn.at) return;
    this.bossLoading = true;
    try {
      const slain = (await pool.query('select 1 from world_boss_kills where turn=$1', [turn.at])).rowCount;
      if (slain) { WorldRoom.bossSlainAt = turn.at; return; }
      if (bossTurn(worldClock.now())?.at === turn.at && WorldRoom.bossSlainAt !== turn.at) this.spawnWorldBoss(turn.at);
    } catch (e) {
      console.error('[room] world boss not loaded, will retry:', e);
    } finally { this.bossLoading = false; }
  }
  private spawnWorldBoss(at: number) {
    this.bossAt = at; this.bossFighters.clear(); this.monsterDamage.delete(WORLD_BOSS_ID);
    const boss = new Monster();
    Object.assign(boss, WORLD_BOSS, { hp: WORLD_BOSS_HP, maxHp: WORLD_BOSS_HP, alive: true });
    this.addMonster(boss);
    this.broadcast('toast', this.bossNews());
  }
  /** What there is to know about the world boss right now, '' if nothing. */
  private bossNews() {
    const now = worldClock.now(), turn = bossTurn(now), where = MAPS[WORLD_BOSS.map as keyof typeof MAPS].name;
    if (turn && !turn.here) return `🐉 Boss thế giới ${WORLD_BOSS.name} sẽ xuất hiện ở ${where} sau ${minutesUntil(turn, now)} phút`;
    return this.worldBoss()?.alive ? `🐉 Boss thế giới ${WORLD_BOSS.name} đang ở ${where}!` : '';
  }
  /** The boss grows with every fighter after the first. Rejoining does not count again. */
  private joinBossFight(boss: Monster, sessionId: string) {
    const fighter = this.characterIds.get(sessionId) ?? 'guest'; // guests have no identity to tell them apart, so all of them count as one
    if (this.bossFighters.has(fighter)) return;
    this.bossFighters.add(fighter);
    if (this.bossFighters.size > 1) { boss.maxHp += WORLD_BOSS_HP_PER_EXTRA; boss.hp += WORLD_BOSS_HP_PER_EXTRA; }
  }
  private slayWorldBoss(boss: Monster, finisherId: string) {
    WorldRoom.bossSlainAt = this.bossAt;
    return this.payOnce('world_boss_kills', this.bossAt, boss, finisherId);
  }
  private slayStormBeast(beast: Monster, finisherId: string) {
    WorldRoom.stormSlainAt = this.stormAt;
    return this.payOnce('storm_beast_kills', this.stormAt, beast, finisherId);
  }
  /** Pays for a monster that comes once per `turn` after its death is on record, so that no restart and no other room can pay for it again. */
  private async payOnce(table: 'world_boss_kills' | 'storm_beast_kills', turn: number, mob: Monster, finisherId: string) {
    const killId = randomUUID();
    for (let wait = 250; ; wait = Math.min(wait * 2, 30_000)) {
      try {
        // Returns the id on record: ours also when an earlier try was written and only its answer got lost.
        const { rows } = await pool.query(`insert into ${table}(turn,kill_id) values ($1,$2) on conflict (turn) do update set turn=excluded.turn returning kill_id`, [turn, killId]);
        if (rows[0].kill_id !== killId) return;
        break;
      } catch (e) {
        console.error(`[room] kill not recorded in ${table}, will retry:`, e);
        await sleep(wait);
      }
    }
    const fighters = [...(this.monsterDamage.get(mob.id)?.keys() ?? [])];
    this.payKill(mob, finisherId);
    for (const id of fighters) void this.savePlayer(id); // the kill is on record: do not leave the reward to the next autosave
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
    if (storm && !storm.here) {
      line.push(`⚡ ${STORM_BEAST.name} sau ${minutesTo(storm, now)} phút`);
      this.announce(`storm-soon-${storm.at}`, `⚡ Sắp có giông ở ${beastAt}, ${STORM_BEAST.name} sẽ xuất hiện sau ${minutesTo(storm, now)} phút`);
    }
    const beast = this.state.monsters.get(STORM_BEAST.id);
    // One still standing when the next spell is a storm too stays, wounds and all.
    if (beast?.alive && storm?.here && WorldRoom.stormSlainAt !== storm.at) this.stormAt = storm.at;
    if (beast && (!storm?.here || storm.at !== this.stormAt || (beast.alive && WorldRoom.stormSlainAt === storm.at))) {
      if (beast.alive) {
        this.broadcast('toast', `⚡ ${STORM_BEAST.name} đã lẩn mất`);
        this.monsterDamage.delete(STORM_BEAST.id); // a dead one keeps it: its pay may still be on the way
      }
      beast.alive = false;
      this.state.monsters.delete(STORM_BEAST.id); // the next one comes a tick later: never the same id twice in one patch
    } else if (!beast && storm?.here && !this.stormLoading && WorldRoom.stormSlainAt !== storm.at) {
      this.stormLoading = true;
      try {
        const slain = (await pool.query('select 1 from storm_beast_kills where turn=$1', [storm.at])).rowCount;
        if (slain) WorldRoom.stormSlainAt = storm.at;
        else if (stormTurn(worldClock.now())?.at === storm.at) this.spawnStormBeast(storm.at);
      } catch (e) {
        console.error('[room] storm beast not loaded, will retry:', e);
      } finally { this.stormLoading = false; }
    }
    if (this.state.monsters.get(STORM_BEAST.id)?.alive) line.push(`⚡ ${STORM_BEAST.name} ở ${beastAt}`);
    this.state.events = line.join(' · ');
  }
  private spawnStormBeast(at: number) {
    this.stormAt = at; this.monsterDamage.delete(STORM_BEAST.id);
    const beast = new Monster();
    Object.assign(beast, STORM_BEAST, { maxHp: STORM_BEAST.hp, alive: true, boss: false });
    this.addMonster(beast);
    this.announce(`storm-${at}`, `⚡ Giông nổi lên, ${STORM_BEAST.name} xuất hiện ở ${MAPS[STORM_BEAST.map as keyof typeof MAPS].name}!`);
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
        const first = (await db.query('insert into night_herb_picks(turn,character_id) values ($1,$2) on conflict do nothing', [turn.at, characterId])).rowCount;
        if (!first) return false;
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
      if (player.map !== m.map || this.isDown(player) || player.retryingHit || this.disconnectedAt.has(id)) return;
      if (this.isProtected(player)) return;
      const dist = Math.hypot(player.x - m.x, player.y - m.y);
      if (dist < (prey?.dist ?? MONSTER_SIGHT)) prey = { player, id, dist };
    });
    return prey;
  }
  private monsterHit(m: Monster, id: string, victim: Player, onHit?: () => void) {
    void this.damage(id, victim, m.hit || meleeDamage(m.level), () => {
      onHit?.();
      if (this.isDown(victim) && !m.hit) this.broadcast('toast', victim.name + ' trọng thương, hồi sinh ở Sương Khẩu');
    }, m.hit ? m.map : undefined);
  }
  /** A boss that cannot reach its prey throws at it. The shot is announced as it leaves and always lands, unless the target is gone by then. */
  private shoot(m: Monster, id: string, victim: Player) {
    const now = Date.now(), { map } = m;
    if ((this.bossShotReadyAt.get(m.id) || 0) > now) return;
    this.bossShotReadyAt.set(m.id, now + BOSS_SHOT.everyMs);
    this.vfx(map, { skillName: m.name + ' phóng linh đạn', skill: 'shot', weapon: 'Đao', from: m.name, fromId: m.id, fromKind: 'monster', target: victim.name, targetId: id, targetKind: 'player', dmg: m.hit || meleeDamage(m.level), x: m.x, y: m.y, tx: victim.x, ty: victim.y, flightMs: BOSS_SHOT.flightMs });
    this.clock.setTimeout(() => {
      if (victim.map === map && !victim.retryingHit && !this.disconnectedAt.has(id)) this.monsterHit(m, id, victim);
    }, BOSS_SHOT.flightMs);
  }
  /** One short step of every monster: after its prey, or home once it was drawn too far from its ground. */
  private moveMonsters() {
    this.state.monsters.forEach(m => {
      if (!m.alive) return;
      const mob = m as any;
      if (typeof mob.spawnX !== 'number') markSpawn(m); // created outside the paths that mark it
      const home = Math.hypot(mob.spawnX - m.x, mob.spawnY - m.y), step = chaseSpeed(m.map, m.boss) * MONSTER_STEP_MS / 1000;
      const go = (x: number, y: number, dist: number, by: number) => { m.x += (x - m.x) / dist * by; m.y += (y - m.y) / dist * by; };
      if (home > MONSTER_LEASH_RANGE) mob.returning = true;
      if (mob.returning) {
        if (home > 30) { go(mob.spawnX, mob.spawnY, home, Math.min(step * HOMING, home)); return; }
        mob.returning = false; m.hp = m.maxHp; this.monsterDamage.delete(m.id);
      }
      const prey = this.preyOf(m);
      if (!prey) {
        if (home > 30) go(mob.spawnX, mob.spawnY, home, Math.min(step, home));
        return;
      }
      if (prey.dist <= MELEE_RANGE) return;
      go(prey.player.x, prey.player.y, prey.dist, Math.min(step, prey.dist - MELEE_RANGE + 8)); // a little inside, so the blow lands
      if (canShoot(m)) this.shoot(m, prey.id, prey.player);
    });
  }
  onCreate() {
    const state = new WorldState();
    for (const n of NPCS) { const npc = new Npc(); Object.assign(npc, n); state.npcs.push(npc); }
    for (const m of MONSTERS) { const mob = new Monster(); Object.assign(mob, m); markSpawn(mob); state.monsters.set(mob.id, mob); }
    for (const p of PORTALS) { const portal = new Portal(); Object.assign(portal, p, { realm: realmOfMap(p.to, MONSTERS) }); state.portals.push(portal); }
    state.announcement = announcementState();
    this.setState(state);
    this.walkNpcs();
    this.clock.setInterval(() => this.walkNpcs(), 1000);
    void this.tickWorldBoss();
    this.clock.setInterval(() => void this.tickWorldBoss(), 1000);
    void this.tickEvents();
    this.clock.setInterval(() => void this.tickEvents(), 1000);
    this.onMessage('pickHerb', client => void this.pickNightHerb(client));
    this.clock.setInterval(() => { this.state.time = worldClock.now(); }, 10_000);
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
        this.endDialogue(p, nowMs);
        p.meditating = false;
      }
      p.x = at.x; p.y = at.y;
    });
    this.onMessage('meditate', (client, on: unknown) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      p.meditating = on === true && !p.retryingHit && !this.isDown(p) && !this.dialogueUntil(p);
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
    this.onMessage('skill', (client, skill: string) => {
      const p = this.state.players.get(client.sessionId); if (!p || p.retryingHit || this.isDown(p)) return;
      if (skill !== 'normal' && skill !== 'q' && skill !== 'w' && skill !== 'e' && skill !== 'r') return;
      this.endDialogue(p);
      const now = Date.now(); const key = client.sessionId + skill;
      const cdMs = COOLDOWN_MS[skill];
      if (now - (this.cooldowns.get(key) || 0) < cdMs) return;
      const mpCost = SKILL_STATS[skill].mp;
      const skillName = SKILLS[p.weapon]?.[skill] || skill;
      // Chỉ trừ MP + vào cooldown khi chiêu thật sự có mục tiêu (chiêu 'e'
      // tự hồi máu nên mục tiêu là chính mình). Đánh hụt không mất gì.
      const payCost = (): boolean => {
        if (p.mp < mpCost) { this.reply(client, skill, false, 'Không đủ linh lực (MP)'); return false; }
        p.mp -= mpCost; this.cooldowns.set(key, now); p.meditating = false; return true;
      };
      if (skill === 'e') {
        if (!payCost()) return;
        const healed = this.heal(p, SKILL_STATS.e.healPct!);
        this.reply(client, skill, true, `${skillName}: hồi ${healed} HP`);
        this.vfx(p.map, { skillName, skill, weapon: p.weapon, realm: p.realm, from: p.name, fromId: client.sessionId, fromKind: 'player', dmg: -healed, x: p.x, y: p.y, tx: p.x, ty: p.y });
        return;
      }
      const range = SKILL_STATS[skill].range;
      const dmgBase = SKILL_STATS[skill].damage + p.power;
      // Only monsters: no strike ever lands on another player.
      let target: Monster | undefined; let best = 1e9;
      this.state.monsters.forEach(m => { if (m.alive && m.map === p.map) { const d = Math.hypot(m.x-p.x,m.y-p.y); if (d < best) { best = d; target = m; } } });
      if (!target || best > range) { this.reply(client, skill, false, skillName + ': không có quái trong tầm'); return; }
      if (!payCost()) return;
      p.lastCombatAt = now;
      p.portalSafeUntil = 0;
      p.npcSafeBlockedUntil = Math.max(p.npcSafeBlockedUntil, now + NPC_SAFE_COMBAT_MS);
      if (target.boss) p.dialogueBlockedUntil = Math.max(p.dialogueBlockedUntil, now + TALK_REENTRY_MS);
      const dmg = dmgBase + p.bonus; // bonus server tự tính từ state DB, xem computeBonus
      if (target.id === WORLD_BOSS_ID) this.joinBossFight(target, client.sessionId);
      let dealt = this.monsterDamage.get(target.id);
      if (!dealt) { dealt = new Map(); this.monsterDamage.set(target.id, dealt); }
      dealt.set(client.sessionId, (dealt.get(client.sessionId) || 0) + Math.min(dmg, target.hp));
      target.hp -= dmg;
      this.vfx(p.map, { skillName, skill, weapon: p.weapon, realm: p.realm, from: p.name, fromId: client.sessionId, fromKind: 'player', target: target.name, targetId: target.id, targetKind: 'monster', dmg, x: p.x, y: p.y, tx: target.x, ty: target.y });
      if (target.hp <= 0) {
        target.alive = false;
        const mob = target;
        if (mob.id === WORLD_BOSS_ID) { void this.slayWorldBoss(mob, client.sessionId); return; }
        if (mob.id === STORM_BEAST.id) { void this.slayStormBeast(mob, client.sessionId); return; }
        if (isTower(mob.map)) { this.monsterDamage.delete(mob.id); void this.clearFloor(client.sessionId, mob.map); return; }
        this.payKill(mob, client.sessionId);
        if (!mob.map.startsWith('bicanh:')) this.clock.setTimeout(() => { // hồi sinh ngay tại bãi (điểm spawn)
          mob.hp = mob.maxHp; mob.alive = true; (mob as any).returning = false;
          if (typeof (mob as any).spawnX === 'number') { mob.x = (mob as any).spawnX; mob.y = (mob as any).spawnY; }
        }, mob.boss ? BOSS_RESPAWN_MS : MOB_RESPAWN_MS);
      }
    });
    this.onMessage('artifact', (client) => {
      const p = this.state.players.get(client.sessionId); if (!p || p.retryingHit || this.isDown(p)) return;
      this.endDialogue(p);
      const now = Date.now(); const key = client.sessionId + 'artifact';
      if (now - (this.cooldowns.get(key) || 0) < COOLDOWN_MS.artifact) { this.reply(client, 'artifact', false, 'Pháp bảo đang hồi chiêu'); return; }
      this.cooldowns.set(key, now); p.meditating = false;
      const healed = this.heal(p, artifactHealPct(p.artifact));
      if (p.artifact === 'Nghịch Mệnh Châu') { p.cultivation += 10; this.levelUp(client.sessionId, p); this.reply(client, 'artifact', true, `Nghịch Mệnh Châu: +10 tu vi, hồi ${healed} HP`); }
      else this.reply(client, 'artifact', true, `${p.artifact}: hộ thể hồi ${healed} HP`);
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
    this.onMessage('pvp', () => { /* PvP is gone; without a handler Colyseus would throw out a page opened before that */ });
    // AI quái: đuổi theo và đánh trả người chơi gần nhất cùng map; hồi MP dần.
    // Boss không với tới thì phóng linh đạn, nên giữ khoảng cách không còn an toàn.
    // Leash: bị kéo xa điểm spawn > MONSTER_LEASH_RANGE thì bỏ đuổi, chạy về
    // bãi (moveMonsters, hồi máu dần, không đánh trả) tới khi gần bãi mới hoạt động lại.
    this.clock.setInterval(() => {
      const now = Date.now();
      this.state.players.forEach((pl, id) => {
        if (this.isDown(pl) || pl.retryingHit || this.disconnectedAt.has(id) || this.dialogueUntil(pl, now)) return;
        const rested = now - pl.lastCombatAt >= REST_DELAY_MS, sits = rested && pl.meditating;
        pl.mp = Math.min(pl.maxMp, pl.mp + mpRegen(pl.maxMp) * (sits ? MEDITATE_REGEN.mp : 1));
        if (pl.hp < pl.maxHp && rested) {
          pl.hp = Math.min(pl.maxHp, pl.hp + Math.ceil(pl.maxHp / 10) * (sits ? MEDITATE_REGEN.hp : 1));
        }
        if (sits) this.meditate(id, pl);
      });
      this.state.monsters.forEach(m => {
        if (!m.alive) return;
        if ((m as any).returning) {
          m.hp = Math.min(m.maxHp, m.hp + Math.ceil(m.maxHp * 0.1));
          if (m.hp === m.maxHp) this.monsterDamage.delete(m.id); // back to full: earlier damage no longer counts
          return;
        }
        const prey = this.preyOf(m);
        if (prey && prey.dist <= MELEE_RANGE) this.monsterHit(m, prey.id, prey.player, () => {
          this.vfx(m.map, { skillName: m.name + ' tấn công', skill: 'normal', weapon: 'Quyền', from: m.name, fromId: m.id, fromKind: 'monster', target: prey.player.name, targetId: prey.id, targetKind: 'player', dmg: m.hit || meleeDamage(m.level), x: m.x, y: m.y, tx: prey.player.x, ty: prey.player.y });
        });
      });
    }, TICK_MS);
    this.clock.setInterval(() => this.moveMonsters(), MONSTER_STEP_MS);
    // Boss báo vùng đỏ rồi mới đánh đúng vùng đó, và giãn nhịp giữa các boss cùng bản đồ
    // để không nổ cùng lúc và chồng lên nhau.
    this.clock.setInterval(() => {
      const now = Date.now();
      const firedMaps = new Set<string>();
      this.state.monsters.forEach(m => {
        if (!m.boss || !m.alive || (m as any).returning || firedMaps.has(m.map)) return;
        if ((this.mapUltReadyAt.get(m.map) || 0) > now) return;
        if ((this.bossUltReadyAt.get(m.id) || 0) > now) return;
        let hasNearby = false;
        this.state.players.forEach((pl, id) => {
          if (pl.map === m.map && !this.disconnectedAt.has(id) && !this.isProtected(pl, now) && Math.hypot(pl.x - m.x, pl.y - m.y) <= BOSS_ULT.triggerRange) hasNearby = true;
        });
        if (!hasNearby) return;
        firedMaps.add(m.map);
        this.bossUltReadyAt.set(m.id, now + BOSS_ULT.everyMs);
        this.mapUltReadyAt.set(m.map, now + BOSS_ULT.mapGapMs);
        const { map, x, y } = m, blast = m.hit ? m.hit * 3 : BOSS_ULT.damage;
        const area = { weapon: 'Đao', from: m.name, fromId: m.id, fromKind: 'monster' as const, x, y, tx: x, ty: y, radius: BOSS_ULT.radius, warningMs: BOSS_ULT.warningMs };
        this.vfx(map, { ...area, skillName: '⚠ ' + m.name + ' sắp tung tuyệt kỹ, rời vùng đỏ!', skill: 'telegraph' });
        this.clock.setTimeout(() => {
          if (!m.alive || m.map !== map) return;
          this.vfx(map, { ...area, skillName: m.name + ' tuyệt kỹ!', skill: 'r', dmg: blast });
          this.state.players.forEach((pl, id) => {
            if (pl.map !== map || this.isDown(pl) || pl.retryingHit || this.disconnectedAt.has(id) || Math.hypot(pl.x - x, pl.y - y) >= BOSS_ULT.radius) return;
            void this.damage(id, pl, blast, undefined, m.hit ? map : undefined);
          });
        }, BOSS_ULT.warningMs);
      });
    }, 1000);
    // Nobody calls the boss any more. The handler stays because Colyseus disconnects a client whose message has none.
    this.onMessage('worldBoss', (client) => this.reply(client, 'worldBoss', false, `Boss thế giới tự xuất hiện lúc ${BOSS_HOURS_TEXT} mỗi ngày`));
    this.onMessage('dungeon', (client, action: string) => {
      const p = this.state.players.get(client.sessionId); if (!p) return;
      if (this.isDown(p)) { this.reply(client, 'dungeon', false, 'Đang trọng thương, chờ hồi sinh'); return; }
      // A tower floor is left by its own message and has no chest.
      if (isTower(p.map) && (action === 'chest' || action === 'leave')) { this.reply(client, 'dungeon', false, 'Bạn đang ở Tháp Thử Thách'); return; }
      if (action === 'enter') {
        const no = this.dungeonRefusal(client.sessionId, p);
        if (no) this.reply(client, 'dungeon', false, no); else this.enterDungeon([client.sessionId]);
      } else if (action === 'party') { this.callParty(client, p);
      } else if (action === 'accept' || action === 'refuse') { this.answerCall(client, p, action === 'accept');
      } else if (action === 'chest') {
        if (!p.map.startsWith('bicanh:') || this.dungeonClaimed.has(client.sessionId)) { this.reply(client, 'dungeon', false, 'Rương đã mở hoặc chưa vào bí cảnh'); return; }
        let alive = 0; this.state.monsters.forEach(m => { if (m.map === p.map && m.alive) alive++; });
        if (alive > 0) { this.reply(client, 'dungeon', false, 'Còn ' + alive + ' quái trong bí cảnh'); return; }
        this.dungeonClaimed.add(client.sessionId);
        p.spiritStones += 300; p.cultivation += 300; this.levelUp(client.sessionId, p);
        p.pendingItems['Ngưng Khí Đan'] = (p.pendingItems['Ngưng Khí Đan'] || 0) + 3;
        void this.savePlayer(client.sessionId);
        this.reply(client, 'dungeon', true, 'Mở rương bí cảnh: +300 Linh Thạch, +300 tu vi, +3 Ngưng Khí Đan');
      } else if (action === 'leave') {
        if (!p.map.startsWith('bicanh:')) { this.reply(client, 'dungeon', false, 'Bạn không ở trong bí cảnh'); return; }
        const back = this.dungeonReturn.get(client.sessionId) ?? { map: 'village', ...VILLAGE_SPAWN };
        this.leaveDungeon(client.sessionId, p.map);
        p.meditating = false;
        Object.assign(p, back);
        this.reply(client, 'dungeon', true, 'Đã rời bí cảnh');
      }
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
      const times = (this.chatTimes.get(client.sessionId) || [])
        .filter(t => now - t < CHAT_RATE_LIMIT.windowMs);
      if (times.length >= CHAT_RATE_LIMIT.maxMessages) {
        this.chatTimes.set(client.sessionId, times);
        client.send('toast', 'Chat quá nhanh, hãy chờ vài giây rồi gửi tiếp');
        return;
      }
      times.push(now); this.chatTimes.set(client.sessionId, times);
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
      if (now - (this.syncTimes.get(client.sessionId) || 0) < 500) return; // chống spam truy vấn DB
      this.syncTimes.set(client.sessionId, now);
      const characterId = this.characterIds.get(client.sessionId);
      if (!characterId) { // khách chưa có nhân vật trong DB: trả số hiện tại trong room, bonus luôn 0
        client.send('syncState', { spiritStones: p.spiritStones, cultivation: p.cultivation, bonus: p.bonus, synced: false });
        return;
      }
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
        if (this.state.players.get(client.sessionId) !== p || this.disconnectedAt.has(client.sessionId) || this.isDown(p)) return;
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
      let talked = this.npcTalked.get(client.sessionId);
      if (!talked) { talked = new Set(); this.npcTalked.set(client.sessionId, talked); }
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
    const [guildRes, partyRes, friends, moderation] = await Promise.all([
      guildId ? pool.query('select level from guilds where id=$1', [guildId]) : Promise.resolve({ rows: [] }),
      pool.query('select party_id from party_members where character_id=$1', [characterId]),
      friendNames(characterId),
      this.loadModeration(characterId),
    ]);
    return {
      ...moderation,
      friends, guildLevel: Number(guildRes.rows[0]?.level) || 0,
      partyId: String(partyRes.rows[0]?.party_id || ''),
    };
  }
  private async loadModeration(characterId: string) {
    const [blocks, account] = await Promise.all([
      pool.query<{ id: string; name: string }>('select c.id, c.name from blocks b join characters c on c.id=b.blocked_id where b.blocker_id=$1', [characterId]),
      pool.query('select u.muted_until from users u join characters c on c.user_id=u.id where c.id=$1', [characterId]),
    ]);
    return {
      blocked: new Set(blocks.rows.map(row => row.id)), blockedNames: blocks.rows.map(row => row.name),
      mutedUntil: (account.rows[0]?.muted_until?.getTime() ?? 0) as number,
    };
  }
  private async reloadPlayer(sessionId: string) {
    const characterId = this.characterIds.get(sessionId); if (!characterId) return;
    await withCharacterLock(characterId, async () => {
      try {
        const c = (await pool.query('select * from characters where id=$1', [characterId])).rows[0];
        const p = this.state.players.get(sessionId);
        if (!c || !p || this.characterIds.get(sessionId) !== characterId) return;
        const base = this.savedBase.get(sessionId) ?? { spiritStones: p.spiritStones, cultivation: p.cultivation };
        p.spiritStones = c.spirit_stones + (p.spiritStones - base.spiritStones);
        p.cultivation = c.cultivation + (p.cultivation - base.cultivation);
        this.savedBase.set(sessionId, { spiritStones: c.spirit_stones, cultivation: c.cultivation });
        this.adoptRealm(p, c);
        const state = withDefaults(c).state;
        Object.assign(p, await this.loadSocial(characterId, state.guildId));
        p.guildId = state.guildId ?? null;
        const client = this.clients.getById(sessionId);
        if (client) this.sendContacts(client, p);
        this.applyStats(p, state);
        p.onboardingStep = normalizeOnboardingStep(c.onboarding_step);
        this.levelUp(sessionId, p);
        this.clients.getById(sessionId)?.send('syncState', { spiritStones: p.spiritStones, cultivation: p.cultivation, bonus: p.bonus, realm: p.realm, layer: p.layer, onboardingStep: p.onboardingStep, synced: true });
      } catch (e) {
        console.error('[room] reload failed:', characterId, e);
        this.toast(sessionId, 'Chưa đồng bộ được Linh Thạch/tu vi từ máy chủ');
      }
    });
  }
  // Cảnh giới chỉ đổi qua API (độ kiếp, cầu Đạp Thiên) nên DB luôn đúng; tầng tăng trong room.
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
    const base = this.savedBase.get(sessionId) ?? { spiritStones: p.spiritStones, cultivation: p.cultivation };
    const deltaStones = p.spiritStones - base.spiritStones;
    const deltaCultivation = p.cultivation - base.cultivation;
    const events = p.pendingDaily.slice();
    const items = { ...p.pendingItems };
    const { kills, honor, artifact, boneShare, meditation } = p; const talked = [...(this.npcTalked.get(sessionId) || [])];
    const dungeonExit = this.dungeonReturn.get(sessionId);
    let savedHit: string | undefined;
    const write = () => tx(async (client) => {
      const c = (await lockCharacters(client, [characterId])).get(characterId)!;
      this.adoptRealm(p, c);
      for (const event of events) {
        if (event.stamp === c.state.quests.daily.stamp) advanceDaily(c, event.id, 1, event.map);
      }
      c.state.stats.kills = Math.max(c.state.stats.kills, kills);
      c.state.stats.boneShare = boneShare;
      if (meditation.day === c.state.meditation.day) c.state.meditation = meditation;
      c.state.honor = Math.max(Number(c.state.honor) || 0, honor);
      // A lost COMMIT acknowledgement leaves the outcome unknown until this locked read.
      // Clearing the receipt and returning an interrupted pill share the same row update.
      if (p.pendingPill && p.pendingPill.id === c.state.vitals?.pillId) {
        if (p.pendingPill.defeats !== p.defeats) giveItem(c, 'Hồi Xuân Đan');
        else { p.appliedPill = p.pendingPill.id; this.refill(p); p.pendingPill = undefined; }
      }
      const at = p.map.startsWith('bicanh:') ? dungeonExit ?? { map: 'village', ...VILLAGE_SPAWN } : p;
      const position = [at.map, Math.round(at.x), Math.round(at.y)];
      savedHit = p.hitId;
      // In the tower what is saved is what the player walked in with, like the position.
      const vitals = (isTower(p.map) && this.towerRuns.get(sessionId)?.before) || p;
      c.state.vitals = { hp: vitals.hp, mp: vitals.mp, lastCombatAt: p.lastCombatAt, dialogueBlockedUntil: p.dialogueBlockedUntil, npcSafeBlockedUntil: p.npcSafeBlockedUntil };
      c.state.artifact = artifact;
      c.state.visitedMaps = [...p.visitedMaps];
      c.state.npcTalked = [...new Set([...(Array.isArray(c.state.npcTalked) ? c.state.npcTalked : []), ...talked])];
      for (const [item, n] of Object.entries(items)) giveItem(c, item, n);
      await client.query(
        `update characters set map=$1,x=$2,y=$3,layer=$4,cultivation=$5,spirit_stones=$6,state=$7,updated_at=now() where id=$8
          and (map,x,y,layer,cultivation,spirit_stones,state) is distinct from ($1,$2,$3,$4,$5,$6,$7)`, // every API call flushes, mostly with nothing new
        [...position, p.layer, c.cultivation + deltaCultivation, c.spirit_stones + deltaStones, JSON.stringify(c.state), characterId]);
      // A newer hit may have landed while the character update was in flight.
      if (savedHit) await client.query('delete from damage_checkpoints where character_id=$1 and hit_id=$2', [characterId, savedHit]);
    });
    try { await write(); } catch (error) {
      if (!leaving) throw error;
      countSaveError();
      console.error('[room] save failed, will retry:', characterId, error);
      WorldRoom.unsaved.set(characterId, write);
      void this.retryUnsaved(characterId);
      // Keep the checkpoint and pill receipt on the player captured by the retry.
      this.savedBase.set(sessionId, { spiritStones: base.spiritStones + deltaStones, cultivation: base.cultivation + deltaCultivation });
      for (const [item, n] of Object.entries(items)) p.pendingItems[item] -= n;
      return;
    }
    p.pendingDaily.splice(0, events.length);
    p.appliedPill = undefined;
    if (p.hitId === savedHit) p.hitId = undefined;
    // Session khác không thể tiếp quản giữa chừng vì tiếp quản cũng dùng withCharacterLock.
    p.pendingPill = undefined;
    for (const [item, n] of Object.entries(items)) p.pendingItems[item] -= n;
    this.savedBase.set(sessionId, { spiritStones: base.spiritStones + deltaStones, cultivation: base.cultivation + deltaCultivation });
  }
  async onJoin(client: Client, options: { name?: string; weapon?: string; token?: string; expectedSession?: number } = {}) {
    const p = new Player();
    // Khách không có token chơi thử được nhưng không lưu; tiền tố chặn mạo danh nhân vật thật.
    const guestName = String(options.name || 'Đạo hữu').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').slice(0, 24);
    // Checked after stripping and truncating, since either step can expose a banned word.
    p.name = 'Khách ' + (containsBannedWord(guestName) ? 'Đạo hữu' : guestName);
    if (options.weapon && Object.hasOwn(SKILLS, options.weapon)) p.weapon = options.weapon;
    let characterId: string | undefined, userId: string | null = null;
    if (options.token) {
      userId = await verifyToken(options.token);
      if (!userId) throw new Error('Phiên đăng nhập đã hết hạn, hãy đăng nhập lại');
      await assertNotBanned(userId);
      // Lỗi DB phải chặn việc vào game: cho vào như khách sẽ làm mất toàn bộ tiến trình của phiên đó.
      characterId = await myCharacterId(userId).catch((e) => { if (e instanceof GameError) return undefined; throw e; });
    }
    let talked = new Set<string>();
    if (characterId) {
      let registered = false;
      try {
        // Khóa theo nhân vật để tiếp quản không đua với save/reload đang chạy
        await withCharacterLock(characterId, async () => {
        // Again inside the lock: the password may have changed since the check above.
        if (!await verifyToken(options.token!)) throw new Error('Phiên đăng nhập đã hết hạn, hãy đăng nhập lại');
        if (onlineCharacters.has(characterId) && !this.sessionByCharacter.has(characterId)) {
          throw new Error('Nhân vật đang chơi ở phòng khác. Hãy thoát phiên cũ trước khi vào lại.');
        }
        // Check expectedSession before writeUnsaved so a stale tab racing in is refused without flushing or delaying.
        const expected = options.expectedSession;
        if (expected !== undefined) {
          if (!Number.isSafeInteger(expected) || expected < 0 || expected > 2_147_483_647) {
            throw new ServerError(STALE_SESSION_CODE, 'Nhân vật đã đăng nhập ở phiên khác');
          }
          const cur = (await pool.query('select session_seq from characters where id=$1', [characterId])).rows[0];
          if (!cur) throw new Error(ACCOUNT_DELETED);
          if (cur.session_seq !== expected) {
            throw new ServerError(STALE_SESSION_CODE, 'Nhân vật đã đăng nhập ở phiên khác');
          }
        }
        await this.writeUnsaved(characterId).catch((e) => {
          console.error('[room] join refused, earlier progress not saved yet:', characterId, e);
          throw new Error('Chưa lưu xong tiến độ của lần chơi trước. Hãy thử lại sau giây lát.');
        });
        const row = (await pool.query('select * from characters where id=$1', [characterId])).rows[0];
        if (!row) throw new Error(ACCOUNT_DELETED);
        const c = withDefaults(row);
        if (c.state.vitals?.pillReserved) await recoverReservedPill(characterId);
        Object.assign(p, {
          guildId: c.state.guildId ?? null, guest: false,
          name: c.name, weapon: c.weapon, gender: c.gender, map: c.map, x: c.x, y: c.y, realm: c.realm, layer: c.layer,
          cultivation: c.cultivation, spiritStones: c.spirit_stones, kills: c.state.stats.kills, boneShare: c.state.stats.boneShare, honor: c.state.honor || 0,
          artifact: c.state.artifact || p.artifact, meditation: c.state.meditation,
          onboardingStep: normalizeOnboardingStep(c.onboarding_step),
        });
        if (Array.isArray(c.state.visitedMaps)) {
          for (const id of c.state.visitedMaps) if (typeof id === 'string' && Object.hasOwn(MAPS, id)) p.visitedMaps.add(id);
        }
        p.visitedMaps.add(baseMap(p.map));
        Object.assign(p, await this.loadSocial(characterId, c.state.guildId));
        this.applyStats(p, c.state);
        const hit = (await pool.query('select * from damage_checkpoints where character_id=$1', [characterId])).rows[0];
        p.hitId = hit?.hit_id;
        const vitals = hit ? { hp: hit.hp, mp: hit.mp, lastCombatAt: hit.last_combat_at } : c.state.vitals;
        p.hp = Math.max(0, Math.min(vitals?.hp ?? p.maxHp, p.maxHp));
        p.mp = Math.max(0, Math.min(vitals?.mp ?? p.maxMp, p.maxMp));
        p.lastCombatAt = vitals?.lastCombatAt ?? 0;
        p.dialogueBlockedUntil = c.state.vitals?.dialogueBlockedUntil ?? 0;
        p.npcSafeBlockedUntil = c.state.vitals?.npcSafeBlockedUntil ?? 0;
        let dbBase = { spiritStones: p.spiritStones, cultivation: p.cultivation };
        talked = new Set(Array.isArray(c.state.npcTalked) ? c.state.npcTalked : []);
        const oldSession = this.sessionByCharacter.get(characterId);
        const oldPlayer = oldSession && oldSession !== client.sessionId
          ? this.state.players.get(oldSession) : undefined;
        if (oldSession && oldPlayer) {
          // Join lại bằng token khi nhân vật còn trong room (đang grace period
          // chờ reconnect, hoặc session cũ còn treo): chuyển nguyên trạng thái
          // trong room sang session mới thay vì tạo nhân vật trùng từ DB.
          // Chỉ số suy ra (máu tối đa, bonus) giữ bản vừa tính từ DB; phần còn lại lấy từ room vì mới hơn.
          await this.waitForCombat(oldPlayer);
          this.endDialogue(oldPlayer);
          p.dialogueBlockedUntil = oldPlayer.dialogueBlockedUntil;
          p.npcSafeBlockedUntil = oldPlayer.npcSafeBlockedUntil;
          for (const id of oldPlayer.visitedMaps) p.visitedMaps.add(id);
          p.hitId = oldPlayer.hitId;
          p.appliedPill = oldPlayer.appliedPill;
          const { map, x, y, cultivation, spiritStones, artifact, honor, kills, boneShare, lastMove, pendingDaily, pendingItems, meditation, meditatedMs } = oldPlayer;
          Object.assign(p, { map, x, y, cultivation, spiritStones, artifact, honor, kills, boneShare, lastMove, pendingDaily, pendingItems, meditation, meditatedMs });
          p.onboardingStep = Math.max(p.onboardingStep, oldPlayer.onboardingStep);
          this.adoptRealm(oldPlayer, c); p.layer = oldPlayer.layer; this.applyStats(p, c.state);
          p.pendingPill = oldPlayer.pendingPill;
          p.defeats = oldPlayer.defeats;
          p.lastCombatAt = oldPlayer.lastCombatAt;
          p.hp = this.isDown(oldPlayer) ? 0 : Math.min(oldPlayer.hp, p.maxHp); p.mp = Math.min(oldPlayer.mp, p.maxMp);
          talked = new Set([...talked, ...(this.npcTalked.get(oldSession) || [])]);
          dbBase = this.savedBase.get(oldSession) ?? dbBase;
          // Chuyển các trạng thái khóa theo session cũ sang session mới
          const moveEntry = <T,>(map: Map<string, T>) => {
            const v = map.get(oldSession); if (v !== undefined) map.set(client.sessionId, v); map.delete(oldSession);
          };
          moveEntry(this.chatTimes); // giữ rate-limit chat, tránh lách bằng cách join lại
          moveEntry(this.dungeonReturn);
          moveEntry(this.towerRuns);
          if (this.dungeonClaimed.delete(oldSession)) this.dungeonClaimed.add(client.sessionId);
          for (const [key, at] of [...this.cooldowns]) {
            if (key.startsWith(oldSession)) {
              this.cooldowns.set(client.sessionId + key.slice(oldSession.length), at);
              this.cooldowns.delete(key);
            }
          }
          this.monsterDamage.forEach(dealt => {
            const dmg = dealt.get(oldSession);
            if (dmg !== undefined) {
              dealt.set(client.sessionId, (dealt.get(client.sessionId) || 0) + dmg);
              dealt.delete(oldSession);
            }
          });
          this.state.players.delete(oldSession);
          this.characterIds.delete(oldSession);
          this.disconnectedAt.delete(oldSession);
          this.syncTimes.delete(oldSession);
          this.npcTalked.delete(oldSession);
          this.savedBase.delete(oldSession);
          // Nếu session cũ vẫn còn kết nối (đăng nhập trùng) thì đá ra;
          // onLeave của nó có guard nên không xóa nhầm session mới.
          try { this.kickClient(oldSession, 4000, 'Nhân vật đã đăng nhập ở phiên khác'); } catch { /* đã rớt mạng */ }
        }
        Object.assign(p, nearestGround(p.map, p)); // saved in a lake or a house, before those stopped anybody or before the house stood there
        this.characterIds.set(client.sessionId, characterId);
        this.sessionByCharacter.set(characterId!, client.sessionId);
        this.savedBase.set(client.sessionId, dbBase);
        this.npcTalked.set(client.sessionId, talked);
        this.state.players.set(client.sessionId, p);
        if (this.isDown(p)) this.defeat(client.sessionId, p); // hẹn giờ hồi sinh của phiên cũ không còn tác dụng
        const sessionId = client.sessionId;
        onlineCharacters.set(characterId!, {
          sessionId, contacts: p, chatClient: () => this.disconnectedAt.has(sessionId) ? undefined : this.clients.getById(sessionId),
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
          canHeal: () => !!this.clients.getById(sessionId) && !this.disconnectedAt.has(sessionId) && !this.isDown(p),
          heal: () => this.refill(p), isFull: () => p.hp >= p.maxHp && p.mp >= p.maxMp,
          remove: () => this.removeCharacter(sessionId),
          kick: (reason) => this.expel(sessionId, reason),
        });
        registered = true;
        // A ban, mute or block committed while this join was loading found no session to reach: look again now
        // that there is one. Still under the character lock so a newer reload queues after this and session_seq
        // only increments once every failable step has succeeded.
        await assertNotBanned(userId!);
        const expelled = this.expelled.get(client.sessionId);
        if (expelled) throw new Error(expelled);
        Object.assign(p, await this.loadModeration(characterId!));
        const updated = (await (expected !== undefined
          ? pool.query('update characters set session_seq=session_seq+1 where id=$1 and session_seq=$2 returning session_seq', [characterId, expected])
          : pool.query('update characters set session_seq=session_seq+1 where id=$1 returning session_seq', [characterId]))).rows[0];
        if (!updated) {
          const exists = (await pool.query('select 1 from characters where id=$1', [characterId])).rows[0];
          if (!exists) throw new Error(ACCOUNT_DELETED);
          throw new ServerError(STALE_SESSION_CODE, 'Nhân vật đã đăng nhập ở phiên khác');
        }
        p.sessionSeq = updated.session_seq;
        });
      } catch (error) {
        if (registered) await this.onLeave(client);
        throw error;
      }
    } else {
      this.npcTalked.set(client.sessionId, talked);
      this.state.players.set(client.sessionId, p);
      chatGuests.add(client);
    }
    this.openView(client, p);
    this.sendContacts(client, p);
    if (characterId) openInbox(client, characterId);
    const news = this.bossNews(); if (news) client.send('toast', news);
    if (this.state.events) client.send('toast', this.state.events);
  }
  /** Puts a session out for good. Reaches a connected client only; one that dropped is turned away in onReconnect. */
  private expel(sessionId: string, reason: string) {
    this.expelled.set(sessionId, reason);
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
    chatGuests.delete(client);
    const p = this.state.players.get(client.sessionId); if (!p) return;
    p.meditating = false;
    this.endDialogue(p);
    this.disconnectedAt.set(client.sessionId, Date.now());
    void this.savePlayer(client.sessionId);
    try {
      const reconnection = this.allowReconnection(client, RECONNECT_GRACE_SECONDS);
      void Promise.resolve(reconnection).catch(() => { /* hết grace: framework gọi onLeave để dọn */ });
    } catch { /* không cho reconnect được: framework gọi onLeave để dọn */ }
  }
  onReconnect(client: Client) {
    this.disconnectedAt.delete(client.sessionId);
    const p = this.state.players.get(client.sessionId);
    const id = this.characterIds.get(client.sessionId);
    // The reason travels with the close: a message sent now would not arrive before it.
    const expelled = this.expelled.get(client.sessionId);
    if (expelled) { client.leave(4000, expelled); return; }
    if (!p || (id && onlineCharacters.get(id)?.sessionId !== client.sessionId)) {
      // Trong lúc chờ, nhân vật đã được session mới join bằng token tiếp quản
      client.leave(4000, 'Nhân vật đã đăng nhập ở phiên khác');
      return;
    }
    if (!id) chatGuests.add(client);
    else openInbox(client, id);
    this.openView(client, p);
    this.sendContacts(client, p);
    client.send('toast', 'Đã kết nối lại, nhân vật được giữ nguyên');
  }
  // Rời hẳn: chủ động leave, hoặc hết grace period mà không reconnect.
  async onLeave(client: Client) {
    chatGuests.delete(client);
    client.view?.dispose(); client.view = undefined;
    const sessionId = client.sessionId;
    const characterId = this.characterIds.get(sessionId);
    // Drop this player's damage before the last save: a share paid after it would be lost,
    // and one kept for somebody who is gone would shrink what the others get.
    this.monsterDamage.forEach((dealt, monsterId) => {
      dealt.delete(sessionId);
      if (!dealt.size) this.monsterDamage.delete(monsterId);
    });
    this.disconnectedAt.set(sessionId, Date.now());
    const leaving = this.state.players.get(sessionId);
    if (leaving) {
      this.endDialogue(leaving);
      await leaving.hits;
    }
    await this.savePlayer(sessionId, true);
    const left = this.state.players.get(sessionId);
    if (left?.map.startsWith('bicanh:')) this.leaveDungeon(sessionId, left.map);
    this.state.players.delete(sessionId);
    this.characterIds.delete(sessionId);
    if (characterId && this.sessionByCharacter.get(characterId) === sessionId) {
      this.sessionByCharacter.delete(characterId);
      if (onlineCharacters.get(characterId)?.sessionId === sessionId) onlineCharacters.delete(characterId);
    }
    this.chatTimes.delete(sessionId);
    this.expelled.delete(sessionId);
    this.syncTimes.delete(sessionId);
    this.disconnectedAt.delete(sessionId);
    this.npcTalked.delete(sessionId);
    this.savedBase.delete(sessionId);
    this.dungeonReturn.delete(sessionId);
    this.dungeonClaimed.delete(sessionId);
    for (const key of [...this.cooldowns.keys()])
      if (key.startsWith(sessionId)) this.cooldowns.delete(key);
    // Only final departure reaches here. A replacement session keeps its party.
    if (characterId && left?.partyId && !onlineCharacters.has(characterId)) {
      await leaveParty(characterId, left.partyId).catch(error => console.error('Party departure failed', error));
    }
  }
}
