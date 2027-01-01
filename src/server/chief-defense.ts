// State of one encounter. WorldRoom calls advance both before damage and on the movement clock.
export const CHIEF = { shieldAt: 0.6, shield: 0.2, shieldMs: 10000, stunMs: 3000, spikesAt: [0.8, 0.35], warningMs: 1000, activeMs: 4000, reflect: 0.1, cap: 0.03 };
type Chief = { maxHp: number; hp: number; shield: number; spikes: string };
export class ChiefDefense {
  shieldEnd = 0;
  activeAt = 0;
  uses = 0;
  advance(m: Chief, now: number) {
    if (!this.shieldEnd && m.hp <= m.maxHp * CHIEF.shieldAt && m.hp > 0) {
      this.shieldEnd = now + CHIEF.shieldMs;
      m.shield = Math.ceil(m.maxHp * CHIEF.shield);
    }
    if (now >= this.shieldEnd) m.shield = 0;
    if (this.activeAt && now >= this.activeAt + CHIEF.activeMs) this.activeAt = 0;
    if (!this.activeAt && this.uses < CHIEF.spikesAt.length && m.hp <= m.maxHp * CHIEF.spikesAt[this.uses] && m.hp > 0) {
      this.uses++;
      this.activeAt = now + CHIEF.warningMs;
    }
    m.spikes = !this.activeAt ? '' : now < this.activeAt ? 'Sắp mọc gai' : 'Gai phản';
  }
}
