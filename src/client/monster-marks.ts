// What a tier or a role adds to a monster: its colours, the ring under it, the plate of an armoured one, the light of a healer and the mark
// of a lurker. Everything is drawn by code under the feet, so it works with any sprite. Numbers and colours only need this file.
import type Phaser from 'phaser';
import { FOOT } from './fx';
import { bodyOf, kindText, roleRules, tierOf, type Kind, type Tier } from '../server/monster-kinds';

type Look = { tint: number; name: string; ring?: number; barW: number; sign: string };
const LOOKS: Record<Tier, Look> = {
  normal: { tint: 0xffffff, name: '#ffd0ca', barW: 68, sign: '' },
  elite: { tint: 0xa9c8ff, name: '#8fd0ff', ring: 0x6fb8ff, barW: 84, sign: '★ ' },
  chieftain: { tint: 0xffb27a, name: '#ffb04a', ring: 0xff9a3c, barW: 100, sign: '⚔ ' }, // above 100 the bar means a boss, see pose()
  boss: { tint: 0xffffff, name: '#ffd0ca', barW: 116, sign: '👑 ' },
};
const ROLE_SIGN: Record<string, string> = { support: '✚ ', armoured: '🛡 ' };
export type Marked = Kind & { boss: boolean; hidden?: boolean; facing?: number };

export const lookOf = (m: Marked): Look => LOOKS[tierOf(m)];
export const signOf = (m: Marked) => lookOf(m).sign + (ROLE_SIGN[m.role ?? ''] ?? '');
/** "Tinh anh, giáp dày · " in front of the health, '' for everything that is as before. */
export const kindLine = (m: Marked) => { const text = m.boss ? '' : kindText(m); return text && text[0].toUpperCase() + text.slice(1) + ' · '; };
/** Changes when the marks have to be drawn again. */
export const markKey = (m: Marked) => m.tier || m.role ? `${m.tier} ${m.role} ${!!m.hidden} ${roleRules(m).rear ? m.facing : ''}` : '';

const FLAT = 0.42; // the ground seen from the side
/** Draws the marks of a monster around its feet. `g` hangs in the same container, below the body. */
export function drawMarks(g: Phaser.GameObjects.Graphics, m: Marked) {
  g.clear().setPosition(0, FOOT - 4);
  if (m.hidden) { // cracked earth and two eyes of light: the mark that always tells where a lurker lies
    g.fillStyle(0x1c120c, 0.55).fillEllipse(0, 0, 76, 32).lineStyle(3, 0xffd27a, 0.95).strokeEllipse(0, 0, 76, 32);
    g.lineStyle(3, 0xffe9b8, 0.95);
    for (const [x, y, tx, ty] of [[-26, -3, -6, 2], [-6, 2, 4, -6], [4, -6, 26, 1], [-4, 3, 6, 11]]) g.lineBetween(x, y, tx, ty);
    return;
  }
  const { ring } = lookOf(m), r = 30 + bodyOf(m);
  if (ring !== undefined && !m.boss) {
    g.fillStyle(ring, 0.2).fillEllipse(0, 0, r * 2, r * 2 * FLAT).lineStyle(3, ring, 0.95).strokeEllipse(0, 0, r * 2, r * 2 * FLAT);
    if (m.tier === 'chieftain') { // a second ring with spikes
      g.lineStyle(2, ring, 0.8).strokeEllipse(0, 0, r * 2.35, r * 2.35 * FLAT).fillStyle(ring, 1);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, side = 0.09, at = (k: number, turn = 0) => [Math.cos(a + turn) * r * k, Math.sin(a + turn) * r * k * FLAT] as const;
        g.fillTriangle(...at(1.17, -side), ...at(1.17, side), ...at(1.42));
      }
    }
  }
  if (m.role === 'support') g.lineStyle(3, 0x7dffa6, 0.95).strokeEllipse(0, 0, r * 1.7, r * 1.7 * FLAT).fillStyle(0x7dffa6, 0.22).fillEllipse(0, 0, r * 1.7, r * 1.7 * FLAT);
  if (roleRules(m).rear) { // a plate in front, a red gap at the back
    const facing = (m.facing ?? 0) * Math.PI / 180, arc = (from: number, to: number, k: number) => {
      g.beginPath();
      for (let i = 0; i <= 12; i++) {
        const a = facing + from + (to - from) * i / 12, x = Math.cos(a) * r * k, y = Math.sin(a) * r * k * FLAT;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.strokePath();
    };
    g.lineStyle(7, 0xb9d3e6, 0.95); arc(-Math.PI / 3, Math.PI / 3, 1.3);
    g.lineStyle(5, 0xff5a3c, 0.9); arc(Math.PI * 2 / 3, Math.PI * 4 / 3, 1.3);
  }
}
