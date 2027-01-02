import { SKILLS } from '../server/rules';
import { onDevice, weaponDescription } from './keys';
import { weaponDamageText } from '../server/defense-rules';
// Full-body character preview on the "Chọn nhân vật" screen. Outfits have no V4 picture yet, so the look code changes nothing here.
import { weaponRule } from '../server/weapon-rules';
import type { Dir } from './wardrobe';

const DIRS: Dir[] = ['down', 'right', 'up', 'left'];
const DIR_LABELS: Record<Dir, string> = { down: 'Trước', left: 'Trái', up: 'Sau', right: 'Phải' };
const LOGICAL_W = 200;
const LOGICAL_H = 260;

/** Converts the login form gender value to the in-game name. */
const previewGender = (value: string) => (value === 'female' || value === 'nữ' ? 'nữ' : 'nam');

/** Turns the facing direction left (-1) or right (+1) around the four standing views. */
const nextDir = (dir: Dir, step: number): Dir => DIRS[(DIRS.indexOf(dir) + step + DIRS.length) % DIRS.length];

export type HeroPreview = {
  /** Updates the previewed look code (fashion/appearance layers) and repaints immediately. */
  setLook: (code: string) => void;
  /** Repaints from the current form values (gender, weapon, direction, look). */
  refresh: () => void;
};

export function drawHero(canvas: HTMLCanvasElement, gender: string, dir: Dir, current: () => boolean = () => true) {
  // Only the man has a V4 picture, drawn facing right. Anyone else is named in faint letters, like the `alt` of an <img>.
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const alt = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(230, 235, 255, 0.5)'; ctx.textAlign = 'center';
    ctx.font = `${18 * canvas.height / LOGICAL_H}px "Alegreya Sans", sans-serif`;
    ctx.fillText('Nhân vật', canvas.width / 2, canvas.height / 2);
  };
  if (gender === 'nữ') { alt(); return; }
  const pic = new Image();
  pic.src = 'assets/v4/char/idle-0.webp';
  void pic.decode().then(() => {
    if (!current()) return;
    // The figure stands in the middle of its 940 px wide picture and is about 590 px tall.
    const scale = canvas.height * 0.85 / 590;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save(); ctx.translate(canvas.width / 2, canvas.height * 0.95); ctx.scale(dir === 'left' ? -scale : scale, scale);
    ctx.drawImage(pic, -pic.width / 2, -pic.height + 5); ctx.restore();
  }).catch(() => { if (current()) alt(); });
}

/** Attaches the full-body canvas preview to #hero inside index.html. */
export function mountHeroPreview(): HeroPreview | undefined {
  const canvas = document.getElementById('preview') as HTMLCanvasElement | null;
  const genderEl = document.getElementById('gender') as HTMLSelectElement | null;
  const weaponsEl = document.getElementById('weapons');
  const dirLabel = document.getElementById('herodir');
  const turnBox = document.querySelector('.hero-turn');
  if (!canvas || !genderEl || !weaponsEl) return undefined;

  const sharp = Math.min(2, Math.max(1, Math.ceil(devicePixelRatio || 1)));
  canvas.width = LOGICAL_W * sharp;
  canvas.height = LOGICAL_H * sharp;

  let dir: Dir = 'down';
  let round = 0;

  const selectedWeapon = () => weaponsEl.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.textContent?.trim() || 'Kiếm';

  const refresh = () => {
    const id = ++round;
    const gender = previewGender(genderEl.value);
    const weapon = selectedWeapon();
    const role = document.getElementById("weapon-role");
    if (role) {
      const rule = weaponRule(weapon);
      const description = weaponDescription(rule.role, SKILLS[weapon]);
      role.textContent = `${weaponDamageText(weapon)} · Tầm ${rule.reach}. ${description}`;
    }
    const label = DIR_LABELS[dir];
    if (dirLabel) dirLabel.textContent = label;
    const weaponText = weapon === 'Quyền' ? 'tay không (Quyền)' : `cầm ${weapon}`;
    canvas.setAttribute('aria-label', `Nhân vật ${gender} ${weaponText}, nhìn ${label.toLowerCase()}`);

    drawHero(canvas, gender, dir, () => id === round);
  };

  genderEl.addEventListener('change', refresh);
  // Weapon buttons set aria-pressed synchronously in index.html; listen on click to repaint right after.
  weaponsEl.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('button')) queueMicrotask(refresh);
  });
  turnBox?.addEventListener('click', e => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-turn]');
    if (!btn) return;
    dir = nextDir(dir, Number(btn.dataset.turn) || 0);
    refresh();
  });

  const resetDir = () => {
    if (dir === 'down') return;
    dir = 'down';
    refresh();
  };
  document.getElementById('back')?.addEventListener('click', resetDir);
  window.addEventListener('cuutieu-left', resetDir);

  onDevice(refresh);
  return {
    setLook() { refresh(); },
    refresh,
  };
}
