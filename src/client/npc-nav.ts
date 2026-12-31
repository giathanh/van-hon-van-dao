// Auto-navigation to the next story NPC, across maps via portals.
// Pure on purpose (no Phaser, no DOM, no server imports): test/npc-nav.test.ts loads this file directly.

export type Point = { x: number; y: number };
export type PortalEdge = { id: string; map: string; x: number; y: number; to: string; tx: number; ty: number; label: string };
export type NpcRef = { id: string; name: string; map: string };
export type NpcPoint = NpcRef & Point;
export type StoryScene = { giver: string; where: string };

export interface NextNpcTarget {
  npcId: string;
  npcName: string;
  map: string;
  mapName: string;
  chapter: number;
  reach?: number;
}

/** Distance at which we stop walking and open dialogue (inside the 115px prompt range and server talk range). */
export const NPC_ARRIVE_DIST = 100;
/** Server position must catch up within this radius before opening dialogue so the server validates and protects cleanly. */
export const NPC_ARRIVE_SYNC_DIST = 150;
/** Cap waiting for server position sync so navigation never hangs if a wall clamps server movement. */
export const ARRIVE_SYNC_TIMEOUT_MS = 1200;
/** Re-issue a ground walk goal when a moving NPC drifts farther than this from the last target point. */
export const NPC_RETARGET_DIST = 24;
/** Delay before resending `travel` if the server has not yet switched `self.map`. */
export const PORTAL_RETRY_MS = 1200;
/** Give up on a stuck portal transition after this long so the hero is never trapped in nav mode. */
export const PORTAL_TIMEOUT_MS = 6000;

/** Max consecutive re-targets without getting closer before stopping as unreachable. */
export const MAX_NAV_STALLS = 5;

const bareMap = (map: string) => (map.startsWith('nongtrai:') ? 'nongtrai' : map);

/**
 * Resolves the next story NPC to walk toward.
 * - If the player is finishing a conversation with the current chapter's giver, or the current chapter is ready to claim,
 *   point to the next chapter's giver when one exists.
 * - Never point back at `currentNpcId`.
 */
export function nextNpcFor(input: {
  chapter: number;
  claimable?: boolean;
  currentNpcId?: string;
  scenes: readonly StoryScene[];
  npcs: readonly NpcRef[];
  mapNames?: Readonly<Record<string, string>>;
}): NextNpcTarget | undefined {
  const { chapter, claimable, currentNpcId, scenes, npcs, mapNames } = input;
  if (!Number.isFinite(chapter) || chapter < 1) return undefined;
  const curIdx = chapter - 1;
  const cur = scenes[curIdx];
  const next = scenes[curIdx + 1];
  const advance = !!next && ((cur?.giver && cur.giver === currentNpcId) || !!claimable);
  const chosenIdx = advance ? curIdx + 1 : curIdx;
  const scene = scenes[chosenIdx];
  if (!scene || scene.giver === currentNpcId) return undefined;
  const npc = npcs.find(n => n.id === scene.giver);
  if (!npc) return undefined;
  const mapName = (mapNames && Object.hasOwn(mapNames, npc.map) ? mapNames[npc.map] : undefined) ?? scene.where;
  return { npcId: npc.id, npcName: npc.name, map: npc.map, mapName, chapter: chosenIdx + 1 };
}

/**
 * Shortest sequence of portals from `fromMap` to `toMap` using BFS.
 * Returns `[]` when already on the same base map, or `null` when unreachable (e.g. secret realm / tower).
 */
export function findPortalRoute(fromMap: string, toMap: string, portals: readonly PortalEdge[]): PortalEdge[] | null {
  const start = bareMap(fromMap), goal = bareMap(toMap);
  if (start === goal) return [];
  const queue: string[] = [start];
  const visited = new Set<string>([start]);
  const prev = new Map<string, { from: string; edge: PortalEdge }>();
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const edge of portals) {
      if (edge.map !== cur || visited.has(edge.to)) continue;
      visited.add(edge.to);
      prev.set(edge.to, { from: cur, edge });
      if (edge.to === goal) {
        const route: PortalEdge[] = [];
        for (let node = goal; node !== start;) {
          const step = prev.get(node)!;
          route.push(step.edge);
          node = step.from;
        }
        return route.reverse();
      }
      queue.push(edge.to);
    }
  }
  return null;
}

export type NavStep =
  | { kind: 'idle' }
  | { kind: 'walk'; to: Point; retarget: boolean }
  | { kind: 'portal'; portal: PortalEdge }
  | { kind: 'wait' }
  | { kind: 'arrive'; npc: NpcPoint }
  | { kind: 'error'; reason: 'unreachable' | 'missing_npc' | 'portal_timeout' };

export class NpcNavigator {
  private target?: NextNpcTarget;
  private lastGoal?: Point;
  private waiting?: { toMap: string; firstSentAt: number; lastSentAt: number };
  private lastMap = '';
  private cachedRoute?: PortalEdge[];
  private bestDist = Infinity;
  private stalls = 0;
  private arriveWaitAt?: number;

  get active(): NextNpcTarget | undefined { return this.target; }

