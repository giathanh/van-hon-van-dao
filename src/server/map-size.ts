// Only the walled town and its outskirts need the extended world bounds.
const STANDARD = { width: 1600, height: 1100 } as const;
const VILLAGE = { width: 4400, height: 2500 } as const;
export const VILLAGE_SPAWN = { x: 2200, y: 986 };

export const mapSize = (map: string) => map === 'village' ? VILLAGE : STANDARD;
export function walkArea(map: string) {
  const { width, height } = mapSize(map);
  return { left: 40, right: width - 40, top: 40, bottom: height - 40 };
}
