// Decisions of the auto-farm and of the auto-strike: whom to walk to, which skill to use, when to heal and when to stop.
// Pure on purpose (no Phaser, no DOM at load time): test/auto-farm.test.ts loads this file directly.
// The server still decides every hit, cooldown and reward; this only presses the same buttons a player would.

import type { Tier } from '../server/monster-kinds';
import { fixedMonsterId, sameChannel } from '../server/map-channels.ts'; // with its extension, for Node

/** Skills the player may allow. The plain attack is free and always allowed. */
export const AUTO_SKILLS = ['q', 'w', 'r'] as const;
export type AutoSkill = typeof AUTO_SKILLS[number];
export type Settings = {
  /** Auto-strike: the plain attack goes out by itself while the player walks (AutoStrike). Everything below is for the auto-farm. */
  strike: boolean;
  scope: 'spot' | 'map'; boss: boolean; skills: AutoSkill[];
  /** Percent of health under which a healing skill or a pill is used, 0 for never. */
  healAt: number; pillAt: number;
  /** Stop once there is enough cultivation for the tribulation. */
  stopWhenReady: boolean;
};
export const HEAL_STEPS = [0, 35, 50, 70], PILL_STEPS = [0, 15, 25, 40];
export const DEFAULTS: Settings = { strike: true, scope: 'map', boss: false, skills: [...AUTO_SKILLS], healAt: 50, pillAt: 25, stopWhenReady: false };
export const SPOT_RADIUS = 380; // "around where I stood"
const CAMP_NEAR = 130; // close enough to a camp to call it reached
const STAND_MARGIN = 60; // how far inside the reach of the plain attack to stand, so a lagging position still hits
const ACTION_GAP_MS = 500; // slower than the shortest cooldown (450 ms), so never faster than a player holding a key

/** Reads saved settings; anything missing or tampered with falls back to its default. */
export function readSettings(json: string | null): Settings {
  let raw: any; try { raw = JSON.parse(json ?? ''); } catch { /* first visit or damaged */ }
  if (!raw || typeof raw !== 'object') return { ...DEFAULTS, skills: [...DEFAULTS.skills] };
  const flag = (v: unknown, or: boolean) => (typeof v === 'boolean' ? v : or);
  return {
    strike: flag(raw.strike, DEFAULTS.strike),
    scope: raw.scope === 'spot' || raw.scope === 'map' ? raw.scope : DEFAULTS.scope, boss: flag(raw.boss, DEFAULTS.boss),
    skills: Array.isArray(raw.skills) ? AUTO_SKILLS.filter(s => raw.skills.includes(s)) : [...DEFAULTS.skills],
    healAt: HEAL_STEPS.includes(raw.healAt) ? raw.healAt : DEFAULTS.healAt, pillAt: PILL_STEPS.includes(raw.pillAt) ? raw.pillAt : DEFAULTS.pillAt,
    stopWhenReady: flag(raw.stopWhenReady, DEFAULTS.stopWhenReady),
  };
}

export type Point = { x: number; y: number };
export type Mob = Point & { id: string; name?: string; map: string; alive: boolean; boss: boolean; spikes?: string; hidden?: boolean; tier?: Tier | '' };
/** How far the body of a larger monster reaches towards us, bodyOf() in monster-kinds.ts: the server measures to its edge. */
type BodyOf = (m: Mob) => number;
/** Where a monster lives, from the static data: the server sends only the monsters near the player. */
export type Camp = Point & { id: string; name?: string; map: string; boss: boolean; radius?: number };
export type Fighter = Point & { map: string; hp: number; maxHp: number; mp: number; weapon?: string; staffHealState?: string; power?: number; bonus?: number };
/** The skills of the weapon in hand, from autoSkills() in src/server/damage-rules.ts. */
type SkillInfo = Record<string, { mp: number; range: number; strike: (power: number, bonus: number) => number }>;
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
// Dynamic camps send individual slot ids, never a monster with the camp id.
export const atDynamicCamp = (camp: Camp, me: Point) => camp.radius !== undefined && gap(camp, me) <= CAMP_NEAR;

type DynamicCamp = Point & { id: string; map: string; radius: number; species?: readonly { tier?: string }[] };
export function huntSites(fixed: readonly Camp[], camps: readonly DynamicCamp[]): readonly Camp[] {
  return [...fixed, ...camps.map(c => ({ ...c, id: `camp:${c.id}`, boss: !!c.species?.length && c.species.every(s => s.tier === 'boss') }))];
}

