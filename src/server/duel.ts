import { sameChannel } from "./map-channels.js";
// The duels going on and the invitations to them (#376). Numbers and verdicts are in duel-rules.ts; WorldRoom.ts hands over messages and ticks.
// Everything is kept by character id, so a new login finds its duel again. Health of a duel is never written to the database: whoever is in
// one is saved with `before`, like in Huyết Sa, so a server that stops in the middle leaves everybody where they came from, and the duel is void.
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { GameError, withCharacters } from './character.js';
import { DUEL, countDuel, duelDamage, duelHealPct, duelMap, duelReach, outcomeOf, verdict, type DuelCall, type DuelStatus, type Ending, type Outcome } from './duel-rules.js';
import { assertCanContact } from './moderation.js';
import { PORTAL_SAFE_MS } from './rules.js';
import { BASE_SPEED } from './stats.js';
import type { VfxMessage } from './vfx.js';
import type { Player } from './WorldRoom.js';
import { strikeDamage } from './tribulation-rules.js';

const STATUS_MS = 1000, RECORD_TRIES = 12;

type Before = Pick<Player, 'map' | 'x' | 'y' | 'hp' | 'mp' | 'maxHp' | 'maxMp' | 'speed' | 'power' | 'bonus'>;
type Body = Pick<Player, 'x' | 'y' | 'hp' | 'mp'>;
type Cooldowns = Map<string, number>;
type Side = {
  id: string; name: string; before: Before; awayMs: number;
  blows: number; // damage that lands with the next tick, so that two strikes of one moment both count
  offline?: Body & { cooldowns?: Cooldowns }; // as they were on leaving the room, for a return in time
};
type Match = { id: string; map: string; sides: [Side, Side]; startsAt: number; endsAt: number; tickedAt: number; saidAt: number };
type Invitation = { id: string; from: string; to: string; until: number };

export interface DuelHost {
  /** The player of a character in this room, also one whose connection dropped. */
  find(characterId: string): { sessionId: string; p: Player } | undefined;
  connected(sessionId: string): boolean;
  /** Why this character cannot fight now, as the end of a sentence that starts with their name. '' when they can. */
  busy(characterId: string): string;
  send(characterId: string, type: string, message: unknown): void;
  /** Ends what must not go along into the arena: effects, a talk, skills that are cooling down. */
  settle(id: string, p: Player): void;
  prepare(sessionId: string, p: Player): void;
  save(sessionId: string): void;
  vfx(map: string, payload: Omit<VfxMessage, 'map'>): void;
}

export class Duels {
  private readonly matches = new Map<string, Match>();
  private readonly byCharacter = new Map<string, Match>();
  private readonly invitations = new Map<string, Invitation>();
  private readonly invitedAt = new Map<string, number>(); // character id -> last invitation sent
  private readonly recording = new Set<string>(); // characters whose last result is not saved yet
  constructor(private readonly host: DuelHost) {}

  private invitationOf(id: string) { return [...this.invitations.values()].find(i => i.from === id || i.to === id); }
  private busy(id: string) {
    return this.byCharacter.has(id) ? 'đang đấu trận khác' : this.recording.has(id) ? 'đang chờ lưu kết quả trận trước' : this.host.busy(id);
  }
  /** What stands in the way of a duel between these two, '' when nothing does. `me` is the one who reads it. */
  private refusal(me: string, other: string): string {
    const a = this.host.find(me), b = this.host.find(other);
    if (!a) return 'Cần có nhân vật để thách đấu';
    if (me === other) return 'Không thể tự thách đấu mình';
    if (!b) return 'Người này không còn ở đây';
    const mine = this.busy(me); if (mine) return `Bạn ${mine}`;
    const theirs = this.busy(other); if (theirs) return `${b.p.name} ${theirs}`;
    if (!sameChannel(a.p, b.p)) return `${b.p.name} không còn ở gần bạn`;
    if (a.p.blocked.has(other)) return 'Bạn đang chặn người này, hãy bỏ chặn trước';
    return b.p.blocked.has(me) ? 'Người này không nhận lời mời từ bạn' : '';
  }

