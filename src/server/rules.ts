import { defendedHp } from './defense-rules.js';
// Pure game rules shared by the room and the client HUD: no imports besides other pure modules.
import { sameChannel } from './map-channels.js';
import { REALMS } from './stats.js';
import { viNumber as vi } from './vi-format.js';
import { ULT_REACH, WEAPON_RULES, weaponRule } from './weapon-rules.js';

/** Weapon class (saved with the character) to skill names, taken from the fighting arts of a sect in docs/story/factions. Names only. */
export const SKILLS: Record<string, Record<string,string>> = {
  'Kiếm':{normal:'Lưu Vân Thứ',q:'Phong Hồi',w:'Tật Phong Hoàn',e:'Thanh Phong Bất Tuyệt',r:'Thập Tam Kiếm Ảnh'}, // Thiên Phong Kiếm Các
  'Đao':{normal:'Bán Nguyệt',q:'Cuồng Lang Đột',w:'Sa Bạo Trảm',e:'Huyết Nham Luyện Thể',r:'Huyết Nguyệt Đương Không'}, // Huyết Nham Đao Môn
  'Trượng':{normal:'Lạc Diệp',q:'Xuyên Huyệt',w:'Thanh Vụ',e:'Hồi Xuân Liên Châm',r:'Bách Mạch Quy Nguyên'}, // Thanh Hà Dược Cốc
  'Quyền':{normal:'Sơn Hoành',q:'Nham Tiết',w:'Sơn Băng',e:'Định Căn',r:'Thất Thủ Quy Nhất'}, // Huyền Thuẫn Tông
  'Cung':{normal:'Linh Tiễn',q:'Truy Hồn Tiễn',w:'Vạn Tiễn Tề Phát',e:'Phong Hành Thuật',r:'Xuyên Vân Thần Tiễn'}, // no sect: wandering archers
  'Quạt':{normal:'Loạn Huyền',q:'Đoạn Huyền',w:'Khấp Huyết Điệu',e:'Lưu Thủy',r:'Vọng Nguyệt'}, // Huyền Âm Các
  'Thương':{normal:'Phá Giáp Thứ',q:'Hồi Mã Thương',w:'Tuyết Lạc Liên Thứ',e:'Thiết Bích Trận',r:'Phá Quân Nhất Kích'}, // Phá Quân Thương Tông
  'Bút':{normal:'Tinh La',q:'Thiên La Võng',w:'Tử Môn',e:'Hưu Môn',r:'Bát Môn Kim Tỏa'} // Thiên Cơ Lâu
};
/** Base damage and spirit power spent, the same for every weapon. What differs is in weapon-rules.ts; weaponSkills() has both. */
export const SKILL_STATS: Record<string, { damage: number; mp: number }> = {
  normal: { damage: 16, mp: 0 }, q: { damage: 24, mp: 6 }, w: { damage: 20, mp: 10 }, e: { damage: 0, mp: 12 }, r: { damage: 52, mp: 24 },
};
/** `scalePct`: percent of power and bonus added to `damage`, 0 for a skill that strikes nobody. `range`: 0 for one cast on oneself. */
export type SkillStat = { damage: number; mp: number; range: number; scalePct: number };
const ALL_SKILLS: Record<string, Record<string, SkillStat>> = Object.fromEntries(Object.entries(WEAPON_RULES).map(([weapon, { reach, scalePct }]) =>
  [weapon, Object.fromEntries(Object.entries(SKILL_STATS).map(([skill, s]) => [skill, { ...s,
    range: skill === 'e' ? 0 : skill === 'r' ? ULT_REACH : reach, scalePct: skill === 'e' ? 0 : scalePct[skill as keyof typeof scalePct] }]))]));
/** The five skills of a weapon. An unknown weapon gets those of the sword, as weaponRule() does. */
export const weaponSkills = (weapon: string): Record<string, SkillStat> => Object.hasOwn(ALL_SKILLS, weapon) ? ALL_SKILLS[weapon] : ALL_SKILLS['Kiếm'];
export const COOLDOWN_MS: Record<string, number> = { normal: 450, q: 900, w: 1600, e: 5000, r: 9000, artifact: 5000 };
// Tạm tính cho đòn trúng quái. Trói và choáng dùng cùng một mốc miễn cho mọi người đánh.
export const CONTROL = { slowMs: 2000, slowPct: 30, resistantPct: 15, resistantLevel: 21,
  rootMs: 1500, stunMs: 1000, immuneMs: 6000, drainPct: 10 };