/** The quest arrow uses the predicted position and the monsters in the player's view. */
export function guideTarget(pos: Point, map: string, monsters: ReadonlyMap<string, Mob>, sites: readonly Camp[], species?: string) {
  let best: Camp | undefined, dist = Infinity;
  const consider = (m: Camp) => {
    if (species && m.name !== species) return;
    const d = gap(m, pos);
    if (d < dist) { dist = d; best = m; }
  };
  monsters.forEach(m => { if (m.alive && m.map === map) consider(m); });
  if (!best) {
    // A species lesson keeps pointing at its spawn even while the whole group is respawning.
    const sent = species ? undefined : new Set([...monsters.keys()].map(fixedMonsterId));
    for (const m of sites) {
      if (m.map === map && !sent?.has(m.id) && !atDynamicCamp(m, pos)) consider(m);
    }
  }
  return best ? { mob: best, dist } : null;
}

const nearest = <T extends Point>(list: T[], to: Point, body: (x: T) => number = () => 0): T | undefined => {
  let found: T | undefined, best = Infinity;
  for (const x of list) { const d = gap(x, to) - body(x); if (d < best) { best = d; found = x; } }
  return found;
};

// Only enterDungeon creates these monsters. Tower floors and trials share the map prefix.
const dungeonGuard = (m: Mob) => m.boss && m.map.startsWith('bicanh:') && m.id.startsWith('dungeon-');

/** Nearest valid monster. Area splash is extra and decided by the server; this never aims at a second target, and never opens a world-boss or event fight.
 *  A hidden one only when nothing else is left: nobody can strike it, but it comes out for whoever walks up to its mark. */
export function chooseTarget(me: Fighter, mobs: Mob[], anchor: Point, s: Settings, bodyOf?: BodyOf): Mob | undefined {
  const fit = mobs.filter(m => m.alive && sameChannel(m, me) && (dungeonGuard(m)
    || ((s.boss || !m.boss) && (s.scope === 'map' || gap(m, anchor) <= SPOT_RADIUS))));
  return nearest(fit.filter(m => !m.hidden), me, bodyOf) ?? nearest(fit, me);
}

/** The strongest allowed skill that is ready, affordable and in reach; the plain attack otherwise. Undefined when nothing may be sent now. */
export function chooseSkill(me: Fighter, dist: number, s: Settings, ready: (skill: string) => boolean, info: SkillInfo): string | undefined {
  const usable = (skill: string) => ready(skill) && dist <= info[skill].range;
  const spare = s.healAt ? me.mp - info.e.mp : me.mp; // the next heal must stay affordable
  const strike = (k: string) => info[k].strike(me.power ?? 0, me.bonus ?? 0);
  return [...s.skills].sort((a, b) => strike(b) - strike(a)).find(k => !(k === 'r' && me.weapon === 'Trượng') && usable(k) && spare >= info[k].mp) ?? (usable('normal') ? 'normal' : undefined);
}

/** A pill fills everything, so it is for emergencies and goes first; `e` covers the rest. */
export function chooseHeal(me: Fighter, pills: number | undefined, s: Settings, ready: (skill: string) => boolean, info: SkillInfo): 'pill' | 'no-pill' | 'e' | undefined {
  const percent = me.maxHp ? me.hp / me.maxHp * 100 : 100;
  const wantsPill = percent < s.pillAt;
  if (wantsPill && pills && ready('pill')) return 'pill';
  if (percent < s.healAt && me.mp >= info.e.mp && ready('e')) return 'e';
  return wantsPill && pills === 0 ? 'no-pill' : undefined;
}

export type StopReason = 'down' | 'ready';
export const STOP_TEXT: Record<StopReason, string> = { down: 'bạn bị trọng thương', ready: 'đã đủ tu vi độ kiếp' };
export function stopReason(hp: number, tribulationReady: boolean, s: Settings): StopReason | undefined {
  return hp <= 0 ? 'down' : s.stopWhenReady && tribulationReady ? 'ready' : undefined;
}

export type View = { me: Fighter; mobs: Mob[]; pills?: number; now: number; steering: boolean;
  /** Every camp of the world. Without it the run knows only the monsters it is sent. */
  camps?: readonly Camp[];
  /** Same selection as the room. Solo simulations only need the caster. */
  staffTargets?: () => { hp: number; maxHp: number }[];
  /** Where to head to get to a point, when water lies in between. Straight on without it. */
  headFor?: (to: Point) => Point; bodyOf?: BodyOf };
export type Step = { dx: number; dy: number; action?: string; noPill?: boolean; note: string };

