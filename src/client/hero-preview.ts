// Full-body character preview on the "Chọn nhân vật" screen. Outfits have no V4 picture yet, so the look code changes nothing here.
import { APPEARANCE, PARTS, type Part } from '../server/appearance';
import { figureSet } from './appearance';
import { FOLDER, type V4Preview } from './v4-preview';
import type { Dir } from './wardrobe';

const weaponRoles: Record<string, string> = {
  'Kiếm': 'E giúp đòn trúng rút ngắn hồi chiêu. Cần đánh liên tục.',
  'Đao': 'R hút máu theo máu quái thực mất. Đánh dư không hồi thêm.',
  'Thương': 'W làm chậm, E che cả đội. Tự vệ yếu hơn Quyền.',
  'Trượng': 'R hồi máu cả đội thay cho đòn đánh.',
  'Quyền': 'Q làm chậm, W gây choáng. E chỉ bảo vệ mình.',
  'Cung': 'E chạy nhanh, hồi ít máu. Tốc độ không cộng với thú.',
  'Quạt': 'E hồi linh lực, hồi ít máu nhất.',
  'Bút': 'E hồi cho đồng đội. Q trói nhưng quái vẫn đánh được.',
};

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
export function mountHeroPreview(v4: V4Preview): HeroPreview | undefined {
  const canvas = document.getElementById('preview') as HTMLCanvasElement | null;
  const genderEl = document.getElementById('gender') as HTMLSelectElement | null;
  const weaponsEl = document.getElementById('weapons');
  const dirLabel = document.getElementById('herodir');
  const turnBox = document.querySelector('.hero-turn');
  if (!canvas || !genderEl || !weaponsEl) return undefined;

  const controls = document.getElementById('appearance'), note = document.getElementById('appearance-note');
  if (!controls || !note) return undefined;
  const labels = { hair: 'Tóc', face: 'Mặt', robe: 'Màu áo' };
  const names = { hair: ['Kiểu 1', 'Kiểu 2'], face: ['Kiểu 1', 'Kiểu 2'], robe: ['Gốc', 'Xanh ngọc', 'Chàm'] };
  const choices = {} as Record<Part, HTMLSelectElement>;
  for (const part of PARTS) {
    const box = document.createElement('div'), label = document.createElement('label'), select = document.createElement('select');
    label.textContent = labels[part];
    label.htmlFor = select.id = 'hero-' + part;
    select.name = part;
    APPEARANCE[part].forEach((value, i) => select.add(new Option(names[part][i], value)));
    choices[part] = select;
    box.append(label, select);
    controls.append(box);
  }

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
    if (role) role.textContent = weaponRoles[weapon] ?? "";
    const label = DIR_LABELS[dir];
    if (dirLabel) dirLabel.textContent = label;
    const weaponText = weapon === 'Quyền' ? 'tay không (Quyền)' : `cầm ${weapon}`;
    canvas.setAttribute('aria-label', `Nhân vật ${gender} ${weaponText}, nhìn ${label.toLowerCase()}`);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const alt = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(230, 235, 255, 0.5)'; ctx.textAlign = 'center';
      ctx.font = `${18 * sharp}px "Alegreya Sans", sans-serif`;
      ctx.fillText('Nhân vật', canvas.width / 2, canvas.height / 2);
    };
    const set = figureSet(gender, { hair: choices.hair.value, face: choices.face.value, robe: choices.robe.value });
    const file = set + '/idle-0.webp';
    note.hidden = v4.offers(file);
    note.textContent = note.hidden ? '' : 'Lựa chọn sẽ được lưu. Chưa có hình cho diện mạo này.';
    if (!note.hidden) { alt(); return; }
    const pic = new Image();
    pic.src = FOLDER + file;
    void pic.decode().then(() => {
      if (id !== round) return;
      // The figure stands in the middle of its 940 px wide picture and is about 590 px tall.
      const scale = canvas.height * 0.85 / 590;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save(); ctx.translate(canvas.width / 2, canvas.height * 0.95); ctx.scale(dir === 'left' ? -scale : scale, scale);
      ctx.drawImage(pic, -pic.width / 2, -pic.height + 5); ctx.restore();
    }).catch(() => { if (id === round) alt(); });
  };

  controls.addEventListener('change', refresh);
  void v4.whenListed().then(refresh);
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
    setLook() { refresh(); },
    refresh,
  };
}
