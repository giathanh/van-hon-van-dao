// Monster camps: a circle on the map with a few species, filled and emptied by how many people hunt there.
// Pure rules without the room, so test/monster-camps.test.ts runs them with its own clock and random numbers.
import { channelMonsterId, sameChannel } from './map-channels.js';
import { chaseSpeed, HOMING, MONSTER_SIGHT, MONSTER_STEP_MS } from './rules.js';
import { canStand, clearStep, headFor, type Point } from './terrain.js';
import { PORTALS, type MonsterCamp } from './world.js';

export const SPAWN_CLEARANCE = 96; // from a player
const MOB_GAP = 48; // between monsters of one camp: seven of them must still fit into a small one
const OUT_OF_VIEW = 1200; // half of the widest view, so nobody watches a surplus monster vanish
const DETOUR = 600; // longest way round an obstacle that a monster takes, in px
const SEARCHES = 4; // ways round looked up in one pass; the other blocked monsters wait for the next pass
const GIVE_UP_MS = 5_000; // back from a chase, a monster only goes for people it can walk straight to
const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const campRespawnMs = (hunters: number) => Math.max(8_000, 20_000 - 3_000 * hunters);
export const campPopulation = (camp: MonsterCamp, hunters: number) => Math.min(camp.count, 3 + hunters);

type Actor = Point & { map: string; channel?: number };
type Mob = Actor & { id: string; hp: number; maxHp: number; alive: boolean; clearControl?(): void; returning?: boolean };
type Slot<M extends Mob> = {
  camp: MonsterCamp; channel?: number; id: string; index: number; mob?: M; diedAt?: number;
  /** The way back: its resting place first, then the corners it went round. Each point sees the one before it, the monster sees the last. */
  trail: Point[];
  aim?: Point; // next corner on the way round to its prey
  restUntil: number; detourAt: number;
};
type Spawn = Actor & { id: string; name: string; level: number; maxHp: number; hp: number };
type Hunter<P> = { id: string; player: P };

const nearGate = (map: string, p: Point) => PORTALS.some(g => (g.to === map && squared({ x: g.tx, y: g.ty }, p) < MONSTER_SIGHT ** 2)
  || (g.map === map && squared(g, p) < MONSTER_SIGHT ** 2));

