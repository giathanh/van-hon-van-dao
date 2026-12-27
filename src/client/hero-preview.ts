// Full-body character preview on the "Chọn nhân vật" screen, reusing drawDoll() so outfits and appearance layers plug straight in later.
import { drawDoll } from './dressing';
import { FIGURE_SCALE } from './fx';
import type { Dir } from './wardrobe';

const DIRS: Dir[] = ['down', 'right', 'up', 'left'];
const DIR_LABELS: Record<Dir, string> = { down: 'Trước', left: 'Trái', up: 'Sau', right: 'Phải' };
const LOGICAL_W = 200;
const LOGICAL_H = 260;

/** Converts the login form gender value to the string drawDoll() expects. */
const previewGender = (value: string) => (value === 'female' || value === 'nữ' ? 'nữ' : 'nam');

/** Turns the facing direction left (-1) or right (+1) around the four standing views. */
const nextDir = (dir: Dir, step: number): Dir => DIRS[(DIRS.indexOf(dir) + step + DIRS.length) % DIRS.length];

export type HeroPreview = {
  /** Updates the previewed look code (fashion/appearance layers) and repaints immediately. */
  setLook: (code: string) => void;
  /** Repaints from the current form values (gender, weapon, direction, look). */
  refresh: () => void;
};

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
  let look = '';
  let round = 0;

  const selectedWeapon = () => weaponsEl.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.textContent?.trim() || 'Kiếm';

  const refresh = () => {
    const id = ++round;
    const gender = previewGender(genderEl.value);
    const weapon = selectedWeapon();
    const label = DIR_LABELS[dir];
    if (dirLabel) dirLabel.textContent = label;
    const weaponText = weapon === 'Quyền' ? 'tay không (Quyền)' : `cầm ${weapon}`;
    canvas.setAttribute('aria-label', `Nhân vật ${gender} ${weaponText}, nhìn ${label.toLowerCase()}`);

    // Paint off-screen first so a slow load from an earlier choice cannot overwrite a newer selection.
    const next = document.createElement('canvas');
    next.width = canvas.width;
    next.height = canvas.height;
    void drawDoll(next, gender, weapon, look, dir, sharp / FIGURE_SCALE)
      .then(() => {
        if (id !== round) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(next, 0, 0);
      })
      .catch(() => {});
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

  refresh();
  return {
    setLook(code: string) {
      look = code;
      refresh();
    },
    refresh,
  };
}
