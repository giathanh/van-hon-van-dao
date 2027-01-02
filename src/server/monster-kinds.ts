// Tiers and roles of monsters: how large, how tough, what they do and what they pay. Pure rules shared by the room, the client and the simulations.
// A species declares both in its camp (MONSTER_CAMPS in world.ts). A monster that declares neither keeps an empty tier and role and is exactly
// what it was before: an ordinary monster or a boss that walks up and strikes on every tick. All numbers below are provisional, change them here only.

export type Tier = 'normal' | 'elite' | 'chieftain' | 'boss';
export type Role = 'swarm' | 'melee' | 'ranged' | 'armoured' | 'support' | 'lurker';
/** What a monster or a species says about itself. '' or nothing: not declared. */
export type Kind = { tier?: Tier | ''; role?: Role | '' };
type Spot = { x: number; y: number };

export type TierRules = {
  name: string;
  size: number; // times an ordinary monster, for the picture, the place it takes and how far off it is struck
  hp: number; hit: number; // times the species
  respawnMs?: number; // undefined: as its camp, see campRespawnMs()
};
export const TIERS: Record<Tier, TierRules> = {
  normal: { name: 'Thường', size: 1, hp: 1, hit: 1 },
  elite: { name: 'Tinh anh', size: 1.3, hp: 3, hit: 1.25, respawnMs: 60_000 },
  chieftain: { name: 'Đầu lĩnh', size: 1.7, hp: 10, hit: 1.5, respawnMs: 5 * 60_000 },
  boss: { name: 'Boss', size: 2.3, hp: 25, hit: 2, respawnMs: 30 * 60_000 },
};

export type RoleRules = {
  name: string;
  hp: number; hit: number; speed: number; // times the species
  find: number; // times the effort of getting to an ordinary monster: a pack comes to the player by itself
  sight?: number; // how far it spots a player, MONSTER_SIGHT when undefined
  blowMs?: number; // time between two blows, every tick of the room when undefined
  rush?: number; // times its speed on the way to its prey
  pack?: number; // one of them is struck: everyone of the camp within this distance goes for the attacker
  keep?: readonly [near: number, far: number]; // steps back when closer, comes up when farther
  shot?: { range: number; everyMs: number };
  rear?: number; // times the damage of a strike from behind
  turnDeg?: number; // how far it turns on one step: slow enough to get round it
  mend?: { range: number; everyMs: number; pct: number; below: number }; // gives `pct` percent of its own health to a neighbour that has less than `below` percent
  ambush?: { range: number; wakeMs: number }; // hidden until somebody is this close, then this long before its first step or blow
};
export const ROLES: Record<Role, RoleRules> = {
  swarm: { name: 'Bầy đàn', hp: 0.5, hit: 0.6, speed: 1.15, find: 0.5, sight: 170, pack: 340 },
  melee: { name: 'Cận chiến', hp: 1, hit: 1.9, speed: 1, find: 1, blowMs: 2200, rush: 1.5 },
  ranged: { name: 'Bắn xa', hp: 0.8, hit: 0.9, speed: 0.9, find: 1, keep: [150, 240], shot: { range: 280, everyMs: 2400 } },
  armoured: { name: 'Giáp dày', hp: 2, hit: 1.1, speed: 0.65, find: 1, rear: 1.5, turnDeg: 18 },
  support: { name: 'Hỗ trợ', hp: 0.8, hit: 0.6, speed: 0.9, find: 1, keep: [130, 250], mend: { range: 240, everyMs: 4000, pct: 20, below: 80 } },
  lurker: { name: 'Rình', hp: 0.8, hit: 1.3, speed: 1.25, find: 1, ambush: { range: 150, wakeMs: 700 } },
};
const PLAIN: RoleRules = { name: 'Cận chiến', hp: 1, hit: 1, speed: 1, find: 1 };
/** The red circle of a chieftain. On foot (240 px a second) two seconds are three times what it takes to walk out of its middle. */
export const CHIEFTAIN_SLAM = { radius: 160, warningMs: 2000, everyMs: 10_000, triggerRange: 280, hits: 2 };
/** How long a struck monster goes for its attacker although it does not see them. */
export const GRUDGE_MS = 8_000;