  /** Both throw a GameError when the request is refused and return what the player is told otherwise. */
  async invite(me: string, other: string): Promise<string> {
    const check = () => {
      const no = this.refusal(me, other);
      if (no) throw new GameError(no);
      if (this.invitationOf(me)) throw new GameError('Bạn đang có một lời thách đấu chờ trả lời');
      if (this.invitationOf(other)) throw new GameError('Người này đang có một lời thách đấu khác chờ trả lời');
      const wait = (this.invitedAt.get(me) ?? 0) + DUEL.inviteGapMs - Date.now();
      if (wait > 0) throw new GameError(`Chờ ${Math.ceil(wait / 1000)} giây rồi thách đấu lại`);
    };
    check();
    await assertCanContact(me, other);
    check(); // things may have changed while the database answered
    const now = Date.now(), id = randomUUID(), { p } = this.host.find(me)!;
    this.invitedAt.set(me, now);
    this.invitations.set(id, { id, from: me, to: other, until: now + DUEL.inviteMs });
    this.host.send(other, 'duelCall', { id, from: p.name, realm: p.realm, ms: DUEL.inviteMs } satisfies DuelCall);
    return `Đã thách đấu ${this.host.find(other)!.p.name}, chờ trả lời trong ${DUEL.inviteMs / 1000} giây`;
  }
  /** Only the one who was invited may answer. */
  answer(me: string, id: unknown, yes: boolean): string {
    const invitation = typeof id === 'string' ? this.invitations.get(id) : undefined;
    if (!invitation || invitation.to !== me || Date.now() >= invitation.until) throw new GameError('Lời thách đấu đã hết hạn');
    this.invitations.delete(invitation.id);
    const { from } = invitation, name = this.host.find(me)?.p.name ?? 'Đối thủ';
    if (!yes) {
      this.host.send(from, 'duelNote', `${name} từ chối thách đấu`);
      return 'Đã từ chối thách đấu';
    }
    const no = this.refusal(me, from);
    if (no) {
      this.host.send(from, 'duelNote', `Không vào được Vấn Kiếm Đài với ${name}: một trong hai người chưa sẵn sàng`);
      throw new GameError(no);
    }
    this.begin(from, me);
    return 'Đã nhận lời, vào Vấn Kiếm Đài';
  }
  private withdraw({ id, from, to }: Invitation, note: string) {
    this.invitations.delete(id);
    this.host.send(to, 'duelCall', null);
    this.host.send(from, 'duelNote', note);
  }

  private begin(...ids: [string, string]) {
    const now = Date.now(), id = randomUUID(), map = duelMap(id), startsAt = now + DUEL.countdownMs;
    const sides = ids.map((characterId, i): Side => {
      const { sessionId, p } = this.host.find(characterId)!;
      this.host.prepare(sessionId, p); // before the copy: it may give the walking speed back
      const { map: from, x, y, hp, mp, maxHp, maxMp, speed, power, bonus } = p;
      Object.assign(p, DUEL.stats, DUEL.starts[i], { map, meditating: false, speed: BASE_SPEED, hp: DUEL.stats.maxHp, mp: DUEL.stats.maxMp });
      this.host.settle(sessionId, p);
      return { id: characterId, name: p.name, awayMs: 0, blows: 0, before: { map: from, x, y, hp, mp, maxHp, maxMp, speed, power, bonus } };
    }) as [Side, Side];
    const match: Match = { id, map, sides, startsAt, endsAt: startsAt + DUEL.fightMs, tickedAt: now, saidAt: now };
    this.matches.set(id, match);
    for (const characterId of ids) {
      this.byCharacter.set(characterId, match);
      this.host.save(this.host.find(characterId)!.sessionId);
    }
    this.say(match, now);
  }

  /** The player of a side, as long as they stand in the arena. */
  private standing(match: Match, side: Side) {
    const found = this.host.find(side.id);
    return found?.p.map === match.map ? found : undefined;
  }
  private say(match: Match, now: number) {
    match.saidAt = now;
    const ready = now < match.startsAt;
    match.sides.forEach((side, i) => {
      const foe = match.sides[1 - i], at = this.standing(match, foe);
      const here = at && this.host.connected(at.sessionId);
      this.host.send(side.id, 'duel', {
        phase: ready ? 'ready' : 'fight', ms: (ready ? match.startsAt : match.endsAt) - now, foe: foe.name, foeId: at?.sessionId ?? '',
        ...(here ? {} : { awayMs: Math.max(0, DUEL.awayMs - foe.awayMs) }),
      } satisfies DuelStatus);
    });
  }

  tick(now = Date.now()) {
    for (const invitation of this.invitations.values()) {
      if (now >= invitation.until) this.withdraw(invitation, 'Lời thách đấu đã hết hạn, chưa có ai trả lời');
    }
    for (const match of this.matches.values()) {
      const since = Math.min(STATUS_MS, now - match.tickedAt); // a server that hangs takes nobody's time
      match.tickedAt = now;
      const states = match.sides.map(side => {
        const at = this.standing(match, side), body: Body = at?.p ?? side.offline ?? { x: 0, y: 0, hp: DUEL.stats.maxHp, mp: 0 };
        body.hp = Math.max(0, body.hp - side.blows);
        side.blows = 0;
        if (!at || !this.host.connected(at.sessionId)) side.awayMs += since;
        return { hp: body.hp, maxHp: DUEL.stats.maxHp, awayMs: side.awayMs };
      });
      const end = verdict([states[0], states[1]], now >= match.endsAt);
      if (end) this.finish(match, end.winner, end.ending, now);
      else if (now - match.saidAt >= STATUS_MS || (match.saidAt < match.startsAt && now >= match.startsAt)) this.say(match, now);
    }
  }

