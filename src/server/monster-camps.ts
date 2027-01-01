import { defendedHp } from './defense-rules.js';
// Monster camps: a circle on the map with a few species, filled and emptied by how many people hunt there.
// Pure rules without the room, so test/monster-camps.test.ts runs them with its own clock and random numbers.
import { GRUDGE_MS, TIERS, bodyOf, kindHp, roleRules, sizeOf, stanceOf, tierOf, turnTo, type Kind } from './monster-kinds.js';
import { channelMonsterId, sameChannel } from './map-channels.js';
import { chaseSpeed, HOMING, MONSTER_SIGHT, MONSTER_STEP_MS } from './rules.js';
import { canStand, clearStep, headFor, type Point } from './terrain.js';
import { PORTALS, type CampSpecies, type MonsterCamp } from './world.js';

export const SPAWN_CLEARANCE = 96; // from a player
const MOB_GAP = 48; // between monsters of one camp: seven of them must still fit into a small one
const OUT_OF_VIEW = 1200; // half of the widest view, so nobody watches a surplus monster vanish
const DETOUR = 600; // longest way round an obstacle that a monster takes, in px
const SEARCHES = 4; // ways round looked up in one pass; the other blocked monsters wait for the next pass
const STEP_BACK = 140; // how far outside its camp a monster that keeps its distance backs off
const GIVE_UP_MS = 5_000; // back from a chase, a monster only goes for people it can walk straight to
const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const campRespawnMs = (hunters: number) => Math.max(8_000, 20_000 - 3_000 * hunters);
export const campPopulation = (camp: MonsterCamp, hunters: number) => Math.min(camp.count, 3 + hunters);

type Actor = Point & { map: string; channel?: number };
type Mob = Actor & Kind & {
  id: string; hp: number; maxHp: number; alive: boolean; clearControl?(): void; returning?: boolean;
  hidden?: boolean; // a lurker that nobody came near to yet: it cannot be struck
  facing?: number; // degrees, kept for those with a soft back only
  /** Forgets everything of the last fight: it came back to life or is home again. */
  resetFight?(): void;
  fight?: { blowAt: number; shotAt: number; mendAt: number; mendedUntil: number };
};
type Slot<M extends Mob> = {
  camp: MonsterCamp; channel?: number; species: CampSpecies; group: Slot<M>[]; id: string; index: number; mob?: M; diedAt?: number;
  /** The way back: its resting place first, then the corners it went round. Each point sees the one before it, the monster sees the last. */
  trail: Point[];
  aim?: Point; // next corner on the way round to its prey
  restUntil: number; detourAt: number;
  wakeAt?: number; // a lurker that was just found moves from then on
  grudge?: { id: string; until: number }; // who struck it, or one of its pack
};
type Spawn = Actor & Required<Kind> & { id: string; name: string; level: number; maxHp: number; hp: number; boss: boolean };
type Hunter<P> = { id: string; player: P };

const nearGate = (map: string, p: Point) => PORTALS.some(g => (g.to === map && squared({ x: g.tx, y: g.ty }, p) < MONSTER_SIGHT ** 2)
  || (g.map === map && squared(g, p) < MONSTER_SIGHT ** 2));

function spawnPoint(camp: MonsterCamp & { channel?: number }, players: Actor[], mobs: Actor[], npcs: Actor[], random: () => number, gap: number) {
  const crowded = (others: Actor[], p: Point, gap: number) => others.some(a => sameChannel(a, camp) && squared(a, p) < gap ** 2);
  for (let i = 0; i < 24; i++) {
    const angle = random() * Math.PI * 2, distance = Math.sqrt(random()) * camp.radius;
    const p = { x: camp.x + distance * Math.cos(angle), y: camp.y + distance * Math.sin(angle) };
    if (canStand(camp.map, p) && !crowded(players, p, SPAWN_CLEARANCE) && !crowded(mobs, p, gap)
      && !crowded(npcs, p, MONSTER_SIGHT) && !nearGate(camp.map, p)) return p;
  }
}