/** One run, from switching on to switching off: where it began, what it earned, what is cooling down. */
export class AutoFarm {
  kills = 0; stones = 0; cultivation = 0;
  private anchor: Point; private map: string; private readyAt = new Map<string, number>(); private nextAt = 0; private warned = false;
  private heading?: string; // the far camp being walked to
  private searched = new Set<string>();
  private retryAt?: number;
  readonly startedAt: number; private info: SkillInfo; private cooldown: Record<string, number>; // spelled out: node runs this file as is, without parameter properties
  constructor(me: Fighter, startedAt: number, info: SkillInfo, cooldown: Record<string, number>) { this.startedAt = startedAt; this.info = info; this.cooldown = cooldown; this.anchor = { x: me.x, y: me.y }; this.map = me.map; }

  /** A skill was sent or confirmed by the server: leave it alone until its cooldown is over. */
  used(skill: string, now: number) { this.readyAt.set(skill, now + (this.cooldown[skill] ?? 5000) + 50); }
  /** The skills got other numbers, or the weapon changed. */
  learn(info: SkillInfo, cooldown: Record<string, number>) { this.info = info; this.cooldown = cooldown; }
  rejected(skill: string) { this.readyAt.delete(skill); }
  /** The server brought the end of these cooldowns closer. */
  cut(skills: string[], ms: number) { for (const k of skills) { const at = this.readyAt.get(k); if (at !== undefined) this.readyAt.set(k, at - ms); } }
  gain(m: { kill?: boolean; stones: number; cultivation: number }) { if (m.kill) this.kills++; this.stones += m.stones; this.cultivation += m.cultivation; }
  perHour(now: number) { const ms = now - this.startedAt; return ms < 1000 ? 0 : Math.round(this.cultivation * 3600_000 / ms); }

  step(v: View, s: Settings): Step {
    const { me, now } = v, still = { dx: 0, dy: 0 };
    if (me.map !== this.map) { this.searched.clear(); this.retryAt = this.heading = undefined; this.map = me.map; this.anchor = { x: me.x, y: me.y }; } // the player took a gate
    if (v.pills) this.warned = false;
    if (v.steering) return { ...still, note: 'Nhường bạn điều khiển' };
    const ready = (k: string) => now >= (this.readyAt.get(k) ?? 0);
    const act = (action: string) => { this.used(action, now); this.nextAt = now + ACTION_GAP_MS; return action; };
    let noPill = false;
    if (now >= this.nextAt) {
      const heal = chooseHeal(me, v.pills, s, ready, this.info);
      if (heal === 'pill') return { ...still, action: act(heal), note: 'Đang hồi khí huyết' };
      if (me.weapon === 'Trượng' && s.healAt && s.skills.includes('r') && ready('r') && me.mp >= this.info.r.mp) {
        const targets = v.staffTargets?.() ?? (me.staffHealState && me.staffHealState !== 'ready' ? [] : [me]);
        if (targets.some(p => p.hp > 0 && p.hp * 100 < s.healAt * p.maxHp))
          return { ...still, action: act('r'), note: 'Đang hồi máu cho tổ đội' };
      }
      if (heal === 'e') return { ...still, action: act(heal), note: 'Đang hồi khí huyết' };
      if (heal === 'no-pill' && !this.warned) noPill = this.warned = true;
    }
    const walk = (goal: Point) => { const to = v.headFor?.(goal) ?? goal, d = gap(to, me) || 1; return { dx: (to.x - me.x) / d, dy: (to.y - me.y) / d }; };
    const target = chooseTarget(me, v.mobs, this.anchor, s, v.bodyOf);
    if (!target) {
      const near = v.mobs.filter(m => sameChannel(m, me)), sent = new Set(near.map(m => fixedMonsterId(m.id)));
      // A monster we are not sent may be alive: go and look. One we are sent is dead here, so its camp is no reason to walk.
      const unseen = (v.camps ?? []).filter(c => c.map === me.map && !sent.has(c.id));
      // Remember an empty camp even after it leaves view. After exhausting the map,
      // give the last camp a full respawn interval before looking farther afield.
      if (this.retryAt !== undefined && now >= this.retryAt) {
        this.searched.clear();
        this.retryAt = undefined;
      }
      if (s.scope === 'map') for (const c of unseen) {
        if (atDynamicCamp(c, me)) this.searched.add(c.id);
      }
      const camps = s.scope === 'map' ? unseen.filter(c => (s.boss || !c.boss) && !this.searched.has(c.id)) : [];
      // Once chosen, a camp is walked to until it is sent: the cleared one left behind goes out of sight too and would call the hero back.
      const camp = camps.find(c => c.id === this.heading) ?? nearest(camps, me);
      this.heading = camp?.id;
      if (camp) return { ...(gap(camp, me) > CAMP_NEAR ? walk(camp) : still), noPill, note: 'Đang tới bãi quái' };
      if (this.searched.size) this.retryAt ??= now + 20_000;
      const here = [...near.filter(m => m.alive), ...unseen];
      const empty = !here.length && (!near.length || me.map.startsWith('bicanh:'));
      const note = here.length && here.every(m => m.boss) && !s.boss ? 'Chỉ có boss, bật Đánh boss để cày'
        : empty ? 'Nơi này không có quái' : 'Đang chờ quái';
      const home = s.scope === 'spot' && gap(me, this.anchor) > 20;
      return { ...(home ? walk(this.anchor) : still), noPill, note };
    }
    this.heading = undefined;
    this.searched.clear();
    this.retryAt = undefined;
    // The server strikes whatever stands nearest, not what we picked. While that is a boss we must not touch, step closer to the target instead.
    const dist = gap(target, me) - (v.bodyOf?.(target) ?? 0), struck = nearest(v.mobs.filter(m => m.alive && !m.hidden && sameChannel(m, me)), me, v.bodyOf);
    if (struck?.spikes) return { ...still, noPill, note: 'Chờ hết gai phản' };
    if (target.hidden) return { ...walk(target), noPill, note: 'Đang dò quái ẩn' };
    const blocked = !!struck?.boss && !s.boss && !dungeonGuard(struck);
    const move = dist > (blocked ? 16 : this.info.normal.range - STAND_MARGIN) ? walk(target) : still;
    const note = dungeonGuard(target) ? (move === still ? 'Đang đánh boss Bí cảnh' : 'Đang tới boss Bí cảnh') : 'Đang cày';
    if (blocked || move !== still || now < this.nextAt) return { ...move, noPill, note };
    const skill = chooseSkill(me, dist, s, ready, this.info);
    return { ...still, noPill, note, action: skill && act(skill) };
  }
}

