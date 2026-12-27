// The landing page (gioi-thieu.html). Text that never changes is in the HTML; this fills the pickers from data.ts.
import { hourAt } from '../server/world-clock';
import { FIGURES, image, REGIONS, SLOTS, WEAPONS } from './data';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
function press(group: HTMLElement, chosen: Element) {
  for (const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === chosen));
}

// The village at three times of day. The page opens on the time it is in the game right now.
type Time = 'sang' | 'chieu' | 'dem';
const timeNow = (hour: number): Time => (hour >= 6 && hour < 16.5 ? 'sang' : hour >= 16.5 && hour < 19 ? 'chieu' : 'dem');
const scenes = $('scenes'), times = $('time');
let wanted: Time = 'sang';
async function showTime(time: Time) {
  wanted = time;
  press(times, times.querySelector(`[data-time=${time}]`)!);
  let picture = scenes.querySelector<HTMLElement>(`picture[data-time=${time}]`);
  if (!picture) {
    const img = el('img', { src: image(`lang-${time}`), alt: '', width: 1600, height: 900 });
    picture = el('picture', { hidden: true }, el('source', { media: '(max-width:700px)', srcset: image(`lang-${time}-doc`) }), img);
    picture.dataset.time = time;
    scenes.append(picture);
  }
  // Swap only once the new picture can be drawn, and only if nobody has picked another time meanwhile.
  await picture.querySelector('img')!.decode().catch(() => {});
  if (wanted !== time) return;
  for (const p of scenes.children) (p as HTMLElement).hidden = p !== picture;
}
times.addEventListener('click', e => {
  const b = (e.target as Element).closest('button');
  if (b) void showTime(b.dataset.time as Time);
});
void showTime(timeNow(hourAt(Date.now())));

const route = $('route');
function showRegion(region: typeof REGIONS[number], button: Element) {
  press(route, button);
  Object.assign($<HTMLImageElement>('mapimage'), { src: image(`map-${region.id}`), alt: `Cảnh ${region.name} trong game` });
  $('mapname').textContent = region.name;
  $('maptext').textContent = region.text;
  $('mapfoes').textContent = `Hồn thú và kẻ địch: ${region.foes.join(', ')}`;
}
for (const region of REGIONS) {
  const button = el('button', { type: 'button' }, el('b', { textContent: region.name }), el('span', { textContent: region.levels }));
  button.onclick = () => showRegion(region, button);
  route.append(button);
}
showRegion(REGIONS[0], route.firstElementChild!);

const arms = $('arms');
function showWeapon(weapon: typeof WEAPONS[number], button: Element) {
  press(arms, button);
  $('armname').textContent = weapon.name;
  $('armnote').textContent = weapon.from;
  $('moves').replaceChildren(...SLOTS.map(([key, label]) =>
    el('div', {}, el('dt', { textContent: label }), el('dd', { textContent: weapon.skills[key] }))));
}
for (const weapon of WEAPONS) {
  const icon = el('img', { src: `${import.meta.env.BASE_URL}assets/hud/${weapon.icon}.webp`, alt: '', width: 64, height: 64 });
  const button = el('button', { type: 'button' }, icon, el('span', { textContent: weapon.name }));
  button.onclick = () => showWeapon(weapon, button);
  arms.append(button);
}
showWeapon(WEAPONS[0], arms.firstElementChild!);

$('figures').append(...FIGURES.map(f => el('li', {},
  el('img', { loading: 'lazy', src: image(`dao-anh-${f.art}`), alt: '', height: 250 }),
  el('b', { textContent: f.name }), el('span', { textContent: f.how }))));