/** One step towards `to`, or slanted past the corner of a cell. Always ends closer, so nobody trembles in place. */
const turns = [0, 30, -30, 60, -60, 80, -80].map(deg => [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)]);
function advance(m: Mob, to: Point, reach: number) {
  const distance = Math.sqrt(squared(m, to));
  if (!distance) return false;
  const scale = Math.min(distance, reach) / distance, dx = (to.x - m.x) * scale, dy = (to.y - m.y) * scale;
  for (const [cos, sin] of turns) {
    const next = { x: m.x + dx * cos - dy * sin, y: m.y + dy * cos + dx * sin };
    if (squared(next, to) >= distance ** 2 || !clearStep(m.map, m, next)) continue;
    m.x = next.x; m.y = next.y;
    return true;
  }
  return false;
}

/** Keep the same room object and id through death, respawn and changes of population. */
export class MonsterCamps<M extends Mob> {
  private groups: Slot<M>[][] = [];
  private slots = new Map<string, Slot<M>>();
  private random: () => number;
  constructor(camps: readonly (MonsterCamp & { channel?: number })[], random = Math.random) {
    this.random = random;
    for (const camp of camps) this.add(camp, camp.channel);
  }
  get size() { return this.groups.length; }
  /** Another channel of the map has camps of its own. The next populate() fills them. */
  open(camps: readonly MonsterCamp[], channel: number, opening: number) { for (const camp of camps) this.add(camp, channel, opening); }
  /** The channel closed: its monsters go with the room's. */
  close(map: string, channel: number) {
    this.groups = this.groups.filter(([slot]) => slot.camp.map !== map || slot.channel !== channel);
    for (const [id, slot] of this.slots) if (slot.camp.map === map && slot.channel === channel) this.slots.delete(id);
  }
  add(camp: MonsterCamp, channel?: number, opening = 0) {
    const group: Slot<M>[] = []; // one camp in one channel: packs and healers look no further
    for (let index = 0; index < camp.count; index++) {
      const id = channelMonsterId(`camp:${camp.id}:${index}`, channel ?? 1, opening);
      if (this.slots.has(id)) throw new Error(`Duplicate camp: ${camp.id}`);
      const slot: Slot<M> = { camp, channel, species: camp.species[index % camp.species.length], group, id, index, trail: [], restUntil: 0, detourAt: 0 };
      this.slots.set(id, slot); group.push(slot);
    }
    this.groups.push(group);
  }
  /** Gives up a camp in every channel and returns what lived there, which the caller takes off the map. */
  remove(campId: string): M[] {
    const gone = this.groups.filter(g => g[0].camp.id === campId).flat();
    this.groups = this.groups.filter(g => g[0].camp.id !== campId);
    for (const { id } of gone) this.slots.delete(id);
    return gone.flatMap(s => s.mob ? [s.mob] : []);
  }
  has(id: string) { return this.slots.has(id); }
  /** The camp this monster belongs to, for a pull that must stay inside it. */
  campOf(id: string) { return this.slots.get(id)?.camp; }
  /** Starts the respawn time. False for a monster of no camp. */
  killed(id: string, now: number) {
    const slot = this.slots.get(id);
    if (!slot) return false;
    slot.diedAt = now;
    return true;
  }
  /** Somebody struck this monster. It goes for them even from out of its sight, and so does the pack around it. */
  struck(id: string, attackerId: string, now: number) {
    const slot = this.slots.get(id), m = slot?.mob; if (!slot || !m) return;
    const { pack } = roleRules(m), grudge = { id: attackerId, until: now + GRUDGE_MS };
    slot.grudge = grudge;
    if (pack) for (const other of slot.group) {
      if (other.mob?.alive && !other.mob.returning && roleRules(other.mob).pack && squared(other.mob, m) < pack ** 2) other.grudge = grudge;
    }
  }
  private freshen(slot: Slot<M>, mob: M) {
    mob.resetFight?.();
    if (roleRules(mob).ambush) mob.hidden = true;
    slot.grudge = undefined;
  }
  /** A support monster that fights heals the neighbour that needs it most. Never up to the last point: that would wipe the record of who struck it. */
  private mend({ mob: m, group }: Slot<M>, now: number, mended: (healer: M, target: M, amount: number) => void) {
    const { mend } = roleRules(m!), fight = m!.fight;
    if (!mend || !fight || now < fight.mendAt) return;
    let target: M | undefined, least = mend.below / 100;
    for (const { mob } of group) {
      if (!mob?.alive || mob === m || mob.returning || mob.hidden || now < (mob.fight?.mendedUntil ?? 0) || squared(mob, m!) > mend.range ** 2) continue;
      if (mob.hp / mob.maxHp < least) { least = mob.hp / mob.maxHp; target = mob; }
    }
    if (!target) return;
    const amount = Math.min(Math.round(m!.maxHp * mend.pct / 100), target.maxHp - 1 - target.hp);
    if (amount <= 0) return;
    fight.mendAt = now + mend.everyMs;
    if (target.fight) target.fight.mendedUntil = now + mend.everyMs;
    target.hp += amount;
    mended(m!, target, amount);
  }

