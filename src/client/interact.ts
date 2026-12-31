// What the F key (or the mobile prompt button) does where the player stands, and what the HUD shows for it.
// Pure on purpose (no Phaser, DOM, or runtime imports): test/interact.test.ts loads this file directly.

export type FarmAction = { label: string; path: string; body: Record<string, unknown> };
/** `primary` is what F does; without it `text` only informs. */
export type FarmSpot = { text: string; primary?: FarmAction; choices: FarmAction[] };

/** How close the player must stand for F and the prompt to offer talking to an NPC. */
export const TALK_REACH = 115;

export type NearbyNpc<N extends { name: string } = { name: string }> = { npc: N; dist: number };
export type NearbyPortal = { portal: { label: string; to?: string }; dist: number; gated: boolean };

export type InteractContext<N extends { name: string } = { name: string }> = {
  /** Name of the Night Herb when standing within reach of it. */
  nightHerb?: string;
  nearNpc: NearbyNpc<N> | null;
  portal: NearbyPortal | null;
  /** Recommended realm for `portal.portal`, or '' if none. */
  portalRealm?: string;
  /** Farm plot or animal pen under the player's feet, when on the farm map. */
  farmSpot?: FarmSpot;
};

export type InteractAction<N extends { name: string } = { name: string }> =
  | { kind: 'herb' }
  | { kind: 'talk'; npc: N }
  | { kind: 'travel'; portal: { label: string } }
  | { kind: 'farm'; action: FarmAction }
  | { kind: 'info'; text: string }
  | { kind: 'none' };

export type InteractChoice =
  | { kind: 'travel'; label: string }
  | { kind: 'farm'; label: string; action: FarmAction };

export type InteractDecision<N extends { name: string } = { name: string }> = {
  action: InteractAction<N>;
  prompt: string;
  /** True when the prompt only informs (no F action). */
  info: boolean;
  choices: InteractChoice[];
};

/** Single source of truth for F priority: Night Herb -> nearby NPC -> portal/passage -> farm spot. */
export function decideInteract<N extends { name: string }>(ctx: InteractContext<N>): InteractDecision<N> {
  if (ctx.nightHerb) {
    return {
      action: { kind: 'herb' },
      prompt: `Hái ${ctx.nightHerb}`,
      info: false,
      choices: [],
    };
  }

  const leaveLabel = (p: NearbyPortal) =>
    `${p.gated ? 'Qua cổng' : 'Đi'} tới ${p.portal.label}${ctx.portalRealm ? `, ${p.portal.to === 'sect' ? 'quái' : 'nên có'} ${ctx.portalRealm}` : ''}`; // `sect`: see realm-advice.ts

  // F talks rather than travels when next to an NPC, unless a gated portal is closer.
  // A passage without a gate (e.g. village field -> farm) yields to the NPC and stays available as a choice button.
  const talks = !!ctx.nearNpc && ctx.nearNpc.dist <= TALK_REACH
    && (!ctx.portal || !ctx.portal.gated || ctx.nearNpc.dist <= ctx.portal.dist);
  if (talks && ctx.nearNpc) {
    const choices: InteractChoice[] = ctx.portal && !ctx.portal.gated
      ? [{ kind: 'travel', label: leaveLabel(ctx.portal) }]
      : [];
    return {
      action: { kind: 'talk', npc: ctx.nearNpc.npc },
      prompt: `Nói chuyện với ${ctx.nearNpc.npc.name}`,
      info: false,
      choices,
    };
  }

  if (ctx.portal) {
    return {
      action: { kind: 'travel', portal: ctx.portal.portal },
      prompt: leaveLabel(ctx.portal),
      info: false,
      choices: [],
    };
  }

  if (ctx.farmSpot) {
    const spot = ctx.farmSpot;
    return {
      action: spot.primary ? { kind: 'farm', action: spot.primary } : { kind: 'info', text: spot.text },
      prompt: spot.text,
      info: !spot.primary,
      choices: spot.choices.map(action => ({ kind: 'farm', label: action.label, action })),
    };
  }

  return {
    action: { kind: 'none' },
    prompt: '',
    info: false,
    choices: [],
  };
}