export function strikeEffect(weapon: string, skill: string) {
  if ((weapon === 'Quyền' && skill === 'q') || (weapon === 'Thương' && skill === 'w')) return 'slow';
  if (weapon === 'Bút' && skill === 'q') return 'root';
  if (weapon === 'Quyền' && skill === 'w') return 'stun';
  if (weapon === 'Đao' && skill === 'r') return 'drain';
}

/** `drainPct`: of this very cast, see Cast. */
export function strikeText(weapon: string, skill: string, drainPct = strikeEffect(weapon, skill) === 'drain' ? CONTROL.drainPct : 0) {
  const c = CONTROL;
  switch (strikeEffect(weapon, skill)) {
    case 'slow': return `Chậm ${c.slowPct}% trong ${c.slowMs / 1000} giây (boss và Lv${c.resistantLevel}+ chỉ ${c.resistantPct}%)`;
    case 'root': return `Trói ${String(c.rootMs / 1000).replace('.', ',')} giây, quái vẫn đánh được`;
    case 'stun': return `Choáng ${c.stunMs / 1000} giây, quái đứng yên và ngừng đánh`;
  }
  if (drainPct) return `Hồi ${drainPct}% máu quái thực mất`;
}

export class MonsterControl {
  slowUntil = 0;
  heldUntil = 0;
  hold: 'root' | 'stun' = 'root';
  immuneUntil = 0;
  clear() {
    this.slowUntil = this.heldUntil = this.immuneUntil = 0;
  }
  apply(effect: ReturnType<typeof strikeEffect>, resistant: boolean, now: number) {
    if (effect === 'slow') this.slowUntil = now + CONTROL.slowMs;
    if ((effect === 'root' || effect === 'stun') && !resistant && now >= this.immuneUntil) {
      this.hold = effect;
      this.heldUntil = now + (effect === 'root' ? CONTROL.rootMs : CONTROL.stunMs);
      this.immuneUntil = this.heldUntil + CONTROL.immuneMs;
    }
  }
  stunned(now: number) { return now < this.heldUntil && this.hold === 'stun'; }
  label(now: number) {
    const held = now < this.heldUntil ? this.hold === 'root' ? 'Trói' : 'Choáng' : '';
    return now < this.slowUntil ? held ? held + ' · Chậm' : 'Chậm' : held;
  }
  speed(resistant: boolean, now: number) {
    if (now < this.heldUntil) return 0;
    return now < this.slowUntil ? 1 - (resistant ? CONTROL.resistantPct : CONTROL.slowPct) / 100 : 1;
  }
}

export const STAFF_HEAL = { healPct: 25, lockPct: 10, allies: 4, range: ULT_REACH };
type HealTarget = { staffHealState: string; partyId: string; map: string; channel?: number; x: number; y: number; hp: number; maxHp: number };

export const PARTY_E = { range: 160, allies: 4, lockMs: 5000 };

