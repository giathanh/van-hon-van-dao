// Damage over time on monsters, shared by server and client: the numbers, and who is wounding what.
// Pure on purpose: no room and no clock of its own, the caller passes the time. Players are never wounded: each loss of their health is a database write.

/** Provisional numbers (#395). The only table of them: change them here, then run design/mo-phong-vu-khi.ts. */
export const OVER_TIME = {
  firstPct: 40, // of the skill's damage, at once
  ticks: 5, tickPct: 15, everyMs: 1000,
  bossTickPct: 0.5, // the most one tick of one player takes from a boss, percent of its max health
  burstPct: 200, // what the ticks left are worth when Vọng Nguyệt sets them off
};
export const WOUND_KINDS = { bleed: 'Chảy máu', poison: 'Sương độc', death: 'Tử khí' } as const;
export type WoundKind = keyof typeof WOUND_KINDS;
const SOURCES: Record<string, { skill: string; kind: WoundKind }> = {
  'Quạt': { skill: 'w', kind: 'bleed' }, 'Trượng': { skill: 'w', kind: 'poison' }, 'Bút': { skill: 'w', kind: 'death' },
};
const BURST: { weapon: string; skill: string; kind: WoundKind } = { weapon: 'Quạt', skill: 'r', kind: 'bleed' };

/** What the skill leaves in the monster it strikes, undefined when the whole blow lands at once. */
export const woundOf = (weapon: string, skill: string): WoundKind | undefined =>
  Object.hasOwn(SOURCES, weapon) && SOURCES[weapon].skill === skill ? SOURCES[weapon].kind : undefined;
/** The wound of one's own that this skill sets off. */
export const burstOf = (weapon: string, skill: string): WoundKind | undefined => weapon === BURST.weapon && skill === BURST.skill ? BURST.kind : undefined;

/** Divides a blow of `whole` damage. Rounds the running sum, so that the parts always add up to the exact total.
 *  For a target that takes only a share of the blow, pass the damage of that target. A critical hit multiplies `first` alone. */
export function splitOverTime(whole: number): { first: number; ticks: number[] } {
  const upTo = (n: number) => Math.round(whole * (OVER_TIME.firstPct + OVER_TIME.tickPct * n) / 100);
  return { first: upTo(0), ticks: Array.from({ length: OVER_TIME.ticks }, (_, i) => upTo(i + 1) - upTo(i)) };
}
type Body = { boss: boolean; maxHp: number };
/** One tick as it lands on this monster. */
export const tickDamage = (damage: number, { boss, maxHp }: Body) => boss ? Math.min(damage, Math.max(1, Math.floor(maxHp * OVER_TIME.bossTickPct / 100))) : damage;
/** All of `ticks` at once. Each is doubled first and keeps its own limit on a boss. */
export const burstDamage = (ticks: readonly number[], body: Body) => ticks.reduce((sum, damage) => sum + tickDamage(Math.round(damage * OVER_TIME.burstPct / 100), body), 0);

/** What the skill sheet says about it, '' when there is nothing. */
export function overTimeText(weapon: string, skill: string): string {
  const kind = woundOf(weapon, skill), { firstPct, ticks, tickPct, everyMs, bossTickPct, burstPct } = OVER_TIME;
  if (kind) return `${WOUND_KINDS[kind]} trên quái: đòn đầu gây ${firstPct}% sát thương, sau đó ${ticks} nhịp, mỗi ${everyMs / 1000} giây ${tickPct}%. Trúng lại thì tính lại từ đầu. Lên boss, mỗi nhịp tối đa ${String(bossTickPct).replace('.', ',')}% máu tối đa`;
  const burst = burstOf(weapon, skill);
  return burst ? `Các nhịp ${WOUND_KINDS[burst].toLowerCase()} còn lại do chính mình gây ra nổ ngay với ${burstPct}% sát thương` : '';
}

/** Ticks that land together, sent as one `ticks` message. The client finds the monster by its id. `side`: the wound was left by a splash. */
export type TickHit = { side?: boolean; targetId: string; fromId: string; kind: WoundKind; absorbedByShield?: number; dmg: number; hpDamage: number };
export type TicksMessage = { map: string; hits: TickHit[] };

type Wound = { attacker: string; side?: boolean; kind: WoundKind; ticks: number[]; nextAt: number };
export type DueTick<M> = { side?: boolean; mob: M; attacker: string; kind: WoundKind; damage: number };
type Mob = Body & { wounds: string };

/** Who is wounding which monster. Each attacker has one weapon wound and one per soul ring on a monster; striking again starts it over.
 *  Monsters are keys by themselves and not by id: the next one under the same id starts clean. */
export class Wounds<M extends Mob> {
  private byMob = new Map<M, Map<string, Wound>>();

  start(mob: M, attacker: string, kind: WoundKind, ticks: readonly number[], now: number, side = false, soulSlot?: number) {
    let here = this.byMob.get(mob);
    if (!here) this.byMob.set(mob, here = new Map());
    here.set(soulSlot ? attacker + ':' + soulSlot : attacker, { attacker, side: side || undefined, kind, ticks: [...ticks], nextAt: now + OVER_TIME.everyMs });
    this.mark(mob, here);
  }
  /** Takes the attacker's own wound of this kind out of the monster and returns the damage of its remaining ticks, 0 without one. */
  burst(mob: M, attacker: string, kind: WoundKind): number {
    const here = this.byMob.get(mob), wound = here?.get(attacker);
    if (!here || wound?.kind !== kind) return 0;
    here.delete(attacker); this.mark(mob, here);
    return burstDamage(wound.ticks, mob);
  }
  /** Ticks due by `now`, already limited on bosses. Wounds for which `lives` is false are dropped first, and so never tick.
   *  The caller must skip a tick whose monster died of an earlier one in the list. */
  due(now: number, lives: (mob: M, attacker: string) => boolean): DueTick<M>[] {
    const out: DueTick<M>[] = [];
    for (const [mob, here] of this.byMob) {
      for (const [key, wound] of here) {
        const { attacker } = wound;
        if (!lives(mob, attacker)) { here.delete(key); continue; }
        while (wound.ticks.length && wound.nextAt <= now) {
          out.push({ mob, attacker, side: wound.side, kind: wound.kind, damage: tickDamage(wound.ticks.shift()!, mob) });
          wound.nextAt += OVER_TIME.everyMs;
        }
        if (!wound.ticks.length) here.delete(key);
      }
      this.mark(mob, here);
    }
    return out;
  }
  clear(mob: M) { if (this.byMob.delete(mob)) mob.wounds = ''; }
  dropAttacker(attacker: string) {
    for (const [mob, here] of this.byMob) {
      const before = here.size;
      for (const [key, w] of here) if (w.attacker === attacker) here.delete(key);
      if (before !== here.size) this.mark(mob, here);
    }
  }
  /** What everybody sees on the monster. */
  private mark(mob: M, here: Map<string, Wound>) {
    if (!here.size) this.byMob.delete(mob);
    const kinds = new Set([...here.values()].map(w => w.kind));
    const text = (Object.keys(WOUND_KINDS) as WoundKind[]).filter(k => kinds.has(k)).join(',');
    if (mob.wounds !== text) mob.wounds = text;
  }
}