function spawnPoint(camp: MonsterCamp & { channel?: number }, players: Actor[], mobs: Actor[], npcs: Actor[], random: () => number) {
  const crowded = (others: Actor[], p: Point, gap: number) => others.some(a => sameChannel(a, camp) && squared(a, p) < gap ** 2);
  for (let i = 0; i < 24; i++) {
    const angle = random() * Math.PI * 2, distance = Math.sqrt(random()) * camp.radius;
    const p = { x: camp.x + distance * Math.cos(angle), y: camp.y + distance * Math.sin(angle) };
    if (canStand(camp.map, p) && !crowded(players, p, SPAWN_CLEARANCE) && !crowded(mobs, p, MOB_GAP)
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
    for (const camp of camps) this.add(camp, camp.channel, 0);
  }
  /** Another channel of the map has camps of its own. The next populate() fills them. */
  open(camps: readonly MonsterCamp[], channel: number, opening: number) { for (const camp of camps) this.add(camp, channel, opening); }
  /** The channel closed: its monsters go with the room's. */
  close(map: string, channel: number) {
    this.groups = this.groups.filter(([slot]) => slot.camp.map !== map || slot.channel !== channel);
    for (const [id, slot] of this.slots) if (slot.camp.map === map && slot.channel === channel) this.slots.delete(id);
  }
  private add(camp: MonsterCamp, channel: number | undefined, opening: number) {
    this.groups.push(Array.from({ length: camp.count }, (_, index) => {
      const id = channelMonsterId(`camp:${camp.id}:${index}`, channel ?? 1, opening);
      if (this.slots.has(id)) throw new Error(`Duplicate camp: ${camp.id}`);
      const slot: Slot<M> = { camp, channel, id, index, trail: [], restUntil: 0, detourAt: 0 };
      this.slots.set(id, slot);
      return slot;
    }));
  }
  has(id: string) { return this.slots.has(id); }
  /** Starts the respawn time. False for a monster of no camp. */
  killed(id: string, now: number) {
    const slot = this.slots.get(id);
    if (!slot) return false;
    slot.diedAt = now;
    return true;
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
        const { id, mob, index, diedAt } = slot;
        if (index >= count) {
          // A quiet camp gives up what it has too many of, but never a monster that fights, is hurt or is on somebody's screen.
          if (surplus > 0 && mob?.alive && !mob.returning && mob.hp === mob.maxHp
            && !players.some(p => sameChannel(p, mob) && squared(p, mob) < OUT_OF_VIEW ** 2)) {
            mob.clearControl?.(); mob.alive = false; slot.diedAt = now; surplus--;
          }
          continue;
        }
        if (mob?.alive || (diedAt !== undefined && now - diedAt < campRespawnMs(nearby))) continue;
        const point = spawnPoint(ground, players, alive, residents, this.random);
        if (!point) continue;
        const species = camp.species[index % camp.species.length];
        if (!mob) slot.mob = create({ ...point, id, map: camp.map, channel, name: species.name, level: species.level, hp: species.maxHp, maxHp: species.maxHp });
        else { mob.clearControl?.(); Object.assign(mob, point, { hp: mob.maxHp, alive: true, returning: false }); }
        slot.trail = [point]; slot.aim = undefined; slot.diedAt = undefined;
        slot.restUntil = now + this.random() * 3000; slot.detourAt = 0;
        alive.push(slot.mob!);
      }
    }
  }

  /** One step of every monster. `reset` forgets the damage of one that is home again, `shoot` runs when its prey is in sight but out of reach. */
  move<P extends Actor>(now: number, hunters: Hunter<P>[], melee: number, leash: number,
    reset: (m: M) => void, shoot: (m: M, id: string, p: P) => void, factor: (m: M) => number = () => 1) {
    const byMap = new Map<string, (Hunter<P> & Point)[]>();
    for (const { id, player } of hunters) {
      const list = byMap.get(player.map), hunter = { id, player, x: player.x, y: player.y };
      if (list) list.push(hunter); else byMap.set(player.map, [hunter]);
    }
    let searches = SEARCHES;
    for (const slot of this.slots.values()) {
      const { mob: m, trail, camp } = slot;
      if (!m?.alive) continue;
      let step = chaseSpeed(m.map, false) * MONSTER_STEP_MS / 1000;
      if (squared(trail[0], m) > leash ** 2) m.returning = true;
      if (m.returning) {
        slot.aim = undefined;
        const back = trail[trail.length - 1], left = Math.sqrt(squared(back, m)), by = step * HOMING;
        if (left > by) { m.x += (back.x - m.x) / left * by; m.y += (back.y - m.y) / left * by; continue; }
        m.x = back.x; m.y = back.y;
        if (trail.length > 1) { trail.pop(); continue; }
        m.returning = false; m.hp = m.maxHp; reset(m);
        slot.restUntil = now + 1500; slot.detourAt = now + GIVE_UP_MS;
        continue;
      }

      step *= factor(m);
      if (!step) continue;
      const at = { x: m.x, y: m.y };
      let prey: Hunter<P> & Point | undefined, best = MONSTER_SIGHT ** 2;
      for (const h of byMap.get(m.map) ?? []) {
        if (!sameChannel(m, h.player)) continue;
        const distance = squared(at, h);
        if (distance < best && (now >= slot.detourAt || clearStep(m.map, at, h))) { best = distance; prey = h; }
      }
      if (!prey) {
        if (trail.length > 1 || at.x !== trail[0].x || at.y !== trail[0].y || m.hp < m.maxHp) { m.returning = true; continue; }
        if (now < slot.restUntil) continue;
        slot.restUntil = now + 2500 + this.random() * 2500;
        const angle = this.random() * Math.PI * 2, to = { x: at.x + step * Math.cos(angle), y: at.y + step * Math.sin(angle) };
        if (squared(to, camp) > camp.radius ** 2 || nearGate(m.map, to) || !clearStep(m.map, at, to)) continue;
        m.x = to.x; m.y = to.y; slot.trail = [to]; // it rests here now
        continue;
      }

      const free = clearStep(m.map, at, prey);
      if (free) {
        slot.aim = undefined;
        if (best <= melee ** 2) continue;
      } else {
        if (slot.aim && squared(at, slot.aim) < 1) slot.aim = undefined;
        if (!slot.aim) {
          if (!searches) continue;
          searches--;
          slot.aim = headFor(m.map, at, prey, DETOUR);
        }
      }
      const reach = free ? Math.min(step, Math.sqrt(best) - melee + 8) : step; // a little inside, so the blow lands
      if (!advance(m, slot.aim ?? prey, reach)) { m.returning = true; continue; }
      // Remember a corner only while no earlier point is in sight. Running in circles therefore never makes the way back longer.
      const seen = trail.findIndex(p => clearStep(m.map, m, p));
      if (seen < 0) trail.push(at); else trail.length = seen + 1;
      if (free) shoot(m, prey.id, prey.player);
    }
  }
}