  private finish(match: Match, winner: -1 | 0 | 1, ending: Ending, now: number) {
    this.matches.delete(match.id);
    match.sides.forEach((side, i) => {
      this.byCharacter.delete(side.id);
      const at = this.standing(match, side), outcome = outcomeOf(winner, i);
      if (at) {
        // A short grace like behind a portal: the place may have filled with monsters meanwhile.
        Object.assign(at.p, side.before, { meditating: false, portalSafeMap: side.before.map, portalSafeUntil: now + PORTAL_SAFE_MS });
        this.host.settle(at.sessionId, at.p);
      }
      this.host.send(side.id, 'duel', { phase: 'over', outcome, ending, foe: match.sides[1 - i].name } satisfies DuelStatus);
      void this.record(side.id, match.id, outcome);
    });
  }
  /** Counts the result once, however often the write has to be repeated. Saving also makes the room work the own stats out again. */
  private async record(id: string, match: string, outcome: Outcome) {
    this.recording.add(id);
    try {
      for (let tries = 1, wait = 500; ; tries++, wait = Math.min(wait * 2, 30_000)) {
        try {
          await withCharacters([id], async chars => {
            const { state } = chars.get(id)!;
            state.duel = countDuel(state.duel, match, outcome);
          });
          return;
        } catch (error) {
          if (error instanceof GameError) return; // the character was deleted
          console.error('[duel] result not saved yet:', id, match, error);
          if (tries >= RECORD_TRIES) return;
          await sleep(wait, undefined, { ref: false });
        }
      }
    } finally { this.recording.delete(id); }
  }

  /** A strike or a heal of somebody in the arena. Only the opponent of this very match can be hit. */
  skill(characterId: string, p: Player, multiplier: number, cast: Pick<VfxMessage, 'skill' | 'skillName' | 'fromId' | 'soul'>, pay: () => boolean, refuse: (text: string) => void) {
    const match = this.byCharacter.get(characterId), now = Date.now();
    if (!match || p.map !== match.map || now >= match.endsAt) return;
    if (now < match.startsAt) return refuse('Trận đấu chưa bắt đầu');
    const { skill } = cast, effect = { ...cast, weapon: p.weapon, realm: p.realm, from: p.name, fromKind: 'player' as const, x: p.x, y: p.y };
    const pct = duelHealPct(p.weapon, skill, multiplier);
    if (pct !== undefined) {
      if (!pay()) return;
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * pct / 100));
      this.host.vfx(match.map, { ...effect, tx: p.x, ty: p.y, dmg: before - p.hp });
      return;
    }
    const foe = match.sides[match.sides[0].id === characterId ? 1 : 0], target = this.standing(match, foe);
    if (!target) return refuse('Đối thủ đang mất kết nối');
    if (Math.hypot(target.p.x - p.x, target.p.y - p.y) > duelReach(skill)) return refuse('Đối thủ ngoài tầm');
    if (!pay()) return;
    const dmg = strikeDamage(p, duelDamage(p.weapon, skill, multiplier));
    foe.blows += dmg;
    this.host.vfx(match.map, { ...effect, target: foe.name, targetId: target.sessionId, targetKind: 'player', tx: target.p.x, ty: target.p.y, dmg });
  }

  /** Where the character stood before the duel, which is what gets saved during it. */
  before(characterId: string): Before | undefined {
    return this.byCharacter.get(characterId)?.sides.find(s => s.id === characterId)?.before;
  }
  /** The character leaves the room for good, as far as this session goes. They may still be back in time. */
  leave(characterId: string, p: Player | undefined, cooldowns?: Cooldowns) {
    const invitation = this.invitationOf(characterId);
    if (invitation) this.withdraw(invitation, 'Lời thách đấu bị hủy vì một người đã rời game');
    const match = this.byCharacter.get(characterId), side = match?.sides.find(s => s.id === characterId);
    if (side && p?.map === match!.map) side.offline = { x: p.x, y: p.y, hp: p.hp, mp: p.mp, cooldowns };
    this.invitedAt.delete(characterId);
  }
  /** Puts a character who left and is back into the duel that still waits for them. Returns the cooldowns they left with. */
  resume(characterId: string, p: Player): Cooldowns | undefined {
    const match = this.byCharacter.get(characterId), side = match?.sides.find(s => s.id === characterId);
    if (!match || !side?.offline) return undefined;
    const { cooldowns, ...body } = side.offline;
    Object.assign(p, DUEL.stats, body, { map: match.map, speed: BASE_SPEED });
    side.offline = undefined;
    return cooldowns;
  }
}