/** The caster has a separate slot. Skip unavailable allies before taking the nearest four. */
export function staffHealTargets<T extends HealTarget>(caster: T, players: Iterable<[string, T]>,
  waitMs: (p: T, id: string) => number = p => p.staffHealState === 'ready' ? 0 : Infinity,
  area = { range: STAFF_HEAL.range, allies: STAFF_HEAL.allies, shield: false }) {
  let wait = Infinity;
  const targets: T[] = [], allies: { player: T; distance: number }[] = [];
  for (const [id, player] of players) {
    if (!sameChannel(player, caster) || player.hp <= 0 || (!area.shield && player.hp >= player.maxHp)) continue;
    if (player !== caster && (!caster.partyId || player.partyId !== caster.partyId)) continue;
    const distance = Math.hypot(player.x - caster.x, player.y - caster.y);
    if (distance > area.range) continue;
    const left = waitMs(player, id);
    if (left > 0) { wait = Math.min(wait, left); continue; }
    if (player === caster) targets.push(player);
    else allies.push({ player, distance });
  }
  allies.sort((a, b) => a.distance - b.distance);
  for (const ally of allies.slice(0, area.allies)) targets.push(ally.player);
  return { targets, wait };
}
// Recovery is a share of the maximum, so it keeps its worth at every realm. The percents give a new character
// (140 health, 80 spirit power) what the old flat numbers did: 25 for `e`, about 30 or 45 for an artifact, 2 MP a tick.
/** What `e` does besides healing. `ms` is how long the lasting part stays; casting again starts it over, it never adds up. */
export type HealSkill = {
  healPct: number; ms?: number;
  cutMs?: number; // every hit brings Q, W and R closer by this, but not the skill that hit
  guardPct?: number; // less damage taken; several sources do not add up, the highest counts
  hastePct?: number; // faster walk; does not add up with a mount or wings, the faster counts
  allyHealPct?: number; partyGuard?: boolean;
  mpPct?: number; // spirit power given back at once, percent of the maximum
};
/** By weapon; a weapon that is not here only heals. How much `e` heals is in weapon-rules.ts. Provisional numbers. */
export const HEAL_SKILLS: Record<string, Omit<HealSkill, 'healPct'>> = {
  'Bút': { allyHealPct: 8 },
  'Thương': { ms: 4000, guardPct: 15, partyGuard: true },
  'Kiếm': { ms: 6000, cutMs: 300 },
  'Quyền': { ms: 4000, guardPct: 20 },
  'Quạt': { mpPct: 25 },
  'Cung': { ms: 3000, hastePct: 20 },
};
export const healSkill = (weapon: string): HealSkill => ({ healPct: weaponRule(weapon).healPct, ...(Object.hasOwn(HEAL_SKILLS, weapon) ? HEAL_SKILLS[weapon] : {}) });
/** Every number of one cast that may differ between two characters with the same weapon. Read it through castStats() in cast-rules.ts. */
export type Cast = SkillStat & {
  cooldown: number; // ms
  multiplier: number; // of the whole strike, for resolveDamage()
  healPct: number; // percent of max health, 0 for a strike
  drainPct: number; // percent of the health really taken that comes back to the caster
  vfxTier?: 1 | 2 | 3 | 4; // how grand it looks; without it the realm decides
  notes?: [label: string, value: string][]; // more lines for the skill sheet
};
/** A cast by the tables alone, the same for everybody with this weapon. */
export const plainCast = (weapon: string, skill: string): Cast => ({
  ...weaponSkills(weapon)[skill], cooldown: COOLDOWN_MS[skill], multiplier: 1,
  healPct: skill === 'e' ? healSkill(weapon).healPct : skill === 'r' && weapon === 'Trượng' ? STAFF_HEAL.healPct : 0,
  drainPct: strikeEffect(weapon, skill) === 'drain' ? CONTROL.drainPct : 0,
});
/** What the skill sheet says besides the heal, '' when there is nothing. */
export function healSkillText({ ms = 0, cutMs, guardPct, hastePct, mpPct, allyHealPct, partyGuard }: HealSkill): string {
  const seconds = (x: number) => `${vi(x / 1000)} giây`;
  const allies = `tối đa ${PARTY_E.allies} đồng đội gần nhất trong tầm ${PARTY_E.range}`;
  return [
    allyHealPct && `Hồi ${allyHealPct}% máu tối đa cho ${allies}, mỗi người nhận một lần trong ${seconds(PARTY_E.lockMs)}`,
    cutMs && `Trong ${seconds(ms)}, mỗi đòn trúng làm chiêu Q, W, R khác hồi nhanh hơn ${seconds(cutMs)}`,
    guardPct && `Giảm ${guardPct}% sát thương phải chịu trong ${seconds(ms)}${partyGuard ? ` cho mình và ${allies}, không cộng dồn` : ""}`,
    hastePct && `Chạy nhanh hơn ${hastePct}% trong ${seconds(ms)}`,
    mpPct && `Hồi ${mpPct}% linh lực tối đa`,
  ].filter(Boolean).join('. ');
}
/** The skills whose wait a Kiếm hit shortens. */
export const CUT_SKILLS = ['q', 'w', 'r'] as const;
export const artifactHealPct = (artifact: string) => artifact === 'Nghịch Mệnh Châu' ? 22 : artifact === 'Phong Tiên Ấn' ? 24 : 32;
export const artifactMpPct = (artifact: string) => artifact === 'Phong Tiên Ấn' ? 12 : 0;
export const healAmount = (maxHp: number, pct: number) => Math.round(maxHp * pct / 100);
/** Spirit power regained on each tick of the room (1.1 s): from empty to full in about 44 seconds at any realm. */
export const mpRegen = (maxMp: number) => Math.round(maxMp / 40);
// Monsters. Players walk at 240 px/s, so nobody on foot is caught while running, only while standing still to strike.
export const MONSTER_STEP_MS = 220; // how often the room moves them; the client glides over each step
export const NPC_TALK_RANGE = 260;
export const NPC_SAFE_RADIUS = 180; // peaceful sanctuary around each NPC (disabled while actively attacking)
export const NPC_SAFE_COMBAT_MS = 10_000; // lockout after attacking a monster before NPC sanctuary applies again
export const PORTAL_SAFE_MS = 4_000; // brief grace window right after arriving through a portal
export const MONSTER_SIGHT = 340; // how far a monster spots a player
export const chaseSpeed = (map: string, boss: boolean) => boss ? 160 : map === 'village' ? 60 : 120; // px per second
export const HOMING = 1.5; // back to its ground a monster runs this much faster than it chases
// All eight rabbits can converge before the first refill, now 15 kills away (#463).
export function meleeDamage(mob: { map: string; name: string; level: number; boss: boolean }): number {
  if (mob.map === 'village' && mob.name === 'Linh Thỏ' && mob.level === 1 && !mob.boss) return 1;
  return 4 + mob.level * 2;
}
/** What a boss or high-level monster throws at somebody it cannot reach. It follows the target for `flightMs`, long enough to see where it came from.
 *  At 3 s a new character still beat a level 21 monster by running in circles (test/boss-kite.test.ts). */
