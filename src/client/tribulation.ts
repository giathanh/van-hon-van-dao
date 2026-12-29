// The tribulation scene (issue #248): timing and what the HUD may show meanwhile. No Phaser: test/tribulation.test.ts loads this file directly.

export type TribulationPlan = {
  success: boolean;
  strikes: number[];  // ms from the start at which a bolt lands
  revealAt: number;   // the result shows from here
  totalMs: number;    // nothing is left on the map after this
  motes: number;      // particles of the result
  shake: boolean;
  flash: boolean;     // the whole screen lights up with a strike
};

/** `lean`: the "gọn" effect level. `calm`: the device asks for reduced motion, so only the formation and the result are drawn. */
export function tribulationPlan(success: boolean, lean: boolean, calm: boolean): TribulationPlan {
  const [strikes, revealAt, totalMs] = calm ? [[], 900, 2400] : lean ? [[600, 1200], 1500, 2600] : [[600, 1100, 1600], 1900, 2900];
  return { success, strikes, revealAt, totalMs, motes: calm ? 0 : lean ? 10 : 30, shake: !calm, flash: !calm };
}

export type Held = { realm: string; layer: number; cultivation: number; maxHp: number; maxMp: number; hp: number; mp: number };
export const holdOf = ({ realm, layer, cultivation, maxHp, maxMp, hp, mp }: Held): Held => ({ realm, layer, cultivation, maxHp, maxMp, hp, mp });

/**
 * The player as the HUD may show it before the result is revealed: the room takes the new realm before the request even
 * answers. Health and mana stay live, but a success refills them, which would give the result away.
 */
export function maskPlayer<T extends Held>(me: T, held: Held | undefined): T {
  if (!held) return me;
  return new Proxy(me, {
    get(target, key) {
      if (key === 'realm' || key === 'layer' || key === 'cultivation' || key === 'maxHp' || key === 'maxMp') return held[key];
      if ((key === 'hp' || key === 'mp') && target.realm !== held.realm) return Math.min(held[key], target[key]);
      return Reflect.get(target, key);
    },
  });
}
