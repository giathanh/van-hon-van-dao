// Draws the nine sect flags into src/client/co-tong-mon/*.svg. Run: node design/co-tong-mon.ts
// Each emblem follows the "Biểu tượng" section of docs/story/factions/SEC-0x-*.md: change the story first, then the drawing.
import fs from 'node:fs';
import type { Sect } from '../src/server/sects.ts';

const INK = '#261820'; // the outline colour of design/chuan-phong-cach.md
const GOLD = '#e2b64c', GOLD_DARK = '#8d6420', GOLD_LIGHT = '#fbe7a2';

type Hem = 'point' | 'swallow' | 'straight' | 'waves';
interface Flag { file: string; cloth: string; shade: string; trim: string; tassel: string; hem: Hem; emblem: string }

const round = (n: number) => +n.toFixed(1);
const at = (deg: number, r: number) => { const a = (deg - 90) * Math.PI / 180; return `${round(r * Math.cos(a))} ${round(r * Math.sin(a))}`; }; // 0 is up, clockwise
const path = (d: string, fill: string, stroke = INK, width = 2) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
/** A line of `colour` with the dark outline under it. */
const cord = (d: string, colour: string, width: number) => path(d, 'none', INK, width + 3) + path(d, 'none', colour, width);

/** Lower edge of the cloth from right to left, `s` pixels inside it. */
const HEMS: Record<Hem, (s: number) => string> = {
  point: s => `V${116 - s * .4}L60 ${144 - s * 1.25}L${18 + s} ${116 - s * .4}`,
  swallow: s => `V${144 - s * 2.1}L60 ${121 - s * 1.25}L${18 + s} ${144 - s * 2.1}`,
  straight: s => `V${130 - s}H${18 + s}`,
  waves: s => `V${122 - s}Q${91 - s * .7} ${138 - s} 74 ${129 - s}Q60 ${145 - s} 46 ${129 - s}Q${29 + s * .7} ${138 - s} ${18 + s} ${122 - s}`,
};
const clothPath = (hem: Hem, s: number) => `M${18 + s} ${14 + s}H${102 - s}${HEMS[hem](s)}Z`;
/** Where tassels hang. */
const TASSELS: Record<Hem, [number, number][]> = { point: [[60, 143]], swallow: [[19, 142], [101, 142]], straight: [[24, 130], [42, 130], [60, 130], [78, 130], [96, 130]], waves: [[60, 136]] };

const tassel = ([x, y]: [number, number], colour: string) =>
  path(`M${x - 3.5} ${y + 3}L${x - 4.5} ${y + 13}H${x + 4.5}L${x + 3.5} ${y + 3}Z`, colour, INK, 1.5) + `<circle cx="${x}" cy="${y + 2}" r="3.2" fill="${GOLD}" stroke="${INK}" stroke-width="1.5"/>`;