export const BOSS_SHOT = { everyMs: 2500, flightMs: 500, minLevel: 21 };
export const canShoot = (mob: { boss: boolean; level: number }) => mob.boss || mob.level >= BOSS_SHOT.minLevel;
// The secret realm (issue #433). One level, one realm, as realmOfLevel() has it for every other monster.
/** The level of its monsters: that of the visitor of the lowest realm, so everybody inside can fight them. */
export const dungeonLevel = (realms: string[]) => Math.max(1, Math.min(...realms.map(r => REALMS.indexOf(r) + 1)));
/** Health for one visitor. The curve stays close to the monsters of the maps (test/dungeon-level.test.ts), the guard has twice as much. */
export const dungeonHp = (level: number, guard: boolean) => defendedHp(Math.round(50 + 5 * level + 4.5 * level * level) * (guard ? 2 : 1), { name: '', level, boss: guard });
/** The chest is worth its stones and pills. Its cultivation stays small: it is outside huntDailyCap(), and a share of the tribulation every ten minutes would undo the pace. */
export const dungeonChest = (level: number) => ({ stones: 25 * level, cultivation: 25 * level, pills: Math.min(3, 1 + Math.floor(level / 6)) });
export const TOP_LAYER = 15; // layers of Ngưng Khí, the only realm that has them
// The pace: an hour a day reaches Trúc Cơ in the first sitting and Đạp Thiên in 4 to 6 weeks (issue #428).
// Change a number here, then run design/mo-phong-tu-vi.ts; test/pace.test.ts fails when the pace is lost.
export const LAYER_CULTIVATION = 500; // the first layer; each later one asks for this much more than the one before
/** Total cultivation at which `layer` is complete. */
export const layerNeed = (layer: number) => LAYER_CULTIVATION * layer * (layer + 1) / 2;
export const tribulationNeed = (realmIndex: number) => 60_000 + realmIndex * 35_000;
/** Price of one of the nine bridges, counted from 1. */
export const bridgeNeed = (bridge: number) => bridge * 20_000;

/** Cultivation in a monster of this level, before it is shared out. */
export const killCultivation = (level: number) => 25 + level * 10;
/** Percent of a monster's cultivation left for somebody who has outgrown it: whole up to 3 levels below, then 20 less for each level, never under 10.
 *  The first realm is level 1, the second level 2 and so on, as in realmOfLevel(). */
