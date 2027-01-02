import { weaponDamageText, truePct, piercePct } from '../server/defense-rules';
import { mountChat } from './chat';
// Game HUD over the canvas. Markup is in index.html, looks are in hud.css.
// Every value goes through textContent, because names and talk come from other players and the server.
import { COOLDOWN_MS, SKILLS, SKILL_STATS, STAFF_HEAL, TOP_LAYER, artifactHealPct, artifactMpPct, healAmount, healSkill, healSkillText, strikeText, realmProgress, tribulationText } from '../server/rules';
import { castStats } from '../server/cast-rules';
import { viNumber } from '../server/vi-format';
import { REALMS, realmOfLevel } from '../server/stats';
import { resolveDamage } from '../server/damage-rules';
import { FIELD, arenaHealPct, fieldReach } from '../server/battlefield';
import { duelDamage, duelHealPct, duelRecordText, inDuel } from '../server/duel-rules';
import { OVER_TIME, overTimeText, splitOverTime, woundOf } from '../server/damage-over-time';
import { areaText } from '../server/skill-area';
import { soulSlots, type SoulSkill } from '../server/soul-skill-rules';
import { DOMAIN, FAMILY_TEXT, canOpenDomain, domainStage, familyOf, realmOf } from '../server/domain-rules';
import { isTower } from '../server/tower-rules';
import { isTribulation, woundText } from '../server/tribulation-rules';
import { baseMap } from '../server/farm-rules';
import { mapSize } from '../server/map-size';
import type { ChannelEntry } from '../server/map-channels';
import { LEGEND, mapTransform, mark, type Mark } from './map-sketch';
import { paintIcon } from './skill-icons';
import { byDevice, onDevice, skillKey, skillTitle } from './keys';
import { Cooldown } from './motion';
import { MOOD_WORDS, portraitUrl } from './portraits';
import type { Mood } from './story-lines';
import { PARTS, loadFolded, questMoved, saveFolded, type Part, type Quest } from './hud-fold';
import { CHAT_LINES_MS, CHAT_REST_MS, loadChatOpen, mayRest, placePicker, saveChatOpen } from './chat-state';
import { keepFocus } from './keep-focus';
import { mapAdvice } from './realm-advice';
import { placeMenu } from './player-menu';
import { Banner, clearTop, findSpot, floorUnder, type Spot } from './announcement';
import type { OnboardingView } from './onboarding';
import { ANNOUNCEMENT_KINDS } from '../server/moderation-rules';

const icons = import.meta.glob<string>('./icon/*.webp', { eager: true, query: '?url', import: 'default' }); // made by design/dong-atlas.py
export const hudIcon = (name: string) => icons[`./icon/${name}.webp`] ?? `assets/hud/${name}.webp`;
const sheet = ['Kiếm', 'Đao', 'Thương', 'Trượng', 'Cung', 'Quạt', 'Bút']; // column order of the weapon2..4 icon sheets
/** Icons of the three attacks, plainest first. */
export const weaponIcons = (weapon: string) => {
  const i = sheet.indexOf(weapon);
  return i < 0 ? ['armor3-5', 'armor4-5', 'icon-quyen'] : [`weapon4-${i}`, `weapon3-${i}`, `weapon2-${i}`];
};

const $ = (id: string) => document.getElementById(id)!;
const put = (node: Element, text: string) => { if (node.textContent !== text) node.textContent = text; };
const make = (tag: string, text = '', cls = '') => { const n = document.createElement(tag); n.textContent = text; n.className = cls; return n; };

