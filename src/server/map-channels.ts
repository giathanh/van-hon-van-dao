// Map channels: one map split into copies inside the same room, so a crowd shares neither a screen nor its monsters.
// Pure on purpose: no Colyseus, no room and no other module. The client reads it too.
// Not to be confused with the channels of the chat, which reach everybody whatever map channel they are in.

/** Seats of the one world, all maps together. Raise it only with the numbers of test/load.ts at the new size. */
export const WORLD_CAPACITY = 400;
/** A channel takes strangers up to CHANNEL_LIMIT, and people with a party member inside up to PARTY_LIMIT. */
export const CHANNEL_LIMIT = 60, PARTY_LIMIT = 80;
/** No change of channel within this long of a fight, and not sooner than this after the last change. */
export const SWITCH_CALM_MS = 10_000, SWITCH_COOLDOWN_MS = 60_000;
/** An empty channel stays this long with its monsters as they were, longer than any of them takes to respawn:
 *  leaving and returning never brings a dead boss back sooner. */
export const CHANNEL_CLOSE_MS = 60_000;
/** Maps without channels besides secret realms, tower floors and the battlefield, which are not in MAPS. */
export const WITHOUT_CHANNELS: readonly string[] = ['nongtrai', 'cave'];

/** `channel` 0 or none: no channels here, or shared by all channels of the map like the world boss. */
export type Channelled = { map: string; channel?: number };
/** Whether two things on the maps meet: the same map, and the same channel unless one of them is in all. Use this instead of comparing `map`. */
export const sameChannel = (a: Channelled, b: Channelled) => a.map === b.map && (!a.channel || !b.channel || a.channel === b.channel);
/** Key of one channel of one map, for tables that used to go by map. */
export const zoneOf = ({ map, channel }: Channelled) => channel ? `${map}#${channel}` : map;

/** Channel 1 keeps the ids of world.ts. `opening` differs each time, because an id must not be deleted and set again within one patch. */
export const channelMonsterId = (id: string, channel: number, opening: number) => channel > 1 ? `${id}@${channel}.${opening}` : id;
/** The id in world.ts of a monster of any channel. */
export const fixedMonsterId = (id: string) => id.split('@', 1)[0];

export type ChannelCount = { channel: number; count: number; /** party members inside */ friends: number };
/** What the picker of the client shows. */
export type ChannelEntry = ChannelCount & { limit: number; here: boolean };
export const limitFor = (c: ChannelCount) => c.friends ? PARTY_LIMIT : CHANNEL_LIMIT;

/** Where somebody who enters the map goes: to the party, otherwise to the fullest channel with room. No `channel` means a new one.
 *  `apart` is the channel of party members that had no room left. */
export function chooseChannel(open: readonly ChannelCount[]): { channel?: number; apart?: number } {
  const party = open.filter(c => c.friends).sort((a, b) => b.friends - a.friends || a.channel - b.channel);
  const withParty = party.find(c => c.count < PARTY_LIMIT), full = party.find(c => c.count >= PARTY_LIMIT);
  if (withParty) return { channel: withParty.channel, apart: full?.channel };
  const fullest = open.filter(c => c.count < CHANNEL_LIMIT).sort((a, b) => b.count - a.count || a.channel - b.channel)[0];
  return { channel: fullest?.channel, apart: full?.channel };
}

/** `channelMap` is the map the channel was given for: while it differs from `map`, the player still has to be placed. */
export type Visitor = { map: string; channel: number; channelMap: string; partyId: string };

/** The open channels of every map. Channel 1 of each is always open. */
export class MapChannels {
  private readonly extra = new Map<string, Map<number, { emptySince?: number }>>();
  constructor(maps: Iterable<string>) {
    for (const map of maps) if (!WITHOUT_CHANNELS.includes(map)) this.extra.set(map, new Map());
  }
  has(map: string) { return this.extra.has(map); }
  open(map: string): number[] { return this.has(map) ? [1, ...this.extra.get(map)!.keys()].sort((a, b) => a - b) : []; }

  /** How many others are in each open channel of this player's map. Who is reconnecting keeps their place. */
  count(me: Visitor, everybody: Iterable<Visitor>): ChannelCount[] {
    const counts = new Map(this.open(me.map).map(channel => [channel, { channel, count: 0, friends: 0 }]));
    for (const p of everybody) {
      if (p === me || p.map !== me.map || p.channelMap !== p.map) continue;
      const c = counts.get(p.channel); if (!c) continue;
      c.count++;
      if (me.partyId && p.partyId === me.partyId) c.friends++;
    }
    return [...counts.values()];
  }

  /** Gives a player who came to another map their channel there. `opened`: it is new and still needs monsters. */
  enter(me: Visitor, everybody: Iterable<Visitor>): { opened: boolean; apart?: number } {
    me.channelMap = me.map;
    const extra = this.extra.get(me.map);
    if (!extra) { me.channel = 0; return { opened: false }; }
    const { channel, apart } = chooseChannel(this.count(me, everybody));
    if (channel) { me.channel = channel; return { opened: false, apart }; }
    let next = 2;
    while (extra.has(next)) next++;
    extra.set(next, {});
    me.channel = next;
    return { opened: true, apart };
  }

  /** Forgets the channels that have been empty for CHANNEL_CLOSE_MS and returns them, for their monsters to go. */
  close(everybody: Iterable<Visitor>, now: number): { map: string; channel: number }[] {
    const busy = new Set<string>(), closed: { map: string; channel: number }[] = [];
    for (const p of everybody) busy.add(zoneOf(p));
    for (const [map, extra] of this.extra) for (const [channel, state] of extra) {
      if (busy.has(zoneOf({ map, channel }))) { state.emptySince = undefined; continue; }
      state.emptySince ??= now;
      if (now - state.emptySince < CHANNEL_CLOSE_MS) continue;
      extra.delete(channel); closed.push({ map, channel });
    }
    return closed;
  }
}