export const levelPct = (realm: string, level: number) => Math.max(10, Math.min(100, 100 - (REALMS.indexOf(realm) + 1 - level - 3) * 20));
/** Cultivation a day from fighting that is paid in full: about two hours of hunting monsters of the own realm. */
export const huntDailyCap = (realm: string) => 260_000 + 20_000 * Math.max(0, REALMS.indexOf(realm));
export const HUNT_OVER_PCT = 25; // what is still paid past the cap
/** What `gain` is worth after `used` was paid in full today, and the new `used`. */
export function huntPay(realm: string, used: number, gain: number): { paid: number; used: number } {
  const full = Math.min(gain, Math.max(0, huntDailyCap(realm) - used));
  return { paid: full + Math.round((gain - full) * HUNT_OVER_PCT / 100), used: used + full };
}

/** Today's hunting allowance as the player reads it. */
export function huntText(realm: string, used: number): string {
  const cap = huntDailyCap(realm), left = Math.max(0, cap - used);
  return left ? `còn ${vi(left)}/${vi(cap)} tu vi` : `đã hết, tu vi còn ${HUNT_OVER_PCT}%`;
}
/** What the next tribulation asks for, in words. Empty in the last two realms, which have none. */
export function tribulationText(realm: string): string {
  const index = REALMS.indexOf(realm);
  if (index < 0 || index >= REALMS.length - 2) return '';
  return `${index === 0 ? `tầng ${TOP_LAYER}, ` : ''}${vi(tribulationNeed(index))} tu vi`;
}
/** Enough layers and cultivation to attempt the tribulation. The last two realms have none. */
export function tribulationReady(realm: string, layer: number, cultivation: number): boolean {
  const index = REALMS.indexOf(realm);
  return index >= 0 && index < REALMS.length - 2 && (index > 0 || layer >= TOP_LAYER) && cultivation >= tribulationNeed(index);
}
/** Cultivation that pills may give in one day: a tenth of what the next tribulation needs, so they never buy realm after realm. */
export const pillDailyCap = (realm: string) => tribulationNeed(Math.max(0, REALMS.indexOf(realm))) / 10; // for pills: a full herb garden alone could brew half a realm a day
/** Why a pill worth `gain` cultivation cannot be taken after `used` came from pills today, or ''. */
export function pillRefusal(realm: string, used: number, gain: number): string {
  const cap = pillDailyCap(realm), left = Math.max(0, cap - used);
  if (!gain || gain <= left) return '';
  if (gain > cap) return `Dược lực quá mạnh: ở ${realm}, mỗi ngày chỉ nhận được tối đa ${vi(cap)} tu vi từ đan`;
  return left ? `Hôm nay chỉ còn nhận được ${vi(left)} tu vi từ đan, viên này cho ${vi(gain)}` : `Hôm nay đã nhận đủ ${vi(cap)} tu vi từ đan, mai hãy dùng tiếp`;
}
/** Meditation: recovery beyond that of a rested player who just stands, in times the normal amount. Starts once the fight is over. */
export const MEDITATE_REGEN = { hp: 2, mp: 3 };
/** Every 12 s of meditation pays once: 1% of the next tribulation a minute, at most 10% a day, so a night away from the keyboard is worth ten minutes. */
export const MEDITATE_PAY_MS = 12_000;
export const meditationGain = (realm: string) => tribulationNeed(Math.max(0, REALMS.indexOf(realm))) / 500;
export const meditationDailyCap = (realm: string) => tribulationNeed(Math.max(0, REALMS.indexOf(realm))) / 10;
/** Fishing, herb gathering and encounters share this much cultivation a day, apart from the meditation cap. */
export const activityDailyCap = (realm: string) => tribulationNeed(Math.max(0, REALMS.indexOf(realm))) / 10;
export const ENCOUNTER_STONE_LIMIT = 10; // encounters a day that still pay Linh Thạch
export const CAVE_SEED_COST = 10; // Linh Thạch per herb garden plot
/** Splits a whole reward by weight. The parts are whole and add up to exactly `total`: leftovers go to the largest remainders. */
export function splitReward(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const exact = weights.map(w => total * w / sum), parts = exact.map(Math.floor);
  const left = total - parts.reduce((a, b) => a + b, 0);
  const byRemainder = parts.map((_, i) => i).sort((a, b) => (exact[b] - parts[b]) - (exact[a] - parts[a]));
  for (const i of byRemainder.slice(0, left)) parts[i]++;
  return parts;
}