  /** `players` is everybody, whom monsters must not appear on; `hunters` are those who make a camp busy. */
  populate(now: number, players: Actor[], hunters: Actor[], npcs: Iterable<Actor>, create: (spawn: Spawn) => M) {
    const residents = [...npcs];
    for (const group of this.groups) {
      const { camp, channel } = group[0], ground = { ...camp, channel };
      const nearby = hunters.filter(p => sameChannel(p, ground) && squared(camp, p) <= (camp.radius + MONSTER_SIGHT) ** 2).length;
      const count = campPopulation(camp, nearby);
      const alive = group.flatMap(s => s.mob?.alive ? [s.mob] : []);
      let surplus = alive.length - count;
      for (const slot of group) {
        const { id, mob, index, diedAt, species } = slot, tier = tierOf(species);
        if (index >= count) {
          // A quiet camp gives up what it has too many of, but never a monster that fights, is hurt or is on somebody's screen.
          if (surplus > 0 && mob?.alive && !mob.returning && mob.hp === mob.maxHp
            && !players.some(p => sameChannel(p, mob) && squared(p, mob) < OUT_OF_VIEW ** 2)) {
            mob.clearControl?.(); mob.alive = false; slot.diedAt = now; surplus--;
          }
          continue;
        }
        if (mob?.alive || (diedAt !== undefined && now - diedAt < (TIERS[tier].respawnMs ?? campRespawnMs(nearby)))) continue;
        const point = spawnPoint(ground, players, alive, residents, this.random, MOB_GAP * sizeOf(species));
        if (!point) continue;
        const hp = defendedHp(kindHp(species), { ...species, boss: tier === 'boss' });
        if (!mob) slot.mob = create({ ...point, id, map: camp.map, channel, name: species.name, level: species.level, hp, maxHp: hp, tier: species.tier ?? '', role: species.role ?? '', boss: tier === 'boss' });
        else { mob.clearControl?.(); Object.assign(mob, point, { hp: mob.maxHp, alive: true, returning: false }); }
        this.freshen(slot, slot.mob!);
        slot.trail = [point]; slot.aim = undefined; slot.diedAt = undefined;
        slot.restUntil = now + this.random() * 3000; slot.detourAt = 0;
        alive.push(slot.mob!);
      }
    }
  }