  /** True when the cached portal route needs to be computed for `map`. */
  needsPortals(map: string): boolean {
    if (!this.target) return false;
    const here = bareMap(map), goal = bareMap(this.target.map);
    if (here === goal) return false;
    return !this.cachedRoute || this.lastMap !== here;
  }

  start(target: NextNpcTarget, fromMap: string, portals: readonly PortalEdge[]): { ok: true } | { ok: false; reason: 'unreachable' } {
    const route = findPortalRoute(fromMap, target.map, portals);
    if (route === null) return { ok: false, reason: 'unreachable' };
    this.target = target;
    this.lastGoal = undefined;
    this.waiting = undefined;
    this.lastMap = bareMap(fromMap);
    this.cachedRoute = route;
    this.bestDist = Infinity;
    this.stalls = 0;
    this.arriveWaitAt = undefined;
    return { ok: true };
  }

  cancel() {
    this.target = undefined;
    this.lastGoal = undefined;
    this.waiting = undefined;
    this.lastMap = '';
    this.cachedRoute = undefined;
    this.bestDist = Infinity;
    this.stalls = 0;
    this.arriveWaitAt = undefined;
  }

  step(input: {
    map: string;
    pos: Point;
    serverPos?: Point;
    now: number;
    npcs: readonly NpcPoint[];
    portals: readonly PortalEdge[];
    canTakePortal: (portal: PortalEdge, who: Point) => boolean;
    hasWalkGoal?: boolean;
  }): NavStep {
    const target = this.target;
    if (!target) return { kind: 'idle' };

    const here = bareMap(input.map);
    if (here !== this.lastMap) {
      this.lastMap = here;
      this.lastGoal = undefined;
      this.cachedRoute = undefined;
      this.bestDist = Infinity;
      this.stalls = 0;
      this.arriveWaitAt = undefined;
      if (this.waiting?.toMap === here) this.waiting = undefined;
    }

    const goalMap = bareMap(target.map);
    if (here !== goalMap) {
      if (!this.cachedRoute) {
        const route = findPortalRoute(here, goalMap, input.portals);
        if (!route || route.length === 0) {
          this.cancel();
          return { kind: 'error', reason: 'unreachable' };
        }
        this.cachedRoute = route;
      }
      const portal = this.cachedRoute[0];
      if (!portal) {
        this.cancel();
        return { kind: 'error', reason: 'unreachable' };
      }
      if (input.canTakePortal(portal, input.pos)) {
        if (!this.waiting || this.waiting.toMap !== portal.to) {
          this.waiting = { toMap: portal.to, firstSentAt: input.now, lastSentAt: input.now };
          return { kind: 'portal', portal };
        }
        if (input.now - this.waiting.firstSentAt >= PORTAL_TIMEOUT_MS) {
          this.cancel();
          return { kind: 'error', reason: 'portal_timeout' };
        }
        if (input.now - this.waiting.lastSentAt >= PORTAL_RETRY_MS) {
          this.waiting.lastSentAt = input.now;
          return { kind: 'portal', portal };
        }
        return { kind: 'wait' };
      }
      return this.walkToward(portal, input.pos, input.hasWalkGoal);
    }

    const npc = input.npcs.find(n => n.id === target.npcId && bareMap(n.map) === goalMap);
    if (!npc) {
      this.cancel();
      return { kind: 'error', reason: 'missing_npc' };
    }
    if (Math.hypot(npc.x - input.pos.x, npc.y - input.pos.y) <= (target.reach ?? NPC_ARRIVE_DIST)) {
      const synced = !input.serverPos || Math.hypot(npc.x - input.serverPos.x, npc.y - input.serverPos.y) <= (target.reach ?? NPC_ARRIVE_SYNC_DIST);
      if (!synced) {
        this.arriveWaitAt ??= input.now;
        if (input.now - this.arriveWaitAt < ARRIVE_SYNC_TIMEOUT_MS) return { kind: 'wait' };
      }
      this.cancel();
      return { kind: 'arrive', npc };
    }
    this.arriveWaitAt = undefined;
    return this.walkToward(npc, input.pos, input.hasWalkGoal);
  }

  private walkToward(goal: Point, pos: Point, hasWalkGoal = true): NavStep {
    const dist = Math.hypot(goal.x - pos.x, goal.y - pos.y);
    const movedGoal = !this.lastGoal || Math.hypot(goal.x - this.lastGoal.x, goal.y - this.lastGoal.y) > NPC_RETARGET_DIST;
    if (movedGoal) {
      this.bestDist = dist;
      this.stalls = 0;
      this.lastGoal = { x: goal.x, y: goal.y };
      return { kind: 'walk', to: { x: goal.x, y: goal.y }, retarget: true };
    }
    if (dist < this.bestDist - 8) {
      this.bestDist = dist;
      this.stalls = 0;
    }
    if (!hasWalkGoal) {
      if (++this.stalls >= MAX_NAV_STALLS) {
        this.cancel();
        return { kind: 'error', reason: 'unreachable' };
      }
      this.lastGoal = { x: goal.x, y: goal.y };
      return { kind: 'walk', to: { x: goal.x, y: goal.y }, retarget: true };
    }
    return { kind: 'walk', to: { x: goal.x, y: goal.y }, retarget: false };
  }
}