export const tierOf = (m: Kind & { boss?: boolean }): Tier => m.tier || (m.boss ? 'boss' : 'normal');
export const roleRules = (m: Kind): RoleRules => m.role ? ROLES[m.role] : PLAIN;
/** Declares its kind: everything else keeps the looks and the strength it always had. */
export const declared = (m: Kind) => !!(m.tier || m.role);
/** Size of a declared monster. An undeclared boss has no size here: the client draws it as before. */
export const sizeOf = (m: Kind) => m.tier ? TIERS[m.tier].size : 1;
/** How far its body reaches past that of an ordinary monster, in px: skills reach it from this much farther off, and so do its blows. */
export const bodyOf = (m: Kind) => Math.round((sizeOf(m) - 1) * 32);
/** Distance between a player and the edge of a monster, as far as skills and blows are concerned. */
export const reachTo = (from: Spot, m: Spot & Kind) => Math.hypot(m.x - from.x, m.y - from.y) - bodyOf(m);

/** Health of one monster of a species, whose own number is that of an ordinary one. */
export const kindHp = (species: Kind & { maxHp: number }) => Math.max(1, Math.round(species.maxHp * (species.tier ? TIERS[species.tier].hp : 1) * roleRules(species).hp));
/** Damage of one blow or shot, from what an ordinary monster of this level does. */
export const kindHit = (m: Kind, ordinary: number) => Math.max(1, Math.round(ordinary * (m.tier ? TIERS[m.tier].hit : 1) * roleRules(m).hit));

// Seconds of an ordinary kill: getting there, and striking. A fight that lasts longer pays for the time it takes and not for the health, or the big
// ones would be a short cut. The second number stays below the real time at the start of a realm, so a strong player gains nothing by hunting only them.
// design/mo-phong-roi-do.ts compares an hour of both.
const PAY_TIME = { find: 4, kill: 0.8 };
/** Reward in times that of an ordinary monster of the same level: stones, cultivation, drop chance and the share of a Thú Cốt. */
export function kindPay(m: Kind): number {
  if (!declared(m)) return 1;
  const role = roleRules(m), { find, kill } = PAY_TIME;
  const hp = (m.tier ? TIERS[m.tier].hp : 1) * role.hp / (role.rear ?? 1); // who knows how to fight it stands behind it
  return Math.round((role.find * find + hp * kill) / (find + kill) * 100) / 100;
}
/** In words: "tinh anh, giáp dày". */
export const kindText = (m: Kind) => [m.tier && m.tier !== 'normal' && TIERS[m.tier].name, m.role && ROLES[m.role].name].filter(Boolean).join(', ').toLowerCase();

/** What a monster with its prey in plain view does on this step. `melee` is where its blow lands. */
export function stanceOf(m: Kind, distance: number, melee: number): 'close' | 'hold' | 'back' {
  const { keep } = roleRules(m);
  if (!keep) return distance <= melee ? 'hold' : 'close';
  return distance < keep[0] ? 'back' : distance > keep[1] ? 'close' : 'hold';
}

const turnBetween = (from: number, to: number) => ((to - from) % 360 + 540) % 360 - 180;
const heading = (from: Spot, to: Spot) => Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
/** The new facing, in whole degrees from 0 (right) clockwise to 359, after turning towards `to` by at most `deg`. */
export function turnTo(facing: number, from: Spot, to: Spot, deg: number): number {
  const by = Math.max(-deg, Math.min(deg, turnBetween(facing, heading(from, to))));
  return (Math.round(facing + by) % 360 + 360) % 360;
}
const REAR_HALF_DEG = 60; // the back is a third of the circle
/** Times the damage of a strike from `from`: more than 1 only on the back of an armoured one. */
export function rearFactor(m: Spot & Kind & { facing: number }, from: Spot): number {
  const { rear } = roleRules(m);
  return rear && Math.abs(turnBetween(m.facing + 180, heading(m, from))) <= REAR_HALF_DEG ? rear : 1;
}

export const COUNTER_WINDOW_MS = 3500;

/** What a monster remembers of the fight it is in. Thrown away when it comes back to life and when it is home again, so a new state of a fight
 *  (shields, thorns) only needs a field here. */
export class Fight {
  readonly counterUntil = new WeakMap<object, number>();
  blowAt = 0; // earliest next blow
  shotAt = 0; // earliest next shot
  mendAt = 0; // support: earliest next healing
  mendedUntil = 0; // healed a moment ago: several healers do not add up
}