const draw = ({ cloth, shade, trim, tassel: thread, hem, emblem }: Flag) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160" stroke-linejoin="round" stroke-linecap="round">
<defs><linearGradient id="f"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".2" stop-color="#000" stop-opacity=".14"/><stop offset=".42" stop-color="#fff" stop-opacity=".12"/><stop offset=".68" stop-color="#000" stop-opacity=".1"/><stop offset=".84" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".26"/></linearGradient>
<linearGradient id="c" x2="0" y2="1"><stop offset="0" stop-color="${cloth}"/><stop offset="1" stop-color="${shade}"/></linearGradient></defs>
${TASSELS[hem].map(p => tassel(p, thread)).join('')}
${path(clothPath(hem, 0), trim, INK, 2.5)}${path(clothPath(hem, 5), 'url(#c)', GOLD, 1.6)}<path d="${clothPath(hem, 0)}" fill="url(#f)"/>
<path d="M19 20H101" stroke="#000" stroke-opacity=".3" stroke-width="6" stroke-linecap="butt"/>
<g transform="translate(60 72)">${emblem}</g>
${path('M10 9.5H110V16.5H10Z', GOLD_DARK)}<path d="M11 11.6H109" stroke="${GOLD_LIGHT}" stroke-width="1.6"/>
${[30, 60, 90].map(x => path(`M${x - 4} 7.5H${x + 4}V18.5H${x - 4}Z`, trim, INK, 1.5)).join('')}
${[9, 111].map(x => `<circle cx="${x}" cy="13" r="6" fill="${GOLD}" stroke="${INK}" stroke-width="2"/><circle cx="${x - 1.6}" cy="11.2" r="1.7" fill="${GOLD_LIGHT}"/>`).join('')}
</svg>
`;

// A straight sword through three turning rings of wind: the far half of each ring goes behind the blade.
const sword = path('M0 46L-5 38V-20H5V38Z', '#dfe9f0') + path('M0 45V-20H5V38Z', '#9db4c4', 'none', 0)
  + path('M-14 -26Q0 -20 14 -26L12 -19Q0 -14 -12 -19Z', GOLD) + path('M-3 -38H3V-24H-3Z', '#3c4f63') + `<circle cy="-41" r="4" fill="${GOLD}" stroke="${INK}" stroke-width="2"/>`;
const ring = (y: number, w: number, near: boolean) => near
  ? cord(`M${-w} ${y}C${-w} ${y + 10} ${w * .6} ${y + 11} ${w} ${y}`, '#f4fbff', 3.4)
  : cord(`M${-w} ${y}C${-w + 2} ${y - 9} ${w * .3} ${y - 10} ${w * .62} ${y - 5}`, '#a9cfe2', 3) ;
const RINGS: [number, number][] = [[-5, 20], [10, 26], [25, 19]];
const wind = RINGS.map(([y, w]) => ring(y, w, false)).join('') + sword + RINGS.map(([y, w]) => ring(y, w, true)).join('');

// A red blade driven into a cliff.
const blade = `<g transform="rotate(10)">${path('M-5 -22H5C6 -8 13 4 15 26H-5C-9 10 -7 -6 -5 -22Z', '#cf2b2e') + path('M-5 -22H-1C-3 -6 -3 10 0 26H-5C-9 10 -7 -6 -5 -22Z', '#8a141d', 'none', 0) + path('M3.5 -16C5 -4 10 4 11.5 18', 'none', '#ffb09c', 2)
  + path('M-3.5 -40H3.5V-25H-3.5Z', '#3a2420') + path('M-12 -26H12V-21H-12Z', GOLD) + `<circle cy="-44" r="4.5" fill="none" stroke="${INK}" stroke-width="6"/><circle cy="-44" r="4.5" fill="none" stroke="${GOLD}" stroke-width="2.6"/>`}</g>`;
const cliff = blade + path('M-34 40L-32 20L-22 14L-16 20L-9 12L-3 22L4 15L12 21L20 8L30 14L34 40L18 48L0 54L-18 48Z', '#54423c')
  + path('M20 8L30 14L34 40L18 48L22 28ZM-9 12L-3 22L-8 40L-18 48L-14 30Z', '#37292a', 'none', 0) + path('M-28 24L-20 20M8 24L14 26M2 34L10 40', 'none', '#8a7064', 2) + path('M-3 22L-7 30L-2 37M-7 30L-12 33', 'none', '#e0413a', 1.8);

// A halberd that cuts a snowflake in two.
const flakeHalf = (side: 1 | -1) => [30, 90, 150].map(a => `<g transform="rotate(${side * a})">${path('M0 -7V-29M-6 -25L0 -19L6 -25M-5 -16L0 -11L5 -16', 'none', INK, 6)}${path('M0 -7V-29M-6 -25L0 -19L6 -25M-5 -16L0 -11L5 -16', 'none', '#bfe6f7', 3)}</g>`).join('');
const halberd = `<g transform="translate(-8 5) rotate(-5) scale(.86)">${flakeHalf(-1)}</g><g transform="translate(8 5) rotate(5) scale(.86)">${flakeHalf(1)}</g>`
  + path('M-2.4 -18H2.4V46H-2.4Z', '#8d98a3') + path('M0 -46L6 -30L3 -18H-3L-6 -30Z', '#eef3f6')
  + path('M3 -24H8C10 -30 14 -33 18 -34C15 -25 15 -17 18 -8C14 -9 10 -12 8 -18H3Z', '#d5dde3') + path('M-3 -24H-8L-13 -21L-8 -18H-3Z', '#d5dde3')
  + path('M0 -14Q-7 -8 -5 0M0 -14Q6 -7 3 2', 'none', '#d8322f', 2.6);

// A three-legged cauldron within a flame.
const cauldron = path('M0 -46C5 -34 15 -32 15 -21C20 -24 21 -29 20 -34C32 -22 35 -6 32 8C29 24 15 34 0 34C-15 34 -29 24 -32 8C-35 -6 -32 -20 -22 -30C-22 -24 -19 -21 -15 -20C-16 -31 -5 -34 0 -46Z', '#f08a24')
  + path('M0 -30C4 -22 11 -20 12 -10C18 -12 21 -14 22 -18C27 -4 25 14 14 23H-14C-25 14 -27 -2 -20 -16C-18 -12 -15 -10 -11 -10C-11 -20 -3 -22 0 -30Z', '#ffd75a', 'none', 0)
  + path('M-15 16L-19 37H-12L-7 20ZM15 16L19 37H12L7 20ZM-4 20V39H4V20Z', '#5d4326')
  + path('M-16 -7V-16H-9V-7M16 -7V-16H9V-7', 'none', INK, 6) + path('M-16 -7V-16H-9V-7M16 -7V-16H9V-7', 'none', '#9a7136', 3)
  + path('M-21 0C-21 16 -12 23 0 23C12 23 21 16 21 0Z', '#8a6230') + path('M8 2H19C18 14 11 20 2 21C8 16 9 9 8 2Z', '#5d4326', 'none', 0)
  + path('M-24 -7H24V1H-24Z', '#b98a45') + path('M-11 7H-3V12H-8M11 7H3V12H8', 'none', GOLD_LIGHT, 1.8);

// A hand and a paw, palm against pad. Neither holds the other.
const arm = path('M-36 42L-22 18C-21 8 -17 4 -14 -1V-26Q-14 -31 -10 -31V-35Q-9.5 -39 -6 -39Q-1 -39 -1 -34V12C-1 20 -6 24 -11 28L-24 48Z', '#f3cfa6')
  + path('M-10 -31V-6M-5.5 -38V-8', 'none', '#b97f55', 1.6) + path('M-16 2C-20 -3 -23 -9 -22 -13C-19 -16 -15 -13 -13 -7L-9 3', '#f3cfa6') + path('M-38 40L-22 51L-18 44L-33 33Z', '#e9e2cc');
const paw = path('M36 42L30 16C31 2 25 -8 20 -12C20 -19 15 -22 12 -20C11 -26 5 -28 1 -24V14C3 24 8 28 13 32L24 50Z', '#8a5a34') + path('M13 32C8 28 3 24 1 14V-2C7 4 8 18 13 32Z', '#5d3a24', 'none', 0)
  + path('M1 -23Q-1 -33 4 -37Q7 -31 7 -26ZM10 -21Q10 -31 15 -33Q17 -26 16 -20ZM19 -13Q21 -22 26 -23Q26 -16 23 -9Z', '#fbf3dc', INK, 1.8) + path('M19 4L23 9M17 13L22 18M24 20L27 26', 'none', '#c08a55', 2);
const touch = path('M0 -45V-50M-12 -44L-15 -48M12 -44L15 -48', 'none', GOLD_LIGHT, 2.4) + arm + paw;

// A black tortoise shell shaped like a mountain: nine stones round an empty place.
const STONES = Array.from({ length: 9 }, (_, i) => path(`M${at(i * 40 - 17, 12.5)}L${at(i * 40 - 18, 27)}L${at(i * 40 + 18, 27)}L${at(i * 40 + 17, 12.5)}Z`, i % 2 ? '#5d6f6d' : '#748785', '#10181a', 1.6)).join('');
const shell = path('M0 -44L12 -31L20 -33L34 -10L36 12L26 32L10 40H-10L-26 32L-36 12L-34 -10L-22 -29L-13 -27Z', '#222f33')
  + path('M0 -38L9 -27M-28 -10L-20 -22M27 -10L20 -24', 'none', '#5d6f6d', 2) + `<g transform="translate(0 6)">${STONES}<circle r="9" fill="#0b1113" stroke="${GOLD}" stroke-width="1.6"/></g>`;

// A lotus leaf, half green and half purple, afloat on a river.
const wave = (y: number, x: number, colour: string) => cord(`M${-28 + x} ${y}q7 -7 14 0t14 0t14 0t14 0`, colour, 3);
const LEAF = 'M0 -8L-7 -33A33 22 0 1 0 7 -33Z';
const lotus = `<clipPath id="l"><path d="M0 -40H40V20H0Z"/></clipPath>` + path(LEAF, '#5aa548') + `<path d="${LEAF}" fill="#8352a8" clip-path="url(#l)"/>` + path(LEAF, 'none')
  + path('M0 -8L-19 -23M0 -8L-27 -10M0 -8L-18 5', 'none', '#2f6b32', 1.8) + path('M0 -8L19 -23M0 -8L27 -10M0 -8L18 5', 'none', '#4f2a70', 1.8) + `<circle cy="-8" r="3.4" fill="${GOLD}" stroke="${INK}" stroke-width="1.5"/>`
  + wave(24, 1, '#3f9fc0') + wave(34, -1, '#2b7fa6') + wave(44, 1, '#3f9fc0');

// An open eye in the eight trigrams, with a square pupil.
const TRIGRAMS = ['111', '011', '010', '001', '000', '100', '101', '110']; // Fuxi order clockwise from the top, inner line first
const trigrams = TRIGRAMS.map((lines, i) => `<g transform="rotate(${i * 45})">${[...lines].map((whole, n) => `<path d="M-7 ${-25 - n * 4}H${whole === '1' ? 7 : -2}${whole === '1' ? '' : `M2 ${-25 - n * 4}H7`}" stroke="${GOLD}" stroke-width="2.5" stroke-linecap="butt"/>`).join('')}</g>`).join('');
const eye = `<circle r="38" fill="#241640" stroke="${GOLD_DARK}" stroke-width="1.6"/>${trigrams}<circle r="21" fill="#38245f" stroke="${GOLD}" stroke-width="1.6"/>`
  + path('M-19 0Q0 -18 19 0Q0 18 -19 0Z', '#f6efdb') + `<circle r="8" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/>` + path('M-3.5 -3.5H3.5V3.5H-3.5Z', '#1a1030', 'none', 0);

// A full moon hung on seven strings, the seventh of them broken.
const STRINGS = [-24, -16, -8, 0, 8, 16];
const moon = `<circle cy="-2" r="27" fill="#f5ecc8" stroke="${INK}" stroke-width="2"/><path d="M-9 -22A21 21 0 1 0 17 14A25 25 0 0 1 -9 -22Z" fill="#dccb95"/><circle cx="9" cy="-12" r="4" fill="#e6d8a8"/><circle cx="14" cy="1" r="2.4" fill="#e6d8a8"/>`
  + STRINGS.map(x => path(`M${x} -42V42`, 'none', '#2a2f63', 3.4) + path(`M${x} -42V42`, 'none', '#f0cf73', 1.5)).join('')
  + cord('M24 -42V-20Q24 -12 30 -13Q34 -15 31 -19', '#f0cf73', 1.5) + cord('M24 42V22Q23 13 17 15Q14 18 18 20', '#f0cf73', 1.5);

const FLAGS: Record<Sect, Flag> = {
  'Thiên Phong Kiếm Các': { file: 'thien-phong-kiem-cac', cloth: '#4f8db3', shade: '#2c5f86', trim: '#d4e0e8', tassel: '#d4e0e8', hem: 'swallow', emblem: `<g transform="translate(0 -5) scale(.9)">${wind}</g>` },
  'Huyết Nham Đao Môn': { file: 'huyet-nham-dao-mon', cloth: '#dba65a', shade: '#b97a35', trim: '#8a1a20', tassel: '#a8232a', hem: 'point', emblem: cliff },
  'Phá Quân Thương Tông': { file: 'pha-quan-thuong-tong', cloth: '#2b2f38', shade: '#15171d', trim: '#4b525e', tassel: '#c92b2b', hem: 'straight', emblem: halberd },
  'Thiên Công Lô Phủ': { file: 'thien-cong-lo-phu', cloth: '#a3341f', shade: '#6d1b14', trim: '#5d4326', tassel: '#e8892c', hem: 'straight', emblem: cauldron },
  'Vạn Linh Ngự Thú Cốc': { file: 'van-linh-ngu-thu-coc', cloth: '#4a8a45', shade: '#28592f', trim: '#7a5230', tassel: '#c98d4e', hem: 'waves', emblem: touch },
  'Huyền Thuẫn Tông': { file: 'huyen-thuan-tong', cloth: '#b9b5a4', shade: '#8c897c', trim: '#3a474b', tassel: '#3a474b', hem: 'point', emblem: `<g transform="translate(0 -2) scale(.9)">${shell}</g>` },
  'Thanh Hà Dược Cốc': { file: 'thanh-ha-duoc-coc', cloth: '#eef2dc', shade: '#c4dccb', trim: '#2f7f74', tassel: '#7a4a9c', hem: 'waves', emblem: lotus },
  'Thiên Cơ Lâu': { file: 'thien-co-lau', cloth: '#6a4a9e', shade: '#432a72', trim: '#2a1a4a', tassel: '#9a78cc', hem: 'swallow', emblem: `<g transform="translate(0 -7) scale(.84)">${eye}</g>` },
  'Huyền Âm Các': { file: 'huyen-am-cac', cloth: '#2d3670', shade: '#161a42', trim: '#8f9bd6', tassel: '#b9c2ee', hem: 'waves', emblem: moon },
};

const out = new URL('../src/client/co-tong-mon/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
for (const flag of Object.values(FLAGS)) fs.writeFileSync(new URL(`${flag.file}.svg`, out), draw(flag));