/** One line of a conversation. */
export interface Talk { name: string; role: string; realm: string; line: string; reward: string; step: string; face?: string; mood: Mood; more: boolean; nextNpc?: { label: string } }
/** The menu of another player. `buttons` are actions, or with `list` the players to choose from. */
export interface PersonView { title: string; facts?: [string, string][]; list?: boolean; buttons: { id: string; label: string; detail?: string; off?: boolean }[]; note?: string }
/** `run` receives the action name of a pressed HUD button; keys go through the same names. */
export function mountHud(run: (action: string) => void) {
  const hud = $('hud'), sheetBox = $('to'), talk = $('thoai'), prompt = $('goi');
  const choiceBox = $('chon'), bossBar = $('boss'), bigMap = $('ban-lon'), tip = $('giai');
  const onboardingBox = $('onboarding'), onboardingSkip = $('hd-bo');
  onboardingSkip.onclick = () => run('skipOnboarding');
  let highlighted: HTMLElement[] = [], lastOnboarding: OnboardingView | null = null;
  const clearHighlights = () => {
    for (const node of highlighted) node.classList.remove('huong-dan-diem');
    highlighted = [];
  };
  const applyHighlights = (selectors: string[]) => {
    clearHighlights();
    for (const selector of selectors) {
      const node = document.querySelector<HTMLElement>(selector);
      if (node && !node.hidden) {
        node.classList.add('huong-dan-diem');
        highlighted.push(node);
      }
    }
  };
  const renderOnboarding = (view: OnboardingView | null) => {
    lastOnboarding = view;
    if (!view) {
      if (onboardingBox.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      onboardingBox.hidden = true;
      clearHighlights();
      return;
    }
    onboardingBox.hidden = false;
    put($('hd-buoc'), `Hướng dẫn ${view.stepIndex + 1}/${view.total}`);
    put($('hd-ten'), view.title);
    put($('hd-loi'), view.body);
    const bars = [...$('hd-thanh').children];
    bars.forEach((bar, i) => {
      bar.classList.toggle('xong', i < view.stepIndex);
      bar.classList.toggle('dang', i === view.stepIndex);
    });
    applyHighlights(view.selectors);
  };
  const destination = $('destination') as HTMLSelectElement, teleport = $('teleport') as HTMLButtonElement;
  teleport.onclick = () => run('teleport');
  let callTimer = 0;
  type CallKind = 'dungeon' | 'duel';
  const calls = new Map<CallKind, { text: string; yes: string; until: number; answer: (yes: boolean) => void }>();
  const drawCall = () => {
    clearInterval(callTimer);
    for (const [kind, c] of calls) if (c.until <= performance.now()) calls.delete(kind);
    const next = calls.entries().next().value; $('ru').hidden = !next; if (!next) return;
    const [kind, { text, yes, until, answer }] = next, left = Object.assign(make('span'), { id: 'ruconlai' });
    const tick = () => { const s = Math.ceil((until - performance.now()) / 1000); if (s > 0) put(left, String(s)); else drawCall(); };
    const close = (agreed: boolean) => { calls.delete(kind); drawCall(); answer(agreed); };
    $('ruloi').replaceChildren(`${text}. Còn `, left, ' giây.');
    put($('runhan'), yes);
    $('runhan').onclick = () => close(true);
    $('rutu').onclick = () => close(false);
    callTimer = window.setInterval(tick, 250); tick();
  };
  let onPick: (index: number) => void = () => {}, choiceKey = '';
  let weapon = '', beads = -1, ground: HTMLCanvasElement | undefined, paperKey = '', now: any, domainReady = false;
  let countingWound = false;
  const drawGoal = (goal: string) => {
    const seconds = Math.max(0, Math.ceil((Number(now.woundUntil || 0) - Date.now()) / 1000));
    countingWound = seconds > 0;
    // The full penalty is in the character sheet. Keep the countdown readable on narrow screens.
    const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    put($('hudgoal'), isTribulation(now.map) ? 'Né vòng đỏ' : countingWound ? `Bị thương ${clock}` : goal);
  };
  window.setInterval(() => {
    if (now && countingWound) drawGoal(realmProgress(now.realm, now.layer, now.cultivation).goal);
  }, 1000);

  const folded = loadFolded(), foldButton = (part: Part) => hud.querySelector<HTMLElement>(`[data-thu="${part}"]`)!;
  // A closing panel is still drawn for a moment (hud.css), so it has to let go of the keyboard itself.
  for (const panel of [$('system'), sheetBox, talk, bigMap]) new MutationObserver(() => {
    if (panel.hidden && panel.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }).observe(panel, { attributeFilter: ['hidden'] });
  let quest: Quest | undefined;
  const news = (on: boolean) => { const b = foldButton('viec'); b.classList.toggle('moi', on); b.setAttribute('aria-label', on ? 'Bảng nhiệm vụ, có cập nhật mới' : 'Bảng nhiệm vụ'); };
  const showFold = (part: Part) => {
    const b = foldButton(part);
    $(part).classList.toggle('gon', folded[part]); b.setAttribute('aria-expanded', String(!folded[part])); b.title = folded[part] ? 'Mở lại' : 'Thu nhỏ';
    if (part === 'viec' && !folded.viec) news(false);
    if (lastOnboarding) applyHighlights(lastOnboarding.selectors);
  };

  // The fold button of the character lies inside its data-do area, so the nearest of the two wins.
  const press = (e: Event) => (e.target as Element).closest<HTMLElement>('[data-do],[data-thu]');
  const use = (b: HTMLElement) => {
    const part = b.dataset.thu as Part | undefined;
    if (!part) { run(b.dataset.do!); return; }
    folded[part] = !folded[part]; saveFolded(folded); showFold(part);
  };
  // A second finger (the first one steers) never produces a click, so fight buttons act on pointerdown.
  const instant = (b: HTMLElement) => !!b.closest('#chieu,#goi');
  hud.addEventListener('pointerdown', e => { const b = press(e); if (b && instant(b) && e.button === 0) use(b); });
  hud.addEventListener('click', e => { const b = press(e); if (b && (!instant(b) || e.detail === 0)) use(b); });

  const menu = $('menu');
  menu.addEventListener('click', e => { if (press(e)) menu.hidePopover(); });

  // The chat button keeps its place in both states. A hidden chat still receives lines, so the button says when one arrived.
  const chat = $('chat'), chatBtn = $('chattoggle'), emoBox = $('emo');
  let chatOpen = true, restTimer = 0, quietTimer = 0;
  // An open chat nobody uses rests: only its last lines stay (no .mo, see hud.css). A press on them brings the whole frame back.
  // A while after the newest line they leave the map as well (.lang) and only the button is left.
  const showLines = () => { chat.classList.remove('lang'); clearTimeout(quietTimer); quietTimer = window.setTimeout(() => chat.classList.add('lang'), CHAT_LINES_MS); };
  const restChat = () => {
    clearTimeout(restTimer);
    if (chat.classList.contains('mo')) showLines();
    chat.classList.remove('mo'); $('chatlog').scrollTop = $('chatlog').scrollHeight;
  };
  const channels = mountChat(showLines);
  const waitToRest = () => {
    clearTimeout(restTimer);
    restTimer = window.setTimeout(() => {
      const hovered = matchMedia('(hover:hover)').matches && chat.matches(':hover'); // a finger leaves :hover behind
      if (mayRest({ focused: chat.contains(document.activeElement), picking: emoBox.matches(':popover-open'), hovered })) restChat(); else waitToRest();
    }, CHAT_REST_MS);
  };
  const wakeChat = () => { chat.classList.add('mo'); waitToRest(); };
  const store = () => { try { return localStorage; } catch { return undefined; } };
  const setChat = (open: boolean, save = true) => {
    chatOpen = open;
    if (!open) {
      // Closing the picker and dropping the focus lets W A S D and the skill keys work at once. The typed text stays in the box.
      if (emoBox.matches(':popover-open')) emoBox.hidePopover();
      if (chat.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    }
    chat.hidden = !open;
    chatBtn.setAttribute('aria-expanded', String(open));
    channels.toggle(open);
    if (save) saveChatOpen(store(), open);
  };
  // Resting, the button brings the whole chat back; open, it puts the chat away.
  chatBtn.addEventListener('click', () => { setChat(!chatOpen || !chat.classList.contains('mo')); if (chatOpen) wakeChat(); });
  // On click and not on pointerdown: the input appears under the finger, and the same tap would raise the keyboard.
  chat.addEventListener('click', () => {
    if (chat.classList.contains('mo')) return;
    wakeChat();
    if (matchMedia('(hover:hover)').matches) $('chatinput').focus();
  });
  chat.addEventListener('focusin', wakeChat);
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'input']) chat.addEventListener(type, () => { if (chat.classList.contains('mo')) waitToRest(); }, { passive: true });
  // Back to the map, back to playing. A half-written line waits in the box.
  document.addEventListener('pointerdown', e => { if (e.target instanceof HTMLCanvasElement && !emoBox.matches(':popover-open')) restChat(); });
  setChat(loadChatOpen(store()), false);
  chat.classList.add('lang');
  // Runs after the listener in index.html, which first brings the chat back down on touch screens.
  emoBox.addEventListener('beforetoggle', e => {
    if ((e as ToggleEvent).newState !== 'open') return;
    const at = placePicker($('chatrow').getBoundingClientRect(), parseFloat(getComputedStyle(emoBox).width), { width: innerWidth, height: innerHeight });
    Object.assign(emoBox.style, { left: `${at.left}px`, top: `${at.top}px`, maxHeight: `${at.height}px` });
  });

  const tablet = (action: string, key: string, name: string, big = false) => {
    const b = make('button', '', big ? 'bai lon' : 'bai') as HTMLButtonElement, icon = make('span', '', 'hinh');
    b.type = 'button'; b.dataset.do = action; b.dataset.ten = name; b.setAttribute('aria-label', byDevice(`${name}, phím ${key}`, name));
    paintIcon(icon, action, weapon); b.append(icon, make('kbd', key));
    return b;
  };
  // Tooltips in index.html end with their key, as in "Nhân vật (C)".
  const tips = [...hud.querySelectorAll<HTMLElement>('[title]')].map(node => [node, node.title] as const);
  onDevice(() => { for (const [node, title] of tips) node.title = byDevice(title, title.replace(/ \([A-Z]\)$/, '')); });
  PARTS.forEach(showFold); // after the tooltips above were collected: these two words carry no key
  const pill = tablet('pill', 'H', 'Hồi Xuân Đan');
  pill.append(make('em', '0')); pill.classList.add('het');
  // Cooldown covers that are running. A redraw or a reset drops them: no timer or animation outlives its button.
  const calmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const running = new Map<Cooldown, { cover: HTMLElement; spin?: Animation }>();
  const stopCooldowns = () => { for (const cd of [...running.keys()]) cd.cancel(); };
  /** Reduced motion keeps a steady dark cover with the seconds left; otherwise the cover sweeps round. */
  const paintCover = (cd: Cooldown) => {
    const run = running.get(cd); if (!run) return;
    if (calmQuery.matches) { run.spin?.cancel(); run.spin = undefined; run.cover.style.setProperty('--p', '0%'); }
    else if (!run.spin) {
      run.spin = run.cover.animate([{ '--p': `${cd.left / cd.totalMs * 100}%` }, { '--p': '0%' }] as unknown as Keyframe[], cd.left);
      run.cover.style.removeProperty('--p');
    }
  };
  calmQuery.addEventListener('change', () => { for (const cd of running.keys()) paintCover(cd); });
  // The lasting part of `e`, over the skill bar. Redraws of the bar keep the same element.
  const effectChip = make('span', '', 'hieuluc') as HTMLElement;
  effectChip.hidden = true;
  const effectCounts = new Map<boolean, Cooldown>();
  const labels = new Map<boolean, string>();
  function showEffects() {
    effectChip.hidden = !labels.size;
    put(effectChip, [...labels.values()].join(' · '));
  }
  let souls: (SoulSkill | undefined)[] = [];
  const soulOf = (action: string) => action === 'soul1' ? souls[0] : action === 'soul2' ? souls[1] : undefined;
  const drawSkills = () => {
    stopCooldowns();
    const names = SKILLS[weapon] ?? {};
    const domain = domainReady ? tablet('domain', '5', 'Lĩnh Vực') : undefined;
    const soulButtons = souls.slice(0, 2).flatMap((s, i) => {
      if (!s) return [];
      const button = tablet('soul' + (i + 1), String(6 + i), s.name);
      const icon = button.querySelector<HTMLElement>('.hinh')!;
      icon.style.background = ['#3d4b90', '#346432', '#74482e', '#17676b'][s.trait];
      icon.classList.add('hon-ky');
      icon.textContent = ['Kích', 'Chậm', 'Hộ', 'Phá'][s.slot - 1];
      return [button];
    });
    $('chieu').replaceChildren(
      tablet('normal', skillKey('normal'), names.normal), tablet('q', skillKey('q'), names.q), tablet('w', skillKey('w'), names.w),
      tablet('e', skillKey('e'), names.e), tablet('r', skillKey('r'), names.r, true), ...(domain ? [domain] : []), ...soulButtons, effectChip,
      make('span', '', 'cach'), tablet('artifact', 'G', 'Pháp bảo'), pill);
    if (lastOnboarding) applyHighlights(lastOnboarding.selectors);
  };
  onDevice(() => { if (weapon) drawSkills(); });
  /** What a button of the skill bar does, in numbers of this character. */
  const castOf = (action: string) => weapon && Object.hasOwn(SKILL_STATS, action) ? castStats(now ?? { weapon }, action) : undefined;
  const facts = (action: string): [string, string][] => {
    const s = castOf(action), wait = action === 'domain' ? DOMAIN.cooldownMs : s?.cooldown ?? COOLDOWN_MS[action];
    const soul = soulOf(action);
    if (soul) return [['Vòng', String(soul.slot)], ['Tác dụng', inDuel(now) ? 'Chỉ tính đòn chính, bỏ phẩm hoàn' : soul.text], ['Hồi chiêu', String(soul.cooldown / 1000).replace('.', ',') + ' giây']];
    if (action === 'pill') return [['Tác dụng', 'hồi khí huyết'], ['Luyện ở', 'Túi đồ']];
    if (action === 'domain') {
      const stage = domainStage(realmOf(now ?? {}));
      const family = familyOf(now?.yiJing);
      return [
        ['Tác dụng', `Mở Lĩnh Vực: ${FAMILY_TEXT[family]}`],
        ['Bán kính', stage ? String(stage.radius) : '—'],
        ['Kéo dài', stage ? `${stage.durationMs / 1000} giây` : '—'],
        ['Hồi chiêu', `${DOMAIN.cooldownMs / 1000} giây`],
        ['Cảnh giới yêu cầu', 'Thiên Tượng'],
        ...(now?.yiJing ? [] : [['Ý Cảnh', 'Chưa chọn: đang dùng tính chất mặc định'] as [string, string]]),
      ];
    }
    const heals = (pct: number): [string, string] => ['Hồi khí huyết', now ? `${healAmount(now.maxHp, pct)} (${viNumber(pct)}% tối đa)` : `${pct}% tối đa`];
    const staff = action === 'r' && weapon === 'Trượng';
    const e = action === 'e' ? healSkill(weapon) : undefined;
    // Among players a skill is worth something else, and does nothing besides.
    const arenaHeal = now?.map === FIELD ? arenaHealPct : inDuel(now) ? duelHealPct : undefined;
    if (s && arenaHeal) {
      const pct = arenaHeal(weapon, action, s.multiplier), damage = now?.map === FIELD ? resolveDamage({ weapon, skill: action, power: now.power, bonus: now.bonus }).finalDamage : duelDamage(weapon, action, s.multiplier);
      return [pct === undefined ? ['Sát thương', String(damage)] : ['Hồi khí huyết', `${healAmount(now!.maxHp, pct)} (riêng mình)`], ['Linh lực', s.mp ? String(s.mp) : 'không tốn'],
        ['Hồi chiêu', `${(wait / 1000).toLocaleString('vi')} giây`], ...(pct === undefined ? [['Tầm', String(fieldReach(action))] as [string, string]] : []), ...(s.notes ?? [])];
    }
    const heal = staff || !!e;
    const rows: [string, string][] = s ? [heal ? heals(s.healPct) : ['Sát thương', `${resolveDamage({ weapon, skill: action, power: now?.power ?? 0, bonus: now?.bonus ?? 0, multiplier: s.multiplier }).finalDamage} (gốc ${s.damage} + ${s.scalePct}% sức mạnh${s.multiplier === 1 ? '' : `, × ${viNumber(s.multiplier)}`})`], ['Linh lực', s.mp ? String(s.mp) : 'không tốn']]
      : [['Tác dụng', `dùng ${now?.artifact ?? 'pháp bảo'}`], ...(now ? [heals(artifactHealPct(now.artifact))] : [])];
    if (action === 'artifact' && now && artifactMpPct(now.artifact)) rows.push(['Hồi linh lực', artifactMpPct(now.artifact) + '% tối đa']);
    if (s) rows.push(['Vũ khí', weaponDamageText(weapon)]);
    if (truePct(weapon, action)) rows.push(['Chân thương', truePct(weapon, action) + '% bỏ qua phòng thủ']);
    if (piercePct(weapon, action)) rows.push(['Xuyên giáp', piercePct(weapon, action) + '%']);
    if (staff) rows.push(['Mục tiêu', `Bản thân và tối đa ${STAFF_HEAL.allies} đồng đội gần nhất`],
      ['⏳ Chờ nhận lại', `${wait / 1000} giây nếu hồi từ ${STAFF_HEAL.lockPct}% máu tối đa`]);
    if (s && woundOf(weapon, action)) {
      const { first, ticks } = splitOverTime(resolveDamage({ weapon, skill: action, multiplier: s.multiplier, power: now?.power ?? 0, bonus: now?.bonus ?? 0 }).finalDamage);
      rows.splice(1, 0, ['Lên quái', `${first} ngay, rồi ${ticks.reduce((a, b) => a + b, 0)} trong ${ticks.length * OVER_TIME.everyMs / 1000} giây`]);
    }
    const extra = e ? healSkillText(e) : [strikeText(weapon, action, s?.drainPct), overTimeText(weapon, action), areaText(weapon, action, !!now?.inDomain)].filter(Boolean).join('. '); if (extra) rows.push(['Thêm', extra]);
    if (wait) rows.push(['Hồi chiêu', `${(wait / 1000).toLocaleString('vi')} giây`]);
    if (s?.range) rows.push(['Tầm', String(now?.map === FIELD && !heal ? fieldReach(action) : s.range)]);
    rows.push(...(s?.notes ?? []));
    rows.push(['Cảnh giới yêu cầu', REALMS[0]]); // every skill is open from the first realm
    return rows;
  };
  const explain = (b: HTMLElement | null) => {
    tip.hidden = !b; if (!b) return;
    const list = make('dl');
    for (const [k, v] of facts(b.dataset.do!)) {
      const row = make('div');
      row.append(make('dt', k), make('dd', v));
      list.append(row);
    }
    const slot = b.dataset.do!;
    tip.replaceChildren(make('h3', Object.hasOwn(SKILL_STATS, slot) ? skillTitle(slot, b.dataset.ten!) : b.dataset.ten!), list);
    const r = b.getBoundingClientRect();
    tip.classList.remove('rong');
    if (tip.offsetHeight + 24 > r.top) tip.classList.add('rong');
    const w = tip.offsetWidth;
    tip.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2)) + 'px';
    tip.style.bottom = Math.min(innerHeight - tip.offsetHeight - 10, innerHeight - r.top + 14) + 'px';
  };
  const skillAt = (e: Event) => (e.target as Element).closest<HTMLElement>('.bai');
  let holding = 0;
  $('chieu').addEventListener('pointerover', e => { if (e.pointerType === 'mouse') explain(skillAt(e)); });
  $('chieu').addEventListener('pointerleave', () => { clearTimeout(holding); explain(null); });
  $('chieu').addEventListener('focusin', e => { if ((e.target as Element).matches(':focus-visible')) explain(skillAt(e)); });
  $('chieu').addEventListener('focusout', () => explain(null));
  $('chieu').addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { const b = skillAt(e); clearTimeout(holding); holding = window.setTimeout(() => explain(b), 450); } }); // a held finger reads, a tap fights
  for (const end of ['pointerup', 'pointercancel']) $('chieu').addEventListener(end, e => { if ((e as PointerEvent).pointerType !== 'mouse') { clearTimeout(holding); explain(null); } });
  $('chu-giai').replaceChildren(...LEGEND.map(([kind, text]) => {
    const row = make('li'), c = document.createElement('canvas'); c.width = c.height = 44; mark(c.getContext('2d')!, kind, 22, 22, 11); row.append(c, text); return row;
  }));
  const drawBeads = () => {
    let svg = '<circle cx="72" cy="72" r="62" fill="none" stroke="#4a2c1c" stroke-width="18"/>'; // numbers only, no outside text
    for (let i = 0; i < TOP_LAYER; i++) {
      const angle = i / TOP_LAYER * 2 * Math.PI - Math.PI / 2, x = 72 + 62 * Math.cos(angle), y = 72 + 62 * Math.sin(angle);
      const now = i === Math.floor(beads), r = now ? 8 : 5.8;
      svg += `<circle cx="${x}" cy="${y}" r="${r}" fill="${i < Math.floor(beads) ? '#d9a93f' : '#8f7350'}"/>`;
      if (now) svg += `<clipPath id="day"><rect x="${x - r}" y="${y + r - 2 * r * (beads - i)}" width="${2 * r}" height="${2 * r}"/></clipPath>`
        + `<circle cx="${x}" cy="${y}" r="${r}" fill="#d9a93f" clip-path="url(#day)"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#e8f0e8" stroke-width="2"/>`;
    }
    $('hat').innerHTML = svg;
  };
  const drawSheet = (me: any) => {
    put($('toname'), 'Nhân vật');
    const list = make('dl');
    // `trung`: also told by the frame around the portrait, so phones leave it out here (hud.css)
    const twice = ['Đạo hiệu', 'Cảnh giới', 'Tu vi', 'Độ kiếp cần', 'Khí huyết', 'Linh lực', 'Linh Thạch'];
    for (const [label, value] of [['Đạo hiệu', me.name], ['Cảnh giới', realmText(me)], ['Tu vi', Number(me.cultivation ?? 0).toLocaleString('vi')], ['Độ kiếp cần', tribulationText(me.realm)], ['Binh khí', me.weapon], ['Pháp bảo', me.artifact],
      ['Khí huyết', `${me.hp}/${me.maxHp}`], ['Linh lực', `${me.mp}/${me.maxMp}`], ['Tốc độ', Math.round(me.speed)], ['Linh Thạch', Number(me.spiritStones ?? 0).toLocaleString('vi')],
      ['Chiến công', me.honor], ['Vấn Kiếm Đài', me.duels || duelRecordText(undefined)], ['Trọng thương độ kiếp', woundText(Number(me.woundUntil) || 0)]]) {
      if (value === '') continue; // no tribulation in the last stage
      const row = make('div');
      row.classList.toggle('trung', twice.includes(label));
      row.append(make('dt', label), make('dd', String(value)));
      list.append(row);
    }
    $('tobody').replaceChildren(list);
  };
  // The menu of another player, or the list to pick from when several stand on one spot.
  const personBox = $('nguoi'), personFacts = make('dl'), personSet = make('div'), personNote = make('p');
  $('nguoithan').append(personFacts, personSet, personNote);
  let factsKey = '', buttonsKey = '', onPerson: (id: string) => void = () => {};
  const realmText = (me: any) => `${me.realm}, tầng ${me.layer}`;

  // The admins' announcement: a strip under whatever stands at the top, and one line in the system chat.
  const banner = $('announce'), live = $('announce-live'), body = $('announce-body'), more = $('announce-more');
  const obstacles = [$('minh'), $('treo'), bossBar, hud.querySelector<HTMLElement>('.phai')!, chat, chatBtn];
  const controls = [$('chieu'), hud.querySelector<HTMLElement>('.muc')!];
  const boxesOf = (list: HTMLElement[]) => list.filter(o => !o.hidden && o.getClientRects().length).map(o => o.getBoundingClientRect());
  let spot: Spot | undefined, spotKey = '';
  const fitMore = () => {
    more.hidden = true;
    more.hidden = body.scrollHeight <= body.clientHeight + 1;
  };
  const placeBanner = () => {
    if (banner.hidden || hud.hidden) return;
    const above = boxesOf(obstacles), below = boxesOf(controls);
    const key = JSON.stringify([innerWidth, innerHeight, body.textContent, ...[...above, ...below].map(b => [b.left, b.top, b.right, b.bottom].map(Math.round))]);
    if (key === spotKey) return;
    spotKey = key;
    const opened = banner.classList.contains('mo'), scrolled = body.scrollTop;
    banner.classList.remove('mo', 'gon');
    banner.style.cssText = '';
    const home = banner.getBoundingClientRect(), screen = { width: innerWidth, height: innerHeight };
    const put = (s: { left: number; top: number; width: number }) => {
      banner.style.left = s.left + 'px'; banner.style.top = s.top + 'px'; banner.style.width = s.width + 'px'; banner.style.transform = 'none';
    };
    const heightAt = (width: number) => { put({ left: home.left, top: home.top, width }); fitMore(); return banner.offsetHeight; };
    spot = findSpot(home, screen, above, below, heightAt);
    if (!spot) { banner.classList.add('gon'); spot = findSpot(home, screen, above, below, heightAt); }
    if (!spot) {
      // No free place at all: keep the boss bar and the skills clear.
      const top = clearTop(home, home.top, boxesOf([bossBar]));
      const floor = floorUnder(home, below, innerHeight);
      spot = { left: home.left, width: home.width, top, room: Math.max(home.height, floor - 8 - top) };
    }
    put(spot);
    fitMore();
    banner.style.setProperty('--room', spot.room + 'px');
    if (opened) { banner.classList.add('mo'); more.hidden = false; body.scrollTop = scrolled; }
  };
  const announcer = new Banner({
    show(a, kind) {
      banner.dataset.kind = a.kind;
      $('announce-kind').textContent = kind; $('announce-text').textContent = a.text;
      banner.hidden = false; spotKey = ''; placeBanner();
      body.scrollTop = 0;
    },
    hide() {
      if (banner.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      banner.hidden = true;
    },
    speak(text) { live.textContent = text; },
    aside(on) { banner.classList.toggle('nhuong', on); },
    expand(on) {
      banner.classList.toggle('mo', on);
      more.textContent = on ? 'Thu gọn' : 'Xem thêm';
      more.setAttribute('aria-expanded', String(on));
      body.scrollTop = 0;
      if (on) body.tabIndex = 0; else body.removeAttribute('tabindex');
    },
  }, channels.announce, ANNOUNCEMENT_KINDS, store);
  $('announce-close').onclick = () => announcer.close();
  more.onclick = () => announcer.toggle();
  window.addEventListener('resize', placeBanner);
  void document.fonts?.ready.then(() => { spotKey = ''; placeBanner(); });

  let defeatTimer: number | undefined;
  const defeatNews = $('defeat-news');
  return {
    channels,
    defeat(message: string) {
      clearTimeout(defeatTimer);
      defeatNews.textContent = message;
      defeatNews.hidden = false;
      defeatTimer = window.setTimeout(() => { defeatNews.hidden = true; }, 8000);
    },
    show() { hud.hidden = false; },
    /** Back to the state before the first player, for the login screen. */
    reset() {
      hud.hidden = talk.hidden = sheetBox.hidden = prompt.hidden = $('treo').hidden = $('danduong').hidden = bossBar.hidden = bigMap.hidden = tip.hidden = personBox.hidden = true;
      renderOnboarding(null);
      this.choices([]);
      this.mapChannel(0);
      quest = undefined; news(false);
      stopCooldowns(); this.effect(0);
      weapon = ''; beads = -1; domainReady = false; // the next update() redraws both, which also drops running cooldowns
      clearTimeout(defeatTimer); defeatNews.hidden = true;
      channels.reset();
      announcer.reset();
    },
    onboarding(view: OnboardingView | null) { renderOnboarding(view); },
    /** WorldState.announcement: shows a new one, takes down one that ended. */
    announce(raw: string | undefined) { announcer.update(raw); },
    warning(on: boolean) { announcer.warning(on); },
    update(me: any) {
      now = me;
      const p = realmProgress(me.realm, me.layer, me.cultivation);
      put($('hudname'), me.name); put($('hudrealm'), realmText(me));
      drawGoal(p.goal);
      const timer = $('trial-clock');
      timer.hidden = !isTribulation(me.map) || !me.trialSeconds;
      if (!timer.hidden) {
        put(timer, `${me.trialSeconds}s`);
        timer.classList.toggle('trial-urgent', me.trialSeconds <= 5);
      }
      put($('hudstones'), Number(me.spiritStones ?? 0).toLocaleString('vi'));
      const portrait = hudIcon(me.gender === 'nữ' ? 'portrait4-1' : 'portrait4-0'), img = $('chandung') as HTMLImageElement;
      if (img.getAttribute('src') !== portrait) img.src = portrait;
      for (const [id, value, max] of [['hp', me.hp, me.maxHp], ['mp', me.mp, me.maxMp]] as [string, number, number][]) {
        put($(id + 'text'), `${value}/${max}`);
        $(id + 'fill').style.transform = `scaleX(${max ? Math.max(0, Math.min(1, value / max)) : 0})`;
      }
      if (p.beads !== beads) { beads = p.beads; drawBeads(); }
      const ready = !canOpenDomain(me);
      const active = me.soulBook && me.map !== FIELD ? soulSlots(me) : undefined;
      if (me.weapon !== weapon || ready !== domainReady || (active ? active !== souls : souls.length)) { souls = active ?? []; weapon = me.weapon; domainReady = ready; drawSkills(); }
      if (!sheetBox.hidden) drawSheet(me);
      for (const b of $('chieu').querySelectorAll<HTMLElement>('.bai')) b.classList.toggle('can', me.mp < (castOf(b.dataset.do!)?.mp ?? 0));
    },
    skillRefused(skill: string, text: string) {
      const tab = $('chieu').querySelector(`[data-do="${skill}"]`);
      tab?.animate([{ boxShadow: 'inset 0 0 0 3px #ffe9a8' }, { boxShadow: 'none' }], 350);
      put($('skill-live'), text);
    },
    /** Starts when the server confirms the skill, so a miss shows no cooldown. */
    cooldown(skill: string) {
      const ms = skill === 'domain' ? DOMAIN.cooldownMs : soulOf(skill)?.cooldown ?? castOf(skill)?.cooldown ?? COOLDOWN_MS[skill], tab = $('chieu').querySelector(`[data-do="${skill}"]`);
      if (!ms || !tab) return;
      for (const [cd, run] of running) if (run.cover.parentElement === tab) cd.cancel();
      tab.querySelector('.hoi')?.remove();
      const cover = make('span', '', 'hoi') as HTMLElement;
      tab.append(cover);
      const cd: Cooldown = new Cooldown(ms, {
        now: () => performance.now(), alive: () => cover.isConnected,
        paint: label => { put(cover, label); paintCover(cd); },
        finish: () => { running.get(cd)?.spin?.cancel(); running.delete(cd); cover.remove(); },
      });
      running.set(cd, { cover }); cd.start();
    },
    /** The server shortened these cooldowns. */
    cutCooldowns(skills: string[], ms: number) {
      for (const skill of skills) {
        const tab = $('chieu').querySelector(`[data-do="${skill}"]`);
        for (const [cd, run] of running) if (run.cover.parentElement === tab) { run.spin?.cancel(); run.spin = undefined; cd.shorten(ms); } // the sweep starts over with the time left now
      }
    },
    /** The lasting part of `e` has `ms` left; 0 takes it down. */
    effect(ms: number, party?: boolean) {
      if (party === undefined && !ms) {
        for (const count of effectCounts.values()) count.cancel();
        return;
      }
      const key = !!party;
      effectCounts.get(key)?.cancel();
      if (!ms) return;
      const name = party ? 'Khiên đội' : SKILLS[weapon]?.e ?? '';
      const count: Cooldown = new Cooldown(ms, {
        now: () => performance.now(), alive: () => !hud.hidden,
        paint: (_label, left) => { labels.set(key, name + ' ' + Math.ceil(left / 1000) + ' giây'); showEffects(); },
        finish: () => {
          if (effectCounts.get(key) !== count) return;
          effectCounts.delete(key); labels.delete(key); showEffects();
        },
      });
      effectCounts.set(key, count); count.start();
    },
    pills(n: number) { put(pill.querySelector('em')!, String(n)); pill.classList.toggle('het', !n); },
    /** What the auto-farm is doing and has earned; nothing hides the strip. */
    auto(a?: { time: string; note: string; kills: number; cultivation: number; stones: number; perHour: number; hunt: string }) {
      $('treo-nut').setAttribute('aria-pressed', String(!!a));
      $('treo').hidden = !a; if (!a) return;
      const n = (x: number) => x.toLocaleString('vi'), [time, note, gained, rate, hunt] = $('treo').children;
      put(time, `Treo máy ${a.time}`); put(note, a.note);
      put(gained, `Hạ ${n(a.kills)} quái · +${n(a.cultivation)} tu vi`); put(rate, `+${n(a.stones)} Linh Thạch · ${n(a.perHour)} tu vi/giờ`); put(hunt, `Săn hôm nay: ${a.hunt}`);
    },
    /** `known` is false for the stand-in text shown before the story has loaded. */
    quest(title: string, objective: string, progress = '', known = true) {
      const next = known ? { title, progress } : undefined;
      if (next && folded.viec && questMoved(quest, next)) news(true);
      quest = next;
      const [name, text, step] = $('viec').children;
      put(name, title); put(text, objective); put(step, progress);
    },
    /** `realm` is the one to have here, '' where nothing fights. */
    place(name: string, advice: string) { put($('hudmap'), name); put($('banten'), advice ? `${name} · ${advice}` : name); $('hudmap').title = advice && advice[0].toUpperCase() + advice.slice(1); },
    /** The map channel beside the map's name; 0 where a map has none. */
    mapChannel(channel: number) {
      const b = $('hudkenh'); b.hidden = !channel;
      if (channel) { put(b, `Kênh ${channel}`); b.setAttribute('aria-label', `Kênh ${channel} của bản đồ này, bấm để đổi kênh`); } else this.closeMapChannels();
    },
    /** The answer of the server to a press on it: every open channel, to pick one. */
    mapChannels(list: ChannelEntry[], pick: (channel: number) => void) {
      const box = $('kenh'), at = $('hudkenh').getBoundingClientRect(); if (!list.length || !at.width) return;
      $('kenhds').replaceChildren(...list.map(c => {
        const b = make('button', '', 'phu') as HTMLButtonElement;
        b.type = 'button'; b.disabled = c.here || c.count >= c.limit;
        b.append(make('b', `Kênh ${c.channel}`), make('span', `${c.count}/${c.limit} người${c.friends ? ', có đồng đội' : ''}`), make('em', c.here ? 'Đang ở đây' : c.count >= c.limit ? 'Đã đầy' : ''));
        b.onclick = () => { box.hidePopover(); pick(c.channel); };
        return b;
      }));
      if (!box.matches(':popover-open')) box.showPopover();
      // Under the name, or as high as the screen needs.
      Object.assign(box.style, { left: `${Math.max(8, Math.min(at.right, innerWidth - 8) - box.offsetWidth)}px`, top: `${Math.max(8, Math.min(at.bottom + 6, innerHeight - 8 - box.offsetHeight))}px` });
    },
    closeMapChannels() { const box = $('kenh'); if (box.matches(':popover-open')) box.hidePopover(); },
    time(text: string, weather: string, events: string) { put($('hudtime'), text); put($('hudtroi'), weather); put($('hudsk'), events); $('hudsk').hidden = !events; },
    /** `info` drops the F key: there is nothing to press. */
    prompt(text: string, info = false) { prompt.hidden = !text; prompt.classList.toggle('tin', info); if (text) put(prompt.lastElementChild!, text); },
    /** An invitation with the seconds left. Without `c` it goes away, without `kind` all of them do. One is shown at a time, the next after it. */
    call(kind?: CallKind, c?: { text: string; yes: string; ms: number }, answer: (yes: boolean) => void = () => {}) {
      if (!kind) calls.clear(); else if (c) calls.set(kind, { ...c, until: performance.now() + c.ms, answer }); else calls.delete(kind);
      drawCall();
    },
    /** Buttons above the prompt for places that offer more than one action. */
    choices(list: { label: string }[], pick: (index: number) => void = () => {}) {
      onPick = pick;
      const key = list.map(x => x.label).join('|');
      if (key === choiceKey) return;
      choiceKey = key; choiceBox.hidden = !list.length;
      choiceBox.replaceChildren(...list.map((x, i) => {
        const b = make('button', x.label, 'lam') as HTMLButtonElement; b.type = 'button';
        b.onclick = () => onPick(i);
        return b;
      }));
    },
    /** Shows or refreshes the menu of another player beside `at` on the page; nothing closes it. Buttons are redrawn only when they change, so a refresh never swallows a press. */
    person(v?: PersonView, at = { x: 0, y: 0 }, pick: (id: string) => void = () => {}) {
      if (!v) { personBox.hidden = true; return; }
      onPerson = pick;
      const facts = JSON.stringify(v.facts ?? []), buttons = JSON.stringify([v.list, v.buttons]);
      put($('nguoiten'), v.title);
      if (facts !== factsKey) {
        factsKey = facts;
        personFacts.replaceChildren(...(v.facts ?? []).map(([label, value]) => { const row = make('div'); row.append(make('dt', label), make('dd', value)); return row; }));
      }
      if (buttons !== buttonsKey) {
        buttonsKey = buttons;
        const restore = keepFocus(personSet);
        personSet.className = v.list ? 'muc-nguoi mot-cot' : 'muc-nguoi';
        personSet.replaceChildren(...v.buttons.map(x => {
          const b = make('button', x.label, 'phu') as HTMLButtonElement; b.type = 'button'; b.disabled = !!x.off;
          if (x.detail) b.append(make('small', x.detail));
          b.onclick = () => onPerson(x.id);
          return b;
        }));
        restore();
      }
      personFacts.hidden = !v.facts; personNote.hidden = !v.note; put(personNote, v.note ?? '');
      personBox.hidden = false;
      const floor = Math.min(innerHeight, $('chieu').getBoundingClientRect().top); // never over the skills
      personBox.style.maxHeight = `${Math.max(80, floor - 16)}px`;
      const spot = placeMenu(at, { width: personBox.offsetWidth, height: personBox.offsetHeight }, { width: innerWidth, floor });
      personBox.style.left = spot.left + 'px'; personBox.style.top = spot.top + 'px';
    },
    onPersonClose(close: () => void) { $('nguoidong').onclick = close; },
    /** Opens the chat on the private conversation with a friend, with nothing standing over it. */
    chatWith(name: string) {
      $('system').hidden = sheetBox.hidden = true;
      setChat(true); wakeChat(); channels.talkTo(name);
    },
    realm: realmText,
    talk(t: Talk) {
      put($('thoainame'), t.name); put($('thoairole'), t.role); put($('thoailine'), t.line);
      put($('thoaicanh'), t.realm); $('thoaicanh').hidden = !t.realm;
      put($('thoaithuong'), t.reward); $('thoaithuong').hidden = !t.reward; put($('thoaibuoc'), t.step); $('thoaibuoc').hidden = !t.step;
      const face = t.face ? portraitUrl(t.face, t.mood) : undefined, img = $('thoaianh') as HTMLImageElement;
      $('thoaimat').hidden = !face;
      if (face && img.getAttribute('src') !== face) img.src = face;
      img.alt = face ? `${t.name}, vẻ ${MOOD_WORDS[t.mood]}` : '';
      put($('thoaitiep'), byDevice(t.more ? 'Tiếp (F)' : 'Kết thúc (F)', t.more ? 'Tiếp' : 'Kết thúc'));
      const nav = $('thoaidi');
      nav.hidden = !t.nextNpc;
      put(nav, t.nextNpc?.label ?? '');
      talk.hidden = false;
    },
    nav(text?: string) {
      const box = $('danduong');
      box.hidden = !text;
      if (text) put($('danduong-ten'), text);
    },
    talkProtection(text: string, renew = false) {
      put($('thoaibaove'), text);
      $('thoaihan').hidden = !renew;
    },
    get covered() { return !$('system').hidden || !sheetBox.hidden || !bigMap.hidden; },
    warnHit() {
      for (const panel of [$('system'), sheetBox, bigMap]) {
        if (!panel.hidden) panel.animate([{ outline: '4px solid #ff754d', outlineOffset: '-4px' }, { outline: '4px solid transparent', outlineOffset: '-4px' }], 1100);
      }
    },
    get talking() { return !talk.hidden; },
    endTalk() { talk.hidden = true; },
    toggleSheet(me: any) {
      sheetBox.hidden = !sheetBox.hidden;
      if (!sheetBox.hidden) { $('system').hidden = true; drawSheet(me); } // both stand on the menu bar
    },
    closeSheet() { sheetBox.hidden = true; },
    /** The nearest boss that is awake on this map, or nothing. */
    boss(m?: { name: string; map: string; level: number; hp: number; maxHp: number }) {
      bossBar.hidden = !m;
      if (m) {
        put($('bossten'), m.name); put($('bosscanh'), isTower(m.map) ? `Tầng ${m.level}` : `${realmOfLevel(m.level)}, cấp ${m.level}`);
        put($('bosshp'), `${Math.max(0, Math.ceil(m.hp)).toLocaleString('vi')} / ${m.maxHp.toLocaleString('vi')}`);
        $('bossmau').style.transform = `scaleX(${Math.max(0, Math.min(1, m.hp / m.maxHp))})`;
      }
      placeBanner();
    },
    toggleMap(open = bigMap.hidden) {
      bigMap.hidden = !open; tip.hidden = true;
      if (open) { $('destination-hint').hidden = true; destination.replaceChildren(); teleport.disabled = true; run('destinations'); }
    },
    destinations(maps: { id: string; name: string; realm: string }[]) {
      destination.replaceChildren(...maps.map(({ id, name, realm }) => new Option(realm ? `${name} (${mapAdvice(id, realm)})` : name, id)));
      $('destination-hint').hidden = !!maps.length;
      if (!maps.length) destination.add(new Option('Chưa có điểm đến', ''));
      teleport.disabled = destination.disabled = !maps.length;
    },
    destination: () => destination.value,
    /** `key` names the look of the map: a new one draws the paper again. The round map follows the player, the large one shows all. */
    minimap(me: any, state: any, key: string, paper: (w: number, h: number) => HTMLCanvasElement) {
      const map = mapSize(me.map);
      if (key !== paperKey) {
        paperKey = key; ground = paper(1200, Math.round(1200 * map.height / map.width));
        $('lon').style.aspectRatio = `${map.width} / ${map.height}`;
      }
      const here = (o: any) => o.map === me.map || o.map === baseMap(me.map); // portals and people of the farm carry its bare name
      const all: [Mark, any][] = [];
      const add = (list: any, kind: (o: any) => Mark | undefined) => list.forEach((o: any) => { const k = here(o) && kind(o); if (k) all.push([k, o]); });
      add(state.portals, () => 'gate'); add(state.monsters, o => o.alive && !o.hidden ? o.boss ? 'boss' : 'monster' : undefined); add(state.players, o => o === me ? undefined : 'player'); add(state.npcs, () => 'npc');
      all.push(['me', me]);
      const draw = (canvas: HTMLCanvasElement, wide: boolean) => {
        const w = Math.round(canvas.clientWidth * devicePixelRatio), h = Math.round(canvas.clientHeight * devicePixelRatio); if (!w || !h) return;
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        const g = canvas.getContext('2d')!, { k, ox, oy } = mapTransform(w, h, map, wide ? undefined : me), size = (wide ? 6 : 4) * devicePixelRatio;
        g.fillStyle = '#2b2018'; g.fillRect(0, 0, w, h); g.drawImage(ground!, ox, oy, map.width * k, map.height * k);
        for (const [kind, o] of all) mark(g, kind, ox + o.x * k, oy + o.y * k, kind === 'me' ? size * 1.15 : size);
        if (!wide) return;
        g.font = `700 ${15 * devicePixelRatio}px "Alegreya Sans"`; g.textAlign = 'center'; g.lineWidth = 4 * devicePixelRatio; g.lineJoin = 'round';
        for (const [kind, o] of all) {
          const text = kind === 'gate' ? o.realm ? `${o.label} (${mapAdvice(o.to, o.realm)})` : o.label : kind === 'npc' || kind === 'boss' ? o.name : ''; if (!text) continue;
          const half = g.measureText(text).width / 2 + 6, x = Math.max(half, Math.min(w - half, ox + o.x * k));
          const at = oy + o.y * k, above = (kind === 'gate' || at > h - 32 * devicePixelRatio) && at > 32 * devicePixelRatio;
          const y = at + (above ? -14 : 24) * devicePixelRatio;
          g.strokeStyle = '#f3e6c4'; g.strokeText(text, x, y); g.fillStyle = kind === 'boss' ? '#8e1f16' : '#2a1a10'; g.fillText(text, x, y);
        }
      };
      draw($('nho') as HTMLCanvasElement, false);
      if (!bigMap.hidden) draw($('lon') as HTMLCanvasElement, true);
    },
  };
}