/** What is still missing to attempt the tribulation, or ''. */
export function tribulationLack(realm: string, layer: number, cultivation: number): string {
  const index = REALMS.indexOf(realm);
  if (index < 0 || index >= REALMS.length - 1) return 'Đã ở đỉnh cảnh giới';
  if (index === REALMS.length - 2) return 'Muốn Đạp Thiên phải vượt đủ 9 cầu';
  if (index === 0 && layer < TOP_LAYER) return `Ngưng Khí cần đủ ${TOP_LAYER} tầng (hiện ${layer})`;
  const need = tribulationNeed(index);
  return cultivation >= need ? '' : `Cần ${vi(need)} tu vi (hiện ${vi(cultivation)})`;
}

export const BODY_STARS = 9;
export const BODY_BONES = 2; // Thú Cốt for each star
export const bodyStoneCost = (star: number) => (star + 1) * 100;
/** What is still missing to train the star after `star`, or ''. */
export function bodyLack(star: number, stones: number, bones: number): string {
  if (star >= BODY_STARS) return 'Cổ Thần cửu tinh là tối đa';
  const lacks = [[bodyStoneCost(star) - stones, 'Linh Thạch'], [BODY_BONES - bones, 'Thú Cốt']] as const;
  const missing = lacks.filter(([n]) => n > 0).map(([n, unit]) => `${vi(n)} ${unit}`);
  return missing.length ? `Còn thiếu ${missing.join(' và ')}` : '';
}

/** Which of the later cultivation sections to draw: each from the realm where it comes into use, or once it has been used.
 *  Only the panel hides them, the server takes these choices at any realm. */
export function cultivationShown(realm: string, state: { yiJing?: string; origins?: string[]; originsUsed?: boolean; bridge?: number }) {
  const from = (first: string) => REALMS.indexOf(realm) >= REALMS.indexOf(first);
  return {
    yiJing: !!state.yiJing || from('Trúc Cơ'),
    origins: !!state.originsUsed || !!state.origins?.length || from('Kết Đan'), // the flag outlives the last one dropped
    bridge: !!state.bridge || from('Thiên Tôn'), // one realm ahead of the first bridge
  };
}

/** What is still missing to cross the next of the nine bridges, or ''. They lead from Đại Thiên Tôn to Đạp Thiên. */
export function bridgeLack(realm: string, crossed: number, cultivation: number): string {
  const top = REALMS[REALMS.length - 2], need = bridgeNeed(crossed + 1);
  if (crossed >= 9) return 'Đã vượt đủ 9 cầu Đạp Thiên';
  if (realm !== top) return `Cần cảnh giới ${top} (hiện ${realm})`;
  return cultivation >= need ? '' : `Cần ${vi(need)} tu vi để vượt cầu ${crossed + 1} (hiện ${vi(cultivation)})`;
}

/** What the character is working towards: `beads` out of TOP_LAYER for the ring, `goal` in words. */
export function realmProgress(realm: string, layer: number, cultivation: number): { beads: number; goal: string } {
  const index = REALMS.indexOf(realm);
  if (index < 0 || index === REALMS.length - 1) return { beads: TOP_LAYER, goal: 'Đỉnh cảnh giới' };
  if (index === REALMS.length - 2) return { beads: TOP_LAYER, goal: 'Vượt đủ 9 cầu' };
  if (index === 0 && layer < TOP_LAYER) {
    const from = layerNeed(layer - 1), part = (cultivation - from) / (layerNeed(layer) - from);
    return { beads: layer - 1 + Math.max(0, Math.min(1, part)), goal: `${vi(cultivation)}/${vi(layerNeed(layer))} tu vi` };
  }
  const need = tribulationNeed(index);
  if (cultivation >= need) return { beads: TOP_LAYER, goal: 'Đủ tu vi độ kiếp' };
  return { beads: index === 0 ? TOP_LAYER - 1 : TOP_LAYER * Math.max(0, cultivation) / need, goal: `${vi(cultivation)}/${vi(need)} tu vi` };
}

/** One season a week, the same for every player: gathering bonuses on the server, light and petals on the client. */
export const SEASONS = ['Xuân', 'Hạ', 'Thu', 'Đông'] as const;
export type Season = typeof SEASONS[number];
export const seasonAt = (ms: number): Season => SEASONS[Math.floor(ms / (7 * 86400_000)) % 4];
