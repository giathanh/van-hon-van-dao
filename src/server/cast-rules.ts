import { soulSlots } from './soul-skill-rules.js';
// Shared by WorldRoom, the skill sheet, auto-strike and auto-farm.
import { plainCast, type Cast } from './rules.js';
import { inOwnDomain } from './domain-rules.js';
import { grownCast, stageOf, type Growth } from './skill-growth-rules.js';

export type Caster = {
  weapon: string; map?: string; realm?: string; cultivation?: number; layer?: number;
  soulBook?: string; skillBook?: string; inDomain?: boolean; domainUntil?: number;
};

// One cache per live fighter. The HUD asks several times per frame and the private snapshot changes only on a purchase.
const books = new WeakMap<Caster, { raw: string; skills: Growth['skills'] }>();
function readBook(who: Caster) {
  const raw = who.skillBook || '{}';
  const old = books.get(who);
  if (old?.raw === raw) return old.skills;
  let skills: Growth['skills'] = {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) skills = parsed;
  } catch { /* a broken book casts as level 1 with no branch */ }
  books.set(who, { raw, skills });
  return skills;
}

export function castStats(who: Caster, skill: string): Cast {
  if (!who.realm) return plainCast(who.weapon, skill);
  try {
    const stage = stageOf({ realm: who.realm, layer: who.layer, cultivation: who.cultivation });
    const cast = grownCast(who, skill, { ...stage, skills: readBook(who), inDomain: inOwnDomain(who) });
    const passive = soulSlots(who)[2];
    if (passive && cast.scalePct) {
      cast.multiplier *= 1 + passive.passivePct / 100;
      (cast.notes ??= []).push([passive.name, passive.text]);
    }
    return cast;
  } catch {
    return plainCast(who.weapon, skill);
  }
}
