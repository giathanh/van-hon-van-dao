export type Activity = 'fish' | 'herb' | 'encounter';
export type ActivitySpot = { id: string; kind: Activity; map: string; name: string; x: number; y: number };
export const ACTIVITY_REACH = 60;
export const HERB_REGROW_MS = 30_000;
export const ACTIVITY_SPOTS: ActivitySpot[] = [
  { id: 'bank', kind: 'fish', map: 'village', name: 'Bến câu', x: 2110, y: 1550 },
  { id: 'west', kind: 'herb', map: 'village', name: 'Linh Thảo', x: 1800, y: 1100 },
  { id: 'south', kind: 'herb', map: 'village', name: 'Linh Thảo', x: 2200, y: 1400 },
  { id: 'east', kind: 'herb', map: 'village', name: 'Linh Thảo', x: 2650, y: 1200 },
  { id: 'chess', kind: 'encounter', map: 'village', name: 'Kỳ ngộ · Ván cờ dang dở', x: 1999, y: 800 },
  { id: 'spring', kind: 'encounter', map: 'village', name: 'Kỳ ngộ · Suối sao rơi', x: 2200, y: 1700 },
];

// The world clock alternates the two events, each visible for the first minute of a two-minute slot.
export function encounterAt(time: number) {
  return time % 120_000 < 60_000 ? Math.floor(time / 120_000) % 2 ? 'spring' : 'chess' : undefined;
}

export function inReach(spot: ActivitySpot, player: { map: string; x: number; y: number }) {
  return player.map === spot.map && Math.hypot(player.x - spot.x, player.y - spot.y) <= ACTIVITY_REACH;
}
