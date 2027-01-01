// The one place that says what a cast of this character costs and does, shared by server and client.
// The room asks it through WorldRoom.castStats(); the skill sheet, the auto-strike and the auto-farm call it directly.
import { plainCast, type Cast } from './rules.js';

export type Caster = { weapon: string; map?: string };
/** In the game every character casts by the tables. Only test-server/patch.ts puts the growth of skill-growth-rules.ts in here (#400). */
export function castStats(who: Caster, skill: string): Cast {
  return plainCast(who.weapon, skill);
}