  /** One step of every monster. `reset` forgets the damage of one that is home again, `shoot` runs when its prey is in sight but out of reach,
   *  or in range of one that always shoots. `mended` tells of a healing that has just happened. */
  move<P extends Actor>(now: number, hunters: Hunter<P>[], melee: number, leash: number,
    reset: (m: M) => void, shoot: (m: M, id: string, p: P) => void, factor: (m: M) => number = () => 1,
    mended: (healer: M, target: M, amount: number) => void = () => {}) {
    const byMap = new Map<string, (Hunter<P> & Point)[]>();
    for (const { id, player } of hunters) {
      const list = byMap.get(player.map), hunter = { id, player, x: player.x, y: player.y };
      if (list) list.push(hunter); else byMap.set(player.map, [hunter]);
    }
    let searches = SEARCHES;
    for (const slot of this.slots.values()) {
      const { mob: m, trail, camp } = slot;
      if (!m?.alive) continue;
      const role = roleRules(m);
      let step = chaseSpeed(m.map, tierOf(m) === 'boss') * role.speed * MONSTER_STEP_MS / 1000;
      if (squared(trail[0], m) > leash ** 2) m.returning = true;
      if (m.returning) {
        slot.aim = undefined;
        const back = trail[trail.length - 1], left = Math.sqrt(squared(back, m)), by = step * HOMING;
        if (left > by) { m.x += (back.x - m.x) / left * by; m.y += (back.y - m.y) / left * by; continue; }
        m.x = back.x; m.y = back.y;
        if (trail.length > 1) { trail.pop(); continue; }
        m.returning = false; m.hp = m.maxHp; reset(m); this.freshen(slot, m);
        slot.restUntil = now + 1500; slot.detourAt = now + GIVE_UP_MS;
        continue;
      }

      if (m.hidden) { // it lies still, and comes out for whoever steps next to its mark
        const { range, wakeMs } = role.ambush!;
        if (!(byMap.get(m.map) ?? []).some(h => sameChannel(m, h.player) && squared(m, h) < range ** 2 && clearStep(m.map, m, h))) continue;
        m.hidden = false; slot.wakeAt = now + wakeMs;
        if (m.fight) m.fight.blowAt = slot.wakeAt;
      }
      if (now < (slot.wakeAt ?? 0)) continue;
      step *= factor(m);
      if (!step) continue;
      const at = { x: m.x, y: m.y };
      let prey: Hunter<P> & Point | undefined, best = (role.sight ?? MONSTER_SIGHT) ** 2;
      for (const h of byMap.get(m.map) ?? []) {
        if (!sameChannel(m, h.player)) continue;
        const distance = squared(at, h);
        if (distance < best && (now >= slot.detourAt || clearStep(m.map, at, h))) { best = distance; prey = h; }
      }
      const grudge = prey ? undefined : slot.grudge;
      if (grudge && now < grudge.until) {
        prey = byMap.get(m.map)?.find(h => h.id === grudge.id && sameChannel(m, h.player));
        if (prey && (best = squared(at, prey)) > leash ** 2) prey = undefined;
      }
      if (!prey) {
        if (role.ambush || trail.length > 1 || at.x !== trail[0].x || at.y !== trail[0].y || m.hp < m.maxHp) { m.returning = true; continue; }
        if (now < slot.restUntil) continue;
        slot.restUntil = now + 2500 + this.random() * 2500;
        const angle = this.random() * Math.PI * 2, to = { x: at.x + step * Math.cos(angle), y: at.y + step * Math.sin(angle) };
        if (squared(to, camp) > camp.radius ** 2 || nearGate(m.map, to) || !clearStep(m.map, at, to)) continue;
        m.x = to.x; m.y = to.y; slot.trail = [to]; // it rests here now
        continue;
      }

      if (role.turnDeg) m.facing = turnTo(m.facing ?? 0, at, prey, role.turnDeg);
      if (role.mend) this.mend(slot, now, mended);
      const free = clearStep(m.map, at, prey), distance = Math.sqrt(best), near = melee + bodyOf(m), stance = free ? stanceOf(m, distance, near) : 'close';
      const { id, player } = prey, fire = () => { if (free && (!role.shot || distance <= role.shot.range)) shoot(m, id, player); };
      if (free) {
        slot.aim = undefined;
        if (stance === 'hold') { if (role.shot) fire(); continue; }
      } else {
        if (slot.aim && squared(at, slot.aim) < 1) slot.aim = undefined;
        if (!slot.aim) {
          if (!searches) continue;
          searches--;
          slot.aim = headFor(m.map, at, prey, DETOUR);
        }
      }
      if (stance === 'back') {
        // Away from its prey, but never out of its ground: with its back to the edge it stands and fights.
        const to = { x: at.x + (at.x - prey.x) / (distance || 1) * step, y: at.y + (at.y - prey.y) / (distance || 1) * step };
        if (squared(to, camp) > (camp.radius + STEP_BACK) ** 2 || !advance(m, to, step)) { if (role.shot) fire(); continue; }
      } else {
        const stop = role.keep?.[1] ?? near;
        if (role.rush && distance > near + 24) step *= role.rush;
        const reach = free ? Math.min(step, distance - stop + 8) : step; // a little inside, so the blow lands
        if (!advance(m, slot.aim ?? prey, reach)) { m.returning = true; continue; }
      }
      // Remember a corner only while no earlier point is in sight. Running in circles therefore never makes the way back longer.
      const seen = trail.findIndex(p => clearStep(m.map, m, p));
      if (seen < 0) trail.push(at); else trail.length = seen + 1;
      fire();
    }
  }
}