// Positions here lag behind the server's, so the margins keep blows off the air and off the world boss.
const STRIKE_MARGIN = 30, WORLD_BOSS_MARGIN = 60;
/** `busy`: seated, talking or offline. `peaceful`: inside an NPC safe zone or auto-navigating to an NPC. `spared`: id of a monster only the player may strike first (the world boss). */
export type StrikeView = { me: Fighter; mobs: Mob[]; now: number; busy: boolean; peaceful?: boolean; spared?: string; approachingNpc?: boolean; bodyOf?: BodyOf; covered?: boolean };
/** The plain attack without a key: the player walks, this strikes whatever comes within reach. Never moves, heals or spends spirit power. */
export class AutoStrike {
  private attackers = new WeakMap<Mob, number>();
  struckBy(mob: Mob, until: number) { this.attackers.set(mob, until); }
  private nextAt = 0;
  /** Any skill was sent or confirmed, by hand as well. */
  used(now: number, cooldown?: number) { this.nextAt = now + (cooldown === undefined ? ACTION_GAP_MS : cooldown + 50); }
  /** Whether to send the plain attack now. The server strikes whatever stands nearest. */
  due({ me, mobs, now, busy, peaceful, spared, approachingNpc, bodyOf, covered }: StrikeView, reach: number): boolean {
    if (busy || peaceful || me.hp <= 0 || now < this.nextAt) return false;
    const here = mobs.filter(m => m.alive && !m.hidden && m.map === me.map && (!covered || (this.attackers.get(m) ?? 0) > now));
    const avoid = (m: Mob) => m.id === spared || (approachingNpc && m.boss);
    const target = nearest(here.filter(m => !avoid(m)), me, bodyOf);
    if (target?.spikes || !target || gap(target, me) - (bodyOf?.(target) ?? 0) > reach - STRIKE_MARGIN) return false;
    const boss = nearest(here.filter(avoid), me);
    return !boss || gap(boss, me) > gap(target, me) + WORLD_BOSS_MARGIN;
  }
}

const KEY = 'cuutieu-treo-may';
let current: Settings | undefined;
/** Cheap enough to ask every frame, so a change in the panel works at once. */
export const loadSettings = () => (current ??= readSettings(localStorage.getItem(KEY)));
export function saveSettings(s: Settings) { current = s; localStorage.setItem(KEY, JSON.stringify(s)); }

/** "4:05" or "1:02:09". */
export function clockText(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000)), two = (n: number) => String(n).padStart(2, '0');
  return t < 3600 ? `${Math.floor(t / 60)}:${two(t % 60)}` : `${Math.floor(t / 3600)}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}`;
}
