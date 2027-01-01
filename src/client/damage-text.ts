// How the number of a player's strike on a monster looks, by tier. Colour and size alone tell the tiers apart, so reduced motion loses nothing.
// Pure numbers, drawn by hitText() in main.ts.
import type { HitTier } from '../server/damage-rules';

/** No red: that is the colour of boss warnings. */
export const TIER_LOOK: Record<HitTier, { color: string; scale: number }> = {
  normal: { color: '#F2F4F7', scale: 1 },
  crit: { color: '#FFD54F', scale: 1.3 },
  super: { color: '#C285FF', scale: 1.6 },
};
const SIZE = 20, ULT_SIZE = 28;
/** The dark outline keeps the number readable on snow, grass and at night. It grows with the letters. */
export function hitStyle(tier: HitTier, ult: boolean) {
  const { color, scale } = TIER_LOOK[tier];
  return { fontSize: `${Math.round((ult ? ULT_SIZE : SIZE) * scale)}px`, color, stroke: '#1d1420', strokeThickness: Math.round(4 * scale) };
}
