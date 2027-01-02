import { skillRows } from './skill-panel';
import { soulRingRows } from './soul-ring-panel';
import { confirmAction } from './confirm-action';
import { isTribulation } from '../server/tribulation-rules';
import type { Activity } from '../server/activity-spots';
import { gameAudio } from './game-audio';
// Panel behind the menu bar: every tab sits in one centered popup. Plain lists and buttons over the REST API.
// Every value goes through textContent, because names, mails and listings are typed by other players.

import { donateOpen } from './donate/status';
import type { DailyQuest } from '../server/daily-quests';
import { MARKET_CATEGORIES } from '../server/market-rules';
import { viNumber } from '../server/vi-format';
import { REPORT_REASONS } from '../server/moderation-rules';
import { BEAST_MAX_LEVEL, REALMS, VALID_ORIGINS, VALID_YI_JING, MOUNT_SPEED_PCT, ORIGINS, YI_JING, type CultivationBonus, beastBonus } from '../server/stats';
import { TOWER_PRIZE_RANKS, TOWER_REALM, TOWER_TIME_MS } from '../server/tower-rules';
import { dungeonNote, type DropSource } from '../server/drops';
import { DROP_GEAR, GEAR, GEAR_MAX_PLUS, GEAR_SLOTS, GRADES, SHARDS_PER_PIECE, SUPPLIES, enhanceCost, gearNeed, gearRefusal, gradeRank, leftToday, shardOf, stonesShort, type DropGear, type GearSlot, type Piece } from '../server/shop-rules';
import { HONOR_PRICES, RITUAL_GOAL, honorLeft } from '../server/guild-rules';
import { FASHION, notForSale } from '../server/fashion-rules';
import { drawHero } from './hero-preview';
import { hudIcon, weaponIcons } from './hud';
import { paintIcon } from './skill-icons';
import { KEYS, byDevice, isTouch, onDevice, type KeyRow } from './keys';
import { keepFocus } from './keep-focus';
import { COUNTERS, SHELVES, tabIcon } from './tab-icons';
import { sectFlag } from './sect-flags';
import { HERO, innerTabs, panelRoute, panelTabs, type PanelName, type PanelView } from './panel-navigation';
import { forgetTrying, renderWardrobe, type Wardrobe } from './fashion-panel';
import { AUTO_SKILLS, HEAL_STEPS, PILL_STEPS, loadSettings, saveSettings, type Settings } from './auto-farm';
import { BODY_BONES, BODY_STARS, CAVE_SEED_COST, HUNT_OVER_PCT, SKILLS, artifactHealPct, artifactMpPct, bodyLack, bodyStoneCost, bridgeLack, cultivationShown, huntDailyCap, huntText, tribulationLack, TOP_LAYER, pillRefusal, tribulationText, dungeonLevel } from '../server/rules';
import { daoAnhName } from '../server/dao-anh';
import { SECTS, currentSect, sectRank, schoolOf, SCHOOLS, SECT_TASKS_PER_DAY, SECT_TASK_REWARD, SECT_CREDIT } from '../server/sects';
import { FARM_ART, ITEM_ART, PRODUCT_ART } from './farm-art';
import { MOUNT_ART, WING_ICONS, daoAnhFace } from './looks';
import { portraitUrl } from './portraits';
import { artUrl } from './repo-art';
import { nextNpcFor } from './npc-nav';
import { SCENES } from './story-lines';
import { MAPS, NPCS } from '../server/world';
const MAP_NAMES: Record<string, string> = Object.fromEntries(Object.entries(MAPS).map(([k, v]) => [k, v.name]));
import { ANIMALS, CROPS, FARM_PRICES, FERTILIZE_COST, MILK_TASK_GOAL, MILK_TASK_REWARD, PEN_SIZE, PLOTS, animalSellValue, beastStage, cropStage, expandCost, todayKey, type Farm } from '../server/farm-rules';

/** `act` sends a room message instead of calling the API. `quiet` is a secondary button, `on` marks the choice already taken,
 *  `run` stays on this machine; it returns true, or what to report, when the list has to be drawn again.
 *  `off` disables it and `why` tells the player what is missing. Set `off` only when the data at hand proves the server would refuse. */
/** `price` stands on the button only; the message about the outcome leaves it out. */
type Action = { label: string; price?: string; body?: Record<string, unknown>; quiet?: boolean; on?: boolean; off?: boolean; why?: string; confirm?: string }
  & ({ path: string; act?: undefined; run?: undefined } | { path?: undefined; act: [string, string?]; run?: undefined } | { path?: undefined; act?: undefined; run: (press: (action: string) => void, open: (tab: PanelName) => void) => boolean | string | void });
type Field = { name: string; label: string; type?: 'number' | 'email' | 'password'; options?: string[]; optional?: boolean; value?: string; max?: number };
type ItemKind = 'Nguyên liệu' | 'Đan dược' | 'Nông sản' | 'Mảnh' | 'Khác';
/** `needs` are the ingredients of a recipe: what is in the bag against what one batch takes. */
type Item = { name: string; icon: string; badge?: string; text: string; empty?: boolean; kind?: ItemKind; needs?: [name: string, have: number, need: number][]; actions?: Action[] };
type Shelf = typeof SHELVES[number];
type Friends = { friends: { name: string; online: boolean }[]; incoming: string[]; outgoing: string[]; saved: string[]; blocked?: string[] };
/** One thing in the panel. `half` cards sit two to a line, `show` ones with a large picture because the look is what is chosen; `chips` are the choices under the text,
 * `steps` what can be changed next, each with its own price and button, or `left` in place of the button. `skill` shows the icon of that skill instead of a picture, `flag` is the address of a sect flag in place of the icon.
 * `facts` are short lines of a name and its value. An action that is `off` shows its `why` as plain text, or its label when that says it all: no dead buttons. */
type Card = { liveActions?: (player: { map: string; dungeonSeconds: number; dungeonChestState: string }) => Action[]; title: string; text?: string; icon?: string; flag?: string; tag?: string; on?: boolean; half?: boolean; show?: boolean; meters?: [label: string, have: number, need: number][]; chips?: Action[]; actions?: Action[]; skill?: [slot: string, weapon: string]; steps?: { title: string; text: string; action?: Action; left?: string }[]; facts?: [name: string, value: string][] };
/** A quest: how far it is and what it pays on the left, the one thing to do next on the right. A reward that can be taken is `ready`.
 * `left` says what is missing when the game has no place to send the player to, `over` that the reward is taken: neither is a button. */
type Task = { task: string; text?: string; meters?: [label: string, have: number, need: number][]; rewards?: string[]; ready?: boolean; over?: string; actions?: Action[]; left?: string };
type Row =
  | { bag: Record<Shelf, Item[]> }
  | { contacts: Friends }
  | { audio: true }
  | { keys: KeyRow[] }
  | { wardrobe: Wardrobe; stones?: number } // with `stones` it sells, without it is the closet
  | { lookTabs: true }
  | { sheet: Sheet }
  | { head: string; note?: string }
  | { rank: number; title: string; text: string; value: string; on?: boolean }
  | Card
  | Task
  | { form: string; note?: string; path: string; fields: Field[]; submit: string; unitPrice?: number; stock?: Record<string, number>; prices?: Record<string, number[]> };

const MENU_ART = import.meta.glob<string>('./menu/*.{webp,svg}', { eager: true, query: '?url', import: 'default' }); // the .webp ones are made by design/anh-hud.py
const MENU_ICONS: Record<string, string> = {
  'Cửa hàng': 'cua-hang', 'Tông bang': 'tong-bang', 'Khác': 'khac',
  'Cài đặt': 'phim-tat', 'Treo máy': 'treo-may', 'Tài khoản': 'tai-khoan',
};
type Sheet = { name: string; realm: string; layer: number; gender: string; weapon: string; title: string; titles: string[]; equipment: Record<string, Piece | undefined> };

/** The trial tower, the goal after the last realm (issue #242). */
function towerCard(realm: string, layer: number, t: any): Card {
  const about = `Một Tháp Linh mỗi tầng, hạ trong ${TOWER_TIME_MS / 1000} giây. Không giới hạn lượt, không thưởng Linh Thạch hay tu vi. Qua tầng 5, 10, 20 nhận ngoại hình; danh hiệu tháp từ tầng 5.`;
  if (realm !== TOWER_REALM || layer !== 9) return { title: 'Tháp Thử Thách', icon: 'ui2-2', tag: 'Chưa mở', text: `Mở khi đạt ${TOWER_REALM} tầng 9.` };
  return { title: 'Tháp Thử Thách', icon: 'ui2-2', tag: t.best ? `Kỷ lục tầng ${t.best}` : undefined,
    text: `${about} Mùa ${t.seasonName}: tầng ${t.seasonBest}.${t.title ? ` Danh hiệu tháp: ${t.title}.` : ''}${t.won.length ? ` Lọt hạng thưởng: ${t.won.join(', ')}.` : ''}`,
    actions: [
      { label: 'Leo tầng mới', act: ['tower', 'next'] as [string, string] },
      ...(t.best ? [{ label: 'Đánh lại kỷ lục', act: ['tower', 'best'] as [string, string], quiet: true }] : []),
      { label: 'Rời tháp', act: ['tower', 'leave'] as [string, string], quiet: true },
      ...(t.won.length ? [{ label: 'Nhận thưởng mùa', path: '/tower/claim' }] : []),
    ] };
}

const auth = () => (window as any).__auth as { token?: string; sessionId?: string } | undefined;
/** Receives the outcome of an action: what was pressed, what came of it, and whether it worked. */
export type Report = (label: string, text: string, ok: boolean) => void;
/** Who asked for an action and where the outcome goes. */
export type Ask = { label: string; report: Report };
/** For actions pressed on the HUD, outside the panel. */
export const logReport: Report = (label, text) => (window as any).__sysLog?.(`${label}: ${text}`);

class ConnectionError extends Error {}

export async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (auth()?.token ?? '') },
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  }).catch(() => { throw new ConnectionError(method === 'GET'
    ? 'Không kết nối được máy chủ. Hãy kiểm tra mạng.'
    : 'Mất kết nối. Hãy kiểm tra kết quả trước khi thực hiện lại.'); });
  const data = await res.json().catch(() => {
    if (!res.ok) return {};
    throw new ConnectionError('Không nhận được kết quả từ máy chủ. Hãy kiểm tra lại.');
  });
  if (!res.ok) throw new Error(data.error || `Máy chủ báo lỗi ${res.status}`);
  return data;
}
const get = (path: string) => call('GET', path);
export const me = async () => (await get('/auth/character')).character;

const ICONS: Record<string, string> = { 'Linh Thảo': 'item4-2', 'Linh Ngư': 'item4-5', 'Thú Cốt': 'item4-6', 'Hồi Xuân Đan': 'item4-0', 'Ngưng Khí Đan': 'item4-1',
  'Trúc Cơ Đan': 'item2-1', 'Kết Đan Hoàn': 'item2-0', 'Nguyên Anh Đan': 'item3-0' };
const MATERIALS: Record<string, string> = { 'Linh Thảo': 'Dùng để luyện đan và rèn đồ.', 'Linh Ngư': 'Dùng để luyện đan.', 'Thú Cốt': 'Dùng để luyện Cổ Thần thể. Cứ hạ 3 quái được 1, đánh chung thì tính theo phần sát thương.' };
const SUPPLY_USE: Record<string, string> = { 'Hồi Xuân Đan': 'Hồi đầy khí huyết và linh lực.', 'Linh Thảo': 'Dùng để luyện đan và rèn đồ.', 'Linh Ngư': 'Dùng để luyện đan.' };
const HOA_PHAM = ['Làm thợ điêu khắc', 'Mở quán trà', 'Dạy học sơn thôn', 'Ngắm tuyết hóa phàm'];
const cultivationLabel = (name: string, b: CultivationBonus) => [name, b.atk && '+' + b.atk + ' công', b.hp && '+' + b.hp + ' HP', b.mp && '+' + b.mp + ' MP'].filter(Boolean).join(' ');
const artifactLabel = (name: string) => name + ' · ' + artifactHealPct(name) + '% HP' + (artifactMpPct(name) ? ' + ' + artifactMpPct(name) + '% MP' : '');
const ARTIFACTS = ['Nghịch Mệnh Châu', 'Phá Hồn Tiên', 'Phong Tiên Ấn'];
/** Gear looks better at +4 and again at +8. */
const GEAR_ICONS: Record<string, string[]> = { armor: ['armor4-2', 'armor2-3', 'armor3-3'], boots: ['armor3-4', 'armor4-4', 'armor2-4'], ring: ['armor3-8', 'armor4-10', 'armor3-10'] };
const gearIcon = (slot: string, plus = 0) => GEAR_ICONS[slot][plus >= 8 ? 2 : plus >= 4 ? 1 : 0];
const BEAST_ICONS: Record<string, string> = { 'Văn Thú': 'beast4-5', 'Lôi Oa': 'beast2-11' };
const beastRows = (b: { beasts: any[]; activeBeast: string }): Row[] => b.beasts.map((x): Row => {
  const { atk, hp } = beastBonus({ beasts: [x], activeBeast: x.name }), active = x.name === b.activeBeast;
  const maxed = Math.floor(Number(x.level) || 1) >= BEAST_MAX_LEVEL;
  return { title: x.name, icon: BEAST_ICONS[x.name], tag: active ? 'Đang theo' : undefined, on: active,
    text: `Cấp ${x.level}${maxed ? ' (tối đa chỉ số)' : ''} · ${x.stage} · thân mật ${x.intimacy}${atk || hp ? ` · +${atk} công, +${hp} HP` : ''}`, actions: [
    { label: 'Cho ăn', path: '/life/beasts/feed', body: { name: x.name } },
    ...(active ? [] : [{ label: 'Cho theo', path: '/life/beasts/active', body: { name: x.name }, quiet: true }])] };
});
const BAR_ICONS: Record<string, string> = { 'Nhiệm vụ': 'ui4-10', 'Túi đồ': 'ui4-7', 'Nhân vật': 'ui4-11' };
const BEASTS: Record<string, string> = { 'Bò': 'bo', 'Gà': 'ga', 'Heo': 'heo', 'Dê': 'de' };
const menuArt = (name: string) => MENU_ART[`./menu/${MENU_ICONS[name]}.webp`] ?? MENU_ART[`./menu/${MENU_ICONS[name]}.svg`];
/** `weapon` is the class of the player; on the market a dropped weapon fits anybody and shows as a sword. */
const dropIcon = (x: DropGear, weapon = 'Kiếm') => x.slot === 'weapon' ? weaponIcons(weapon)[2] : gearIcon(x.slot, 10);
const itemIcon = (name: string) => ICONS[name] ?? ITEM_ART[name] ?? (Object.hasOwn(DROP_GEAR, name) ? dropIcon(DROP_GEAR[name]) : 'item4-10');
const SHARDS = new Set(Object.values(DROP_GEAR).map(x => shardOf(x.grade)));
/** What a piece adds next to the one worn in its slot. */
const compareGear = (x: DropGear, worn?: Piece) => {
  const part = (unit: string, now = 0, next = 0) => (next || now ? `+${next} ${unit} (đang đeo +${now})` : '');
  return [part('công', worn?.atk, x.atk), part('HP', worn?.hp, x.hp)].filter(Boolean).join(', ');
};
/** The dropped pieces in the bag: wear one, sell it on the market, or break it into a shard. */
const dropItems = (c: any): Card[] => {
  const have: Record<string, number> = c.state.inventory ?? {};
  return Object.values(DROP_GEAR).filter(x => have[x.name] > 0).map((x): Card => {
    const worn: Piece | undefined = c.state.equipment[x.slot], refusal = gearRefusal(x, c.realm, worn, c.layer), body = { item: x.name };
    return { title: x.name, icon: dropIcon(x, c.weapon), tag: `×${have[x.name]}`,
      text: `${GEAR_SLOTS[x.slot]} ${x.grade}, mặc từ ${gearNeed(x)}. ${compareGear(x, worn)}. Chưa mặc thì bán được ở Khác > Chợ.`,
      actions: [
        { label: 'Mặc', path: '/extras/equipment/wear', body, off: !!refusal, why: refusal, confirm: `Mặc ${x.name}? Món này sẽ gắn với nhân vật${worn ? ` và thay hẳn ${worn.name}` : ''}, cấp cường hóa giữ nguyên.` },
        { label: 'Phân giải (+1 mảnh)', path: '/extras/equipment/dismantle', body, quiet: true, confirm: gradeRank(x) > gradeRank(worn) ? `${x.name} tốt hơn món đang đeo. Vẫn phân giải?` : undefined }] };
  });
};

const NOTHING = { quests: 0, story: 0, friends: 0, mail: 0 };
const mountIcon = (name: string) => artUrl(MOUNT_ART[name]);
const wingIcon = (name: string) => WING_ICONS[name];

type Counter = typeof COUNTERS[number];
let counter: Counter = 'Trang phục'; // kept while the list reloads after a purchase
let lookShelf: 'Đạo Ảnh' | 'Thời trang' = 'Đạo Ảnh'; // which half of Ngoại hình is showing
/** The button of the menu bar follows every start and stop of the auto-farm. */
const farming = () => document.getElementById('treo-nut')!.getAttribute('aria-pressed') === 'true';
const toShop = (to: Counter, label = 'Mở Cửa hàng'): Action => ({ label, quiet: true, run: (_press, open) => { counter = to; open('Cửa hàng'); } });
const wardrobeOf = (c: any): Wardrobe => ({ owned: c.state.fashion?.owned ?? [], worn: c.state.fashion?.worn ?? {}, gender: c.gender, weapon: c.weapon });
/** A button that is off, with the reason under the card, as soon as there is one. */
const buy = (label: string, path: string, body: Record<string, unknown>, why: string, quiet = false): Action => ({ label, path, body, quiet, off: !!why, why });
/** The price stands on the button, or beside the name when the player cannot buy it yet. */
const sale = (price: number, path: string, body: Record<string, unknown>, why: string): Pick<Card, 'tag' | 'actions'> =>
  why ? { tag: `${viNumber(price)} Linh Thạch`, actions: [buy('Mua', path, body, why)] } : { actions: [{ ...buy('Mua', path, body, ''), price: `${viNumber(price)} Linh Thạch` }] };
/** What the game sells, by counter. `c` is the character as the server has it right now. */
const SHOP: Record<Counter, (c: any, stones: number) => Row[] | Promise<Row[]>> = {
  'Trang phục': (c, stones) => [{ wardrobe: wardrobeOf(c), stones }],
  'Trang bị': (c, stones) => GRADES.flatMap((grade): Row[] => {
    const goods = Object.entries(GEAR).filter(([, x]) => x.grade === grade);
    if (!goods.length) return []; // the grades above only drop
    return [{ head: grade, note: `từ ${gearNeed(goods[0][1])}, giữ nguyên cấp cường hóa` }, ...goods.map(([id, x]): Row => {
      const worn: Piece | undefined = c.state.equipment[x.slot], refusal = gearRefusal(x, c.realm, worn, c.layer), have = worn?.name === x.name;
      return { half: true, title: x.name, icon: x.slot === 'weapon' ? weaponIcons(c.weapon)[gradeRank(x) - 1] : GEAR_ICONS[x.slot][gradeRank(x) - 1], on: have, tag: have ? 'Đang đeo' : undefined,
        text: `${GEAR_SLOTS[x.slot]}. ${compareGear(x, worn)}.`, ...(have ? {} : sale(x.price, '/shop/buy', { id }, refusal || stonesShort(x.price, stones))) };
    })];
  }).concat({ title: 'Bậc cao hơn Địa phẩm', text: 'Không bán ở đây. Quái và boss từ Xích Sa Mạc trở đi làm rơi, xem tỉ lệ ở quầy Đồ rơi.' }),
  'Đồ rơi': async c => {
    const { sources } = await get('/extras/equipment/drops') as { sources: DropSource[] }, have: Record<string, number> = c.state.inventory ?? {};
    return [{ title: 'Trang bị rơi từ quái', facts: [
      ['Hạ quái', 'Có tỉ lệ ra một món ngẫu nhiên trong bốn món của bậc.'],
      ['Đánh chung', 'Mỗi con ra nhiều nhất một món, gây sát thương càng nhiều càng dễ nhận.'],
      ['Bí cảnh', 'Bậc đồ theo cảnh giới của người thấp nhất trong đội, tỉ lệ nhân theo số người vào.'],
      ['Món thừa', `Phân giải ở Nhân vật > Trang bị được 1 mảnh, ${SHARDS_PER_PIECE} mảnh đổi một món tự chọn.`]] },
      ...GRADES.flatMap((grade): Row[] => {
        const goods = Object.values(DROP_GEAR).filter(x => x.grade === grade), from = sources.filter(s => s.grade === grade);
        if (!goods.length) return []; // sold, not dropped
        const shard = shardOf(grade), shards = have[shard] ?? 0;
        return [{ head: grade, note: `mặc từ ${gearNeed(goods[0])}` },
          { title: 'Tỉ lệ mỗi lần hạ', tag: `Có ${shards} mảnh`, facts: [...new Set(from.map(s => s.place))].map(place => [place, from.filter(s => s.place === place).map(s => `${s.monster} ${s.chance.toLocaleString('vi')}%`).join(', ')]) },
          ...goods.map((x): Row => {
            const worn: Piece | undefined = c.state.equipment[x.slot], on = worn?.name === x.name;
            return { half: true, title: x.name, icon: dropIcon(x, c.weapon), on, tag: on ? 'Đang đeo' : have[x.name] ? `Có ${have[x.name]}` : undefined, text: `${GEAR_SLOTS[x.slot]}. ${compareGear(x, worn)}.`,
              actions: [buy(`Đổi ${SHARDS_PER_PIECE} mảnh`, '/extras/equipment/exchange', { item: x.name }, shards < SHARDS_PER_PIECE ? `Còn thiếu ${SHARDS_PER_PIECE - shards} ${shard}` : '', true)] };
          })];
      })];
  },
  'Vật phẩm': (c, stones) => [{ head: 'Đan dược và nguyên liệu', note: 'có thêm lượt lúc nửa đêm' }, ...Object.entries(SUPPLIES).map(([id, x]): Row => {
    const left = leftToday(id, c.state.shop);
    return { title: id, icon: itemIcon(id), tag: `${viNumber(x.price)} Linh Thạch`, meters: [['Còn lượt hôm nay', left, x.daily]], text: `${SUPPLY_USE[id]} Đang có ${c.state.inventory[id] ?? 0}.`, actions: [
      buy('Mua 1', '/shop/buy', { id, quantity: 1 }, left ? stonesShort(x.price, stones) : 'Hết lượt hôm nay'),
      ...(left >= 5 && stones >= x.price * 5 ? [buy(`Mua 5 (${x.price * 5} Linh Thạch)`, '/shop/buy', { id, quantity: 5 }, '', true)] : [])] };
  })],
  'Thú cưỡi': async (c, stones) => {
    const m = await get('/extras/mounts');
    const rows = (list: Record<string, number>, owned: string[], icon: (name: string) => string): Row[] => Object.entries(list).map(([name, price]) => {
      const has = owned.includes(name); // the API puts away what is already owned, so those get no button here
      return { half: true, show: true, title: name, icon: icon(name), on: has, tag: has ? 'Đã có' : undefined, ...(has ? {} : sale(price, '/extras/mounts/buy', { name }, stonesShort(price, stones))) };
    });
    return [{ head: 'Thú cưỡi', note: 'Cùng tăng ' + MOUNT_SPEED_PCT + '% tốc độ, chỉ khác ngoại hình' }, ...rows(m.mounts, c.state.mounts, mountIcon), { head: 'Cánh', note: 'tốc độ +15%' }, ...rows(m.wings, c.state.wings, wingIcon)];
  },
};

const tradeItem = (c: { state: { inventory?: Record<string, number> } }): Field => ({
  name: 'item', label: 'Vật phẩm', options: Object.keys(c.state.inventory ?? {}).filter(name => Number(c.state.inventory?.[name]) > 0),
});

type Listing = { id: string; item_name: string; price: number; quantity: number; seller_character_id: string; seller_name: string };
const newMarketFilters = () => ({ search: '', category: 'Tất cả', sort: 'Mới nhất' });
let marketFilters = newMarketFilters();
const recentPrices = (prices?: number[]) => prices?.length
  ? `Đơn giá đã bán (mới nhất trước): ${prices.map(viNumber).join(' · ')} Linh Thạch.` : 'Chưa có giá đã bán.';
function visitActivity(kind: Activity): Action {
  const label = { fish: 'Tới bến câu', herb: 'Tới Linh Thảo', encounter: 'Tìm kỳ ngộ' }[kind];
  return { label, run: () => { window.dispatchEvent(new CustomEvent('cuutieu-activity', { detail: kind })); } };
}

type QuestReward = { reward: number; cultivationGain: number };
const pays = (x: QuestReward) => [`+${viNumber(x.reward)} Linh Thạch`, `+${viNumber(x.cultivationGain)} tu vi`];
const GATHER: Record<string, Activity> = { 'Linh Thảo': 'herb', 'Linh Ngư': 'fish' };
/** In a list of quests the way there is the secondary button: the bright one takes a reward. */
const goTo = (kind: Activity): Action => ({ ...visitActivity(kind), quiet: true });
const openTab = (label: string, tab: PanelName): Action => ({ label, quiet: true, run: (_press, open) => open(tab) });
/** Where each daily quest is done. A hunt has no spot of its own: the monsters are all over the map that its title names. */
const DAILY_PLACES: Partial<Record<DailyQuest['id'], Action>> = {
  fish: goTo('fish'), plant: openTab('Tới Động phủ', 'Động phủ'), craft: openTab('Tới Luyện đan', 'Luyện đan'), dungeon: openTab('Tới Bí cảnh', 'Hoạt động'),
};

let mailPage = 0;
let lastTribulation = ''; // told again on the tribulation card, as the scene takes the panel away
const UI_SIZES = [100, 115, 130];
const UI_SIZE_KEY = 'cuutieu-ui-size';
function applyUiSize(size: number) {
  const root = document.documentElement;
  if (size === 100 || !UI_SIZES.includes(size)) {
    delete root.dataset.uiSize;
    root.style.removeProperty('--ui-scale');
    return;
  }
  root.dataset.uiSize = String(size);
  root.style.setProperty('--ui-scale', String(size / 100));
}

const TABS: Record<PanelView | 'Đạo Ảnh' | 'Thời trang' | 'Thú cưỡi', (stones: () => number) => Promise<Row[]>> = {
  'Chính tuyến': async () => {
    const story = await get('/progression/story');
    const lesson = story.lesson;
    const nextNpc = !story.awaitClaim && nextNpcFor({ chapter: lesson ? 2 : story.chapter, claimable: story.claimable, scenes: SCENES, npcs: NPCS, mapNames: MAP_NAMES });
    const upcoming: (QuestReward & { name: string; realm: string; unlock?: string })[] = lesson ? [{ ...story, name: story.current }, ...story.upcoming] : story.upcoming;
    return [
      { task: lesson?.name ?? (story.chapter > story.total ? story.current : `Chương ${story.chapter}: ${story.current}`), ready: story.claimable,
        text: lesson ? `${lesson.objective}. ${lesson.detail}` : story.objective ? `${story.objective}. Nên có ${story.realm}.` : 'Đã xong toàn bộ chính tuyến.',
        meters: [['Chương', lesson ? 2 : Math.min(story.chapter, story.total), story.total]], rewards: lesson || !story.objective ? undefined : pays(story),
        actions: [
          ...(story.claimable ? [{ label: 'Nhận thưởng chương', path: '/progression/story/claim' }] : []),
          ...(story.chapter === 5 && !story.claimable ? [goTo('herb')] : []),
          ...(nextNpc ? [{ label: `Đi tới ${nextNpc.npcName}`, quiet: true, run: () => { window.dispatchEvent(new CustomEvent('cuutieu-goto-npc', { detail: nextNpc })); } }] : []),
        ] },
      ...(upcoming.length ? [{ head: 'Các chương sắp tới', note: 'thưởng khi hoàn thành' }] : []),
      ...upcoming.map((x, i): Row => ({ rank: story.chapter + i + (lesson ? 0 : 1), title: x.name, text: `Nên có ${x.realm} · +${viNumber(x.cultivationGain)} tu vi${x.unlock ? ` · mở Đạo Ảnh ${x.unlock}` : ''}`, value: `+${viNumber(x.reward)} Linh Thạch` })),
    ];
  },
  'Hằng ngày': async () => {
    const [q, c] = await Promise.all([get('/extras/quests'), me()]);
    const daily = q.daily.map((task: DailyQuest & QuestReward): Row => {
      const done = task.done >= task.goal, go = DAILY_PLACES[task.id];
      return { task: task.title, rewards: pays(task), meters: [['', task.done, task.goal]], ...(task.claimed ? { over: 'Đã nhận' }
        : done ? { ready: true, actions: [{ label: 'Nhận thưởng', path: '/extras/quests/claim', body: { kind: 'daily', id: task.id, stamp: q.stamp } }] }
        : go ? { actions: [go] } : { left: `Còn ${task.goal - task.done} lượt` }) };
    });
    const weekly = (): Row => {
      const x = q.weekly, kills = x.kills - x.doneKills, herbs = x.herbs - x.doneHerbs;
      return { task: 'Nhiệm vụ tuần', rewards: pays(x), meters: [['Hạ quái', x.doneKills, x.kills], ['Linh Thảo', x.doneHerbs, x.herbs]], ...(x.claimed ? { over: 'Đã nhận' }
        : herbs > 0 ? { actions: [goTo('herb')] } : kills > 0 ? { left: `Còn ${kills} quái` }
        : { ready: true, actions: [{ label: 'Nhận thưởng', path: '/extras/quests/claim', body: { kind: 'weekly' } }] }) };
    };
    const school = schoolOf(c.state.sect), checkin = c.state.checkin, checkedIn = checkin?.last === q.stamp;
    const turns = c.state.sectTasks?.day === q.stamp ? c.state.sectTasks.count : 0;
    /** One of the two sect quests: hand the goods in, or see what is missing and where it grows. */
    const handIn = (title: string, item: string, amount: number, body?: Record<string, unknown>) => {
      const have: number = c.state.inventory?.[item] ?? 0, spot = GATHER[item];
      return { title, text: `${amount} ${item}, đang có ${viNumber(have)}`, ...(have >= amount ? { action: { label: 'Nộp', path: '/social/sect/task', body } }
        : spot ? { action: goTo(spot) } : { left: `Còn thiếu ${amount - have}` }) };
    };
    return [
      { task: 'Điểm danh', text: `Đi liền nhiều ngày, thưởng càng lớn (tối đa 7).${checkedIn ? ` Đã liền ${checkin.streak} ngày.` : ''}`,
        ...(checkedIn ? { over: 'Đã nhận' } : { ready: true, actions: [{ label: 'Điểm danh', path: '/extras/checkin' }] }) },
      { head: 'Nhiệm vụ ngày', note: 'Đổi lúc 0h (giờ Việt Nam)' }, ...daily,
      { head: 'Tuần và tông môn' }, weekly(),
      school ? { title: currentSect(c.state.sect), flag: sectFlag(c.state.sect), tag: sectRank(c.state.sectContribution),
        text: `Mỗi lượt +${SECT_CREDIT} cống hiến, +${viNumber(SECT_TASK_REWARD)} Linh Thạch.`, meters: [['Lượt hôm nay', turns, SECT_TASKS_PER_DAY]],
        steps: turns >= SECT_TASKS_PER_DAY ? [] : [handIn('Nộp linh thảo', 'Linh Thảo', 2), handIn(school.task, school.item, school.amount, { school: c.state.sect })] }
        : { title: 'Nhiệm vụ tông môn', icon: 'ui4-3', tag: 'Chưa mở', text: 'Bái nhập tông môn ở Tông bang > Tông môn để mở.' },
    ];
  },
  'Hoạt động': async () => {
    const today = await get('/extras/activities'), c = await me(), have: Record<string, number> = c.state.inventory ?? {};
    return [
      { task: 'Tu vi từ câu cá, hái thảo, kỳ ngộ', text: 'Đủ mức hôm nay thì vẫn làm được, chỉ không thêm tu vi.', meters: [['Đã nhận hôm nay', today.used, today.cap]] },
      { head: 'Thu thập', note: 'Tới Sương Khẩu, chạm nút tương tác hoặc nhấn F. Mỗi lần chờ 5 giây, mỗi cây mọc lại sau 30 giây.' },
      { half: true, title: 'Câu cá', icon: 'item4-5', text: `Linh Ngư, đang có ${have['Linh Ngư'] ?? 0}.`, actions: [visitActivity('fish')] },
      { half: true, title: 'Hái linh thảo', icon: 'item4-2', text: `Linh Thảo, đang có ${have['Linh Thảo'] ?? 0}.`, actions: [visitActivity('herb')] },
      { head: 'Phiêu lưu' },
      { title: 'Kỳ ngộ', icon: 'item4-10', text: `Nhận tu vi, có khi thêm Linh Thạch. Chờ 60 giây. Còn ${today.stoneLeft}/${today.stoneLimit} lần có thể nhận Linh Thạch.`, actions: [visitActivity('encounter')] },
      { title: 'Bí cảnh', icon: 'ui2-2', text: `Với cảnh giới của bạn: ${dungeonNote(dungeonLevel([c]))}. Vào cùng đội: cấp quái theo người có cảnh giới thấp nhất, máu và thưởng nhân theo số người, ai cũng mở được rương. Chờ 10 phút kể từ khi vào.`, liveActions: player => {
        if (player.dungeonChestState) {
          const why = player.dungeonChestState === 'claimed' ? 'Bạn đã mở rương.' : player.dungeonChestState === 'guarded' ? 'Hạ hết thủ vệ để mở rương.' : '';
          return [{ label: 'Mở rương', act: ['dungeon', 'chest'], off: !!why, why }, { label: 'Rời', act: ['dungeon', 'leave'], quiet: true }];
        }
        const seconds = player.dungeonSeconds;
        const why = seconds > 0 ? `Chờ ${Math.floor(seconds / 60)} phút ${seconds % 60} giây để vào lại.` : player.map.startsWith('bicanh:') ? 'Hãy hoàn tất thử thách trước.' : '';
        return [{ label: 'Vào', act: ['dungeon', 'enter'], off: !!why, why }, { label: 'Vào cùng đội', act: ['dungeon', 'party'], off: !!why, why }];
      } },
      towerCard(c.realm, c.layer, await get('/tower')),
    ];
  },
  'Tu luyện': async () => {
    const odds = await get('/progression/tribulation'), c = await me(); // in this order: the first call saves the room's progress, the second reads the save
    const ring = odds?.ring;
    const ringName = ring ? `${ring.species} · ${ring.quality} ${viNumber(ring.years)} năm` : 'Chưa có vòng phù hợp';
    const risk = odds && [
      `Né vòng đỏ trong ${odds.durationMs / 1000} giây với ${viNumber(odds.trialHp)} máu.`,
      odds.pill ? 'Dùng 1 Ngưng Khí Đan khi vào.' : 'Không dùng Ngưng Khí Đan.',
      `Thành công: lên ${REALMS[REALMS.indexOf(c.realm) + 1]}, tu vi về 0, hấp thụ hồn hoàn ${ringName}.`,
      `Thất bại: mất 30% tu vi (${viNumber(odds.loss)}), giữ hồn hoàn, trọng thương 10 phút.`,
    ].join('\n');
    const origins: string[] = c.state.origins ?? [];
    const artifact = c.state.artifact || ARTIFACTS[0];
    const done: string[] = c.state.hoaPhamDone ?? [];
    const conditions = odds ? [
      `${tribulationLack(c.realm, c.layer, c.cultivation) ? '○' : '✓'} ${tribulationText(c.realm)}`,
      `${ring ? '✓' : '○'} Hồn hoàn: ${ringName}`,
      `Máu thử thách: ${viNumber(odds.trialHp)}${odds.daoTam ? ` (Đạo Tâm +${viNumber(odds.daoTam * odds.daoTamHp)})` : ''}`,
      odds.wound,
    ].filter(Boolean).join(' · ') : '';
    const crossed = c.state.bridge || 0, noBridge = bridgeLack(c.realm, crossed, c.cultivation);
    const shown = cultivationShown(c.realm, c.state), noTribulation = odds?.lack || tribulationLack(c.realm, c.layer, c.cultivation);
    const hunted = c.state.hunt?.gained ?? 0;
    const star = c.state.bodyStar || 0, bones = c.state.inventory?.['Thú Cốt'] ?? 0, noBody = bodyLack(star, c.spirit_stones, bones);
    const bodyCost = star < BODY_STARS ? ` Lần luyện kế cần ${BODY_BONES} Thú Cốt (đang có ${bones}) và ${bodyStoneCost(star).toLocaleString('vi')} Linh Thạch.` : '';
    const bridgeRank = crossed && !REALMS.slice(-1).includes(c.realm) ? ' Cầu đã vượt được tính vào xếp hạng khi đạt Chí Tôn.' : '';
    const rows: (Row | false)[] = [
      { title: `${c.realm}, tầng ${c.layer}`, icon: 'ui4-5', text: `Tu vi ${c.cultivation.toLocaleString('vi')}. Tầng 3, 6 và 9 có thưởng Linh Thạch. ${conditions}${lastTribulation && ` Lần độ kiếp vừa rồi: ${lastTribulation}.`}`, liveActions: player => isTribulation(player.map) ? [{ label: 'Bỏ cuộc', act: ['tribulation', 'leave'], quiet: true }] : [{ label: 'Độ thiên kiếp', path: '/progression/tribulation', confirm: risk, off: !risk || !!noTribulation, why: noTribulation }] },
      { title: 'Săn quái hôm nay', icon: 'ui4-3', text: `Vượt hạn mức, tu vi từ đánh quái còn ${HUNT_OVER_PCT}%, Linh Thạch và đồ rơi giữ nguyên. Tính lại lúc nửa đêm.`,
        meters: [['Đã săn', Math.min(hunted, huntDailyCap(c.realm)), huntDailyCap(c.realm)]] },
      { head: 'Rèn luyện' },
      { title: 'Cổ Thần thể', icon: 'item4-6', text: `Mỗi sao tăng 50 khí huyết tối đa.${bodyCost}`, meters: [['Sao', star, BODY_STARS]], actions: [{ label: 'Luyện thể', path: '/extras/cultivation/body', off: !!noBody, why: noBody }] },
      shown.bridge && { title: 'Chín cầu', icon: 'ui4-3', text: `Vượt đủ 9 cầu để đạt Chí Tôn tầng 9, mỗi cầu thưởng Linh Thạch.${bridgeRank}`,
        meters: [['Cầu', crossed, 9]], actions: [{ label: 'Vượt cầu', path: '/extras/cultivation/bridge', off: !!noBridge, why: noBridge }] },
      { head: 'Đạo pháp' },
      { title: byDevice('Pháp bảo (G)', 'Pháp bảo'), icon: 'icon-ding', text: 'Hồi theo mức tối đa. Nghịch Mệnh Châu còn cho tu vi khi vừa giao tranh, tính vào hạn mức săn.', chips: ARTIFACTS.map(name => ({ label: artifactLabel(name), act: ['equipArtifact', name], on: name === artifact })) },
      shown.yiJing && { title: 'Ý Cảnh', text: `Chọn một. HP và MP là mức tối đa.${c.state.yiJing ? '' : ' Chưa chọn.'}`, chips: VALID_YI_JING.map(name => ({ label: cultivationLabel(name, YI_JING[name]), path: '/extras/cultivation/yijing', body: { name }, on: name === c.state.yiJing })) },
      shown.origins && { title: 'Bản Nguyên', tag: `${origins.length}/3`, text: 'Chọn tối đa 3, bấm lại để bỏ. HP và MP là mức tối đa.',
        chips: VALID_ORIGINS.map(name => ({ label: cultivationLabel(name, ORIGINS[name]), path: '/extras/cultivation/origin', body: { name }, on: origins.includes(name) })) },
      { title: 'Hóa phàm', text: 'Nhận tu vi và thêm máu trong thiên kiếp, mỗi trải nghiệm một lần.', tag: `${done.length}/${HOA_PHAM.length}`,
        chips: HOA_PHAM.map(experience => ({ label: experience, path: '/extras/cultivation/hoapham', body: { experience }, on: done.includes(experience), off: done.includes(experience) })) },
    ];
    return rows.filter((row): row is Row => !!row);
  },
  'Kỹ năng': async () => skillRows(await get('/progression/skills')),
  'Hồn hoàn': async () => soulRingRows(await get('/progression/soul-rings')) as Row[],
  'Tổng quan': async () => {
    const c = await me();
    return [{ sheet: { name: c.name, realm: c.realm, layer: c.layer, gender: c.gender, weapon: c.weapon,
      title: c.state.title || '', titles: c.state.titles ?? [], equipment: c.state.equipment ?? {} } }];
  },
  'Trang bị': async () => {
    const items = dropItems(await me());
    return items.length ? items : [{ title: 'Chưa có trang bị rơi', text: 'Xem đồ đang mặc ở Tổng quan. Hạ quái hoặc boss từ Xích Sa Mạc để tìm trang bị mới.' }];
  },
  'Túi đồ': async () => {
    const [c, r] = await Promise.all([me(), get('/life/alchemy/recipes')]);
    const have: Record<string, number> = c.state.inventory ?? {};
    const { used, cap } = r.pillGain;
    const today = `Hôm nay còn nhận được ${Math.max(0, cap - used).toLocaleString('vi')}/${cap.toLocaleString('vi')} tu vi từ đan.`;
    const drink = (pill: string): Action => {
      const why = pillRefusal(c.realm, used, r.recipes[pill].cultivation);
      return { label: 'Dùng', path: '/life/alchemy/use', body: { pill }, off: !!why, why };
    };
    const effect = (pill: string) => r.recipes[pill].cultivation ? `Tăng ${r.recipes[pill].cultivation} tu vi. ${today}` : byDevice('Hồi đầy khí huyết, dùng nhanh bằng phím H.', 'Hồi đầy khí huyết, dùng nhanh bằng ô đan dược cạnh hàng chiêu.');
    /** What the item is for, what it says and where its buttons lead. */
    const describe = (name: string): Pick<Item, 'kind' | 'text' | 'actions'> => {
      const buyable = Object.hasOwn(SUPPLIES, name) ? [toShop('Vật phẩm', 'Mua ở Cửa hàng')] : [];
      if (r.recipes[name]) return { kind: 'Đan dược', text: effect(name), actions: [...buyable, drink(name)] };
      if (MATERIALS[name]) return { kind: 'Nguyên liệu', text: MATERIALS[name], actions: [...buyable, ...(GATHER[name] ? [visitActivity(GATHER[name])] : [])] };
      if (SHARDS.has(name)) return { kind: 'Mảnh', text: `Đủ ${SHARDS_PER_PIECE} mảnh thì đổi được một món tự chọn cùng bậc.`, actions: [toShop('Đồ rơi', 'Đổi ở Cửa hàng')] };
      if (FARM_PRICES[name]) return { kind: 'Nông sản', text: `Nông sản, bán ${FARM_PRICES[name]} Linh Thạch mỗi cái.`, actions: [{ label: 'Bán ở Chợ', run: (_press, open) => open('Nông sản') }] };
      return { kind: 'Khác', text: 'Mua bán được với người chơi khác.', actions: [{ label: 'Mở Chợ', run: (_press, open) => open('Sạp hàng') }] };
    };
    return [{ bag: {
      'Vật phẩm': Object.entries(have).filter(([name, n]) => n > 0 && !Object.hasOwn(DROP_GEAR, name)).map(([name, n]) => ({ name, icon: itemIcon(name), badge: String(n), ...describe(name) })),
      'Luyện đan': Object.entries<any>(r.recipes).map(([name, x]) => {
        const needs = ([['Linh Thảo', x.herbs], ['Linh Ngư', x.fish]] as [string, number][]).filter(([, n]) => n > 0).map(([k, n]): [string, number, number] => [k, have[k] ?? 0, n]);
        const lacks = needs.filter(([, got, n]) => got < n), why = `Còn thiếu ${lacks.map(([k, got, n]) => `${n - got} ${k}`).join(' và ')}`;
        return { name, icon: ICONS[name] ?? 'item4-10', empty: lacks.length > 0, badge: lacks.length ? why : 'Đủ nguyên liệu', text: effect(name), needs,
          actions: [...lacks.map(([k]) => ({ ...visitActivity(GATHER[k]), quiet: true })), { label: 'Luyện', path: '/life/alchemy/craft', body: { pill: name }, off: lacks.length > 0, why }] };
      }),
    } }];
  },
  'Động phủ': async stones => {
    const c = await me();
    const plots: any[] = c.state.cave.plots;
    const empty = plots.filter(p => !p).length, sowable = Math.min(empty, Math.floor(stones() / CAVE_SEED_COST));
    const ripe = plots.filter(p => p && p.readyAt <= Date.now()).length;
    const noSeed = empty ? stonesShort(CAVE_SEED_COST, stones()) : ''; // a full garden shows in the meter, not as an error
    return [
      { title: `Dược viên cấp ${c.state.cave.level}`, icon: 'item4-2',
        meters: [['Đang trồng', plots.filter(Boolean).length, plots.length], ['Đã chín', ripe, plots.length]],
        actions: [
          ...(noSeed ? [buy('Trồng', '/life/cave/plant', {}, noSeed)] : []),
          ...(sowable > 1 ? [{ label: `Trồng tất cả (${sowable} ô, ${sowable * CAVE_SEED_COST} Linh Thạch)`, path: '/life/cave/plant', body: { all: true } }] : []),
          ...(sowable ? [{ label: `Trồng (${CAVE_SEED_COST} Linh Thạch)`, path: '/life/cave/plant', quiet: sowable > 1 }] : []),
          { label: 'Thu hoạch', path: '/life/cave/harvest', quiet: !ripe },
          { label: `Nâng cấp (${c.state.cave.level * 100} Linh Thạch)`, path: '/life/cave/upgrade', quiet: true }] },
    ];
  },
  'Nông trại': async () => {
    const { farm, now } = await get('/farm') as { farm: Farm; now: number };
    const plots = farm.plots, ripe = plots.filter(p => p && cropStage(p, now) === 'chin').length;
    const needWater = plots.filter(p => p && cropStage(p, now) !== 'chin' && !p.watered).length;
    const needFert = plots.filter(p => p && cropStage(p, now) !== 'chin' && !p.fertilized).length;
    const today = todayKey(now), milkTask = farm.milkTask?.date === today ? farm.milkTask : { date: today, count: 0, claimed: false };
    const minutes = (ms: number) => `${ms / 60_000} phút`;
    return [
      { head: 'Ruộng' },
      { title: `${plots.length}/${PLOTS.length} ô ruộng`, icon: 'soil', text: `Tưới nước miễn phí, giảm 30% giờ. Bón phân ${FERTILIZE_COST} Linh Thạch mỗi ô, giảm 25% giờ và thêm 1 sản lượng.`,
        meters: [['Đang trồng', plots.filter(Boolean).length, plots.length], ['Đã chín', ripe, plots.length]], actions: [
        { label: 'Thu hoạch tất cả', path: '/farm/harvest', quiet: !ripe },
        ...(needWater ? [{ label: `Tưới nước (${needWater})`, path: '/farm/water' }] : []),
        ...(needFert ? [{ label: `Bón phân (${needFert} · ${needFert * FERTILIZE_COST} Linh Thạch)`, path: '/farm/fertilize' }] : []),
        ...(plots.length < PLOTS.length ? [{ label: `Khai hoang (${expandCost(plots.length)} Linh Thạch)`, path: '/farm/expand', quiet: true }] : [])] },
      { title: 'Gieo mọi ô trống', text: `${plots.filter(p => !p).length} ô trống`,
        chips: Object.entries(CROPS).map(([crop, x]) => ({ label: `${crop} · ${x.seed} Linh Thạch · ${minutes(x.ms)}`, path: '/farm/plant', body: { crop } })) },
      { head: 'Chuồng' },
      { title: 'Vắt sữa Bò hôm nay', icon: 'sua-bo', text: `Thưởng ${MILK_TASK_REWARD} Linh Thạch.`, tag: milkTask.claimed ? 'Đã nhận' : undefined,
        meters: [['Số lần', milkTask.count, MILK_TASK_GOAL]],
        actions: !milkTask.claimed && milkTask.count >= MILK_TASK_GOAL ? [{ label: `Nhận +${MILK_TASK_REWARD} Linh Thạch`, path: '/farm/task/milk' }] : [] },
      ...Object.entries(ANIMALS).map(([animal, x]): Row => {
        const pen = farm.animals[animal] ?? [], count = (s: string) => pen.filter(b => beastStage(b, now, x) === s).length, body = { animal };
        const oldNote = x.maxEggs ? ` ${count('gia')} con già (đẻ tối đa ${x.maxEggs} lứa).` : '';
        const collectLabel = animal === 'Bò' ? 'Vắt sữa' : animal === 'Gà' ? 'Lấy trứng' : 'Thu';
        const sellTarget = x.sellPrice && pen.length ? (pen.find(b => beastStage(b, now, x) === 'gia') ?? pen[0]) : undefined;
        return { title: animal, icon: BEASTS[animal], tag: `${pen.length}/${PEN_SIZE}`, on: count('xong') > 0,
          text: `${count('doi')} đói · ${count('an')} đang nuôi · ${count('xong')} thu được.${oldNote} Ăn ${x.feedAmount} ${x.feed}, sau ${minutes(x.ms)} cho ${x.yield} ${x.product}${x.once ? ' rồi xuất chuồng' : ''}.`, actions: [
          ...(count('xong') ? [{ label: collectLabel, path: '/farm/animal/collect', body }] : []),
          ...(count('doi') ? [{ label: 'Cho ăn', path: '/farm/animal/feed', body }] : []),
          ...(pen.length < PEN_SIZE ? [{ label: `Mua (${x.cost} Linh Thạch)`, path: '/farm/animal/buy', body, quiet: true }] : []),
          ...(sellTarget ? [{ label: `Bán ${beastStage(sellTarget, now, x) === 'gia' ? 'gà già' : animal.toLowerCase()} (+${animalSellValue(x, sellTarget)} Linh Thạch)`, path: '/farm/animal/sell', body, quiet: true }] : [])] };
      }),
    ];
  },
  'Nông sản': async () => {
    const c = await me(), have: Record<string, number> = c.state.inventory ?? {};
    const stock: Row[] = Object.entries(FARM_PRICES).filter(([item]) => have[item] > 0).map(([item, price]): Row => ({
      half: true, title: `${have[item]} ${item}`, icon: itemIcon(item), text: `${price} Linh Thạch mỗi cái`, actions: [{ label: `Bán hết (+${have[item] * price} Linh Thạch)`, path: '/farm/sell', body: { item } }] }));
    return [{ head: 'Kho nông sản' }, ...(stock.length ? stock : [{ title: 'Kho trống', text: 'Thu hoạch xong sẽ hiện nút Bán hết tại đây.' }])];
  },
  'Đạo Ảnh': async () => {
    const s = await get('/progression/story');
    return Object.entries<any>(s.catalog).map(([name, x]): Row => {
      const owned = s.daoAnh.includes(name), active = s.activeDaoAnh === name;
      return { half: true, show: true, title: daoAnhName(name), icon: portraitUrl(daoAnhFace(name), 'lanh'), text: x.daoThong, on: active,
        tag: active ? 'Đang dùng' : owned ? 'Đã có' : x.price === null ? 'Chính tuyến' : `${x.price} Linh Thạch`,
        actions: active ? [{ label: 'Thôi dùng', path: '/progression/daoanh/deactivate', body: {}, quiet: true }] : owned ? [{ label: 'Dùng', path: '/progression/daoanh/activate', body: { name } }]
          : x.price === null ? [] : [{ label: 'Mở', path: '/progression/daoanh/unlock', body: { name }, quiet: true }] };
    });
  },
  'Thời trang': async () => {
    return [{ wardrobe: wardrobeOf(await me()) }];
  },
  'Thú cưỡi': async () => {
    const c = await me();
    const rows = (owned: string[], active: string | null, icon: (name: string) => string, none: string): Row[] => (owned.length ? owned.map(name => {
      const using = active === name;
      return { half: true, show: true, title: name, icon: icon(name), on: using, tag: using ? 'Đang dùng' : undefined,
        actions: [{ label: using ? 'Cất' : 'Dùng', path: '/extras/mounts/buy', body: { name }, quiet: using }] };
    }) : [{ title: none }]);
    return [{ title: 'Muốn thêm thú cưỡi hoặc cánh?', actions: [toShop('Thú cưỡi')] },
      { head: 'Thú cưỡi', note: 'Cùng tăng ' + MOUNT_SPEED_PCT + '% tốc độ, chỉ khác ngoại hình' }, ...rows(c.state.mounts ?? [], c.state.activeMount, mountIcon, 'Chưa có thú cưỡi'),
      { head: 'Cánh', note: 'tốc độ +15%' }, ...rows(c.state.wings ?? [], c.state.activeWing, wingIcon, 'Chưa có cánh')];
  },
  'Ngoại hình': async stones => [{ lookTabs: true }, ...await TABS[lookShelf](stones)],
  'Đồng hành': async stones => {
    const [mounts, beasts] = await Promise.all([TABS['Thú cưỡi'](stones), get('/life/beasts')]);
    return [...mounts, { head: 'Linh thú' }, ...beastRows(beasts)];
  },
  'Cửa hàng': async stones => {
    const c = await get('/shop');
    return SHOP[counter](c, stones());
  },
  'Sạp hàng': async () => {
    const { search, category, sort } = marketFilters;
    const query = new URLSearchParams({ search, category: category === 'Tất cả' ? '' : category,
      sort: sort === 'Giá tăng dần' ? 'asc' : sort === 'Giá giảm dần' ? 'desc' : '' });
    const [market, c] = await Promise.all([get('/economy/market?' + query), me()]);
    const { listings, prices }: { listings: Listing[]; prices: Record<string, number[]> } = market;
    const quantity: Field = { name: 'quantity', label: 'Số lượng', type: 'number', value: '1' };
    const item = tradeItem(c);
    const rows: Row[] = [{ head: 'Sạp hàng', note: 'thuế 5% mỗi lần bán' }];
    if (item.options?.length) rows.push({ form: 'Đăng bán', path: '/economy/market/list', submit: 'Đăng bán',
      fields: [item, quantity, { name: 'price', label: 'Đơn giá (Linh Thạch)', type: 'number' }], stock: c.state.inventory, prices });
    rows.push({ form: '', path: '/economy/market', submit: 'Tìm', fields: [
      { name: 'search', label: 'Tên vật phẩm', optional: true, value: search },
      { name: 'category', label: 'Loại', options: ['Tất cả', ...MARKET_CATEGORIES], value: category },
      { name: 'sort', label: 'Sắp xếp', options: ['Mới nhất', 'Giá tăng dần', 'Giá giảm dần'], value: sort },
    ] });
    if (!listings.length) rows.push({ title: 'Không có tin rao phù hợp' });
    for (const l of listings) {
      const mine = l.seller_character_id === c.id;
      const card: Card = { title: `${l.item_name} × ${viNumber(l.quantity)}`, icon: itemIcon(l.item_name), tag: `${viNumber(l.price)} Linh Thạch/món`,
        text: `${mine ? 'Bạn đang bán' : 'Người bán: ' + l.seller_name}. ${recentPrices(prices[l.item_name])}` };
      if (mine) card.actions = [{ label: 'Gỡ', path: '/economy/market/cancel', body: { id: l.id }, quiet: true }];
      else if (l.quantity === 1) card.actions = [{ label: 'Mua', path: '/economy/market/buy', body: { id: l.id } }];
      rows.push(card);
      if (!mine && l.quantity > 1) rows.push({ form: '', path: '/economy/market/buy#' + l.id, submit: 'Mua',
        unitPrice: l.price, fields: [{ ...quantity, label: `Số ${l.item_name} muốn mua`, max: l.quantity }] });
    }
    return rows;
  },
  'Đấu giá': async () => {
    const [a, c] = await Promise.all([get('/economy/auctions'), me()]);
    const auctions: Row[] = a.auctions.flatMap((x: any): Row[] => {
      const card: Card = { title: x.item_name, icon: itemIcon(x.item_name), tag: `${x.current_bid} Linh Thạch`, on: x.highest_bidder_id === c.id,
        text: `${x.seller_name} · tới ${new Date(x.ends_at).toLocaleString('vi-VN')}${x.highest_bidder_id === c.id ? ' · bạn đang dẫn đầu' : ''}` };
      return x.seller_character_id === c.id
        ? [{ ...card, actions: [{ label: 'Chốt', path: '/economy/auction/close', body: { id: x.id } }] }]
        : [card, { form: '', path: '/economy/auction/bid#' + x.id, submit: 'Trả giá', fields: [{ name: 'amount', label: 'Giá của bạn', type: 'number' }] }];
    });
    return [
      { form: 'Mở phiên đấu giá', path: '/economy/auction/create', submit: 'Mở đấu giá', fields: [tradeItem(c), { name: 'startPrice', label: 'Giá khởi điểm', type: 'number' }] },
      ...(auctions.length ? auctions : [{ title: 'Chưa có phiên đấu giá nào', text: 'Chọn vật phẩm và giá khởi điểm để mở phiên. Khi hết giờ, người trả giá cao nhất nhận vật phẩm.' }]),
    ];
  },
  'Giao dịch': async () => {
    const [t, c] = await Promise.all([get('/economy/trades'), me()]);
    const trades: Row[] = t.trades.map((x: any): Row => ({ title: x.item_name, icon: itemIcon(x.item_name), tag: `${x.price} Linh Thạch`, text: `${x.seller_name} → ${x.buyer_name}`, actions: [
      ...(x.seller_character_id === c.id ? [] : [{ label: 'Nhận', path: '/economy/trade/accept', body: { id: x.id } }]),
      { label: 'Hủy', path: '/economy/trade/cancel', body: { id: x.id }, quiet: true }] }));
    return [
      { form: 'Gửi đề nghị', path: '/economy/trade/offer', submit: 'Gửi đề nghị', fields: [tradeItem(c), { name: 'to', label: 'Tên người mua' }, { name: 'price', label: 'Giá', type: 'number' }] },
      ...(trades.length ? trades : [{ title: 'Chưa có đề nghị nào', text: 'Chọn vật phẩm, nhập tên người mua và giá bán. Khi người mua chấp nhận, họ nhận vật phẩm và bạn nhận Linh Thạch sau thuế.' }]),
    ];
  },
  'Hộp thư': async () => {
    const m = await get('/extras/mail?page=' + mailPage);
    return [
      { head: 'Thư đến' },
      ...(m.more || mailPage ? [{ title: `Trang ${mailPage + 1}`, text: 'Thư còn Linh Thạch chưa nhận luôn ở trang 1.', actions: [
        ...(mailPage ? [{ label: 'Mới hơn', quiet: true, run: () => `trang ${mailPage--}` }] : []),
        ...(m.more ? [{ label: 'Cũ hơn', quiet: true, run: () => `trang ${++mailPage + 1}` }] : [])] }] : []),
      ...(m.mails.length ? m.mails.map((x: any): Row => ({ title: x.from_name, text: x.body, tag: x.spirit_stones ? `+${x.spirit_stones} Linh Thạch` : undefined, on: !x.claimed_at,
        actions: x.claimed_at ? [] : [{ label: 'Nhận', path: '/extras/mail/claim', body: { id: x.id } }] })) : [{ title: 'Chưa có thư' }]),
      { form: 'Gửi thư', path: '/extras/mail/send', submit: 'Gửi', fields: [{ name: 'to', label: 'Tên người nhận' },
        { name: 'body', label: 'Nội dung', optional: true }, { name: 'stones', label: 'Linh Thạch kèm', type: 'number', optional: true }] },
    ];
  },
  'Bạn bè': async () => {
    const [contacts, { blocked }] = await Promise.all([get('/extras/friends') as Promise<Friends>, get('/moderation/blocks')]);
    return [{ contacts: { ...contacts, blocked } }];
  },
  'Tông môn': async () => {
    const c = await me();
    return [
      { title: c.state.sect ? currentSect(c.state.sect) : 'Chọn tông môn', flag: sectFlag(c.state.sect),
        tag: c.state.sect ? `${sectRank(c.state.sectContribution)} · ${c.state.sectContribution ?? 0} cống hiến` : undefined,
        facts: [['Nội môn', 'Từ 40 cống hiến, nhận chỉ số của tông. Công chịu trần cộng thêm.'], ['Chân truyền', 'Từ 100 cống hiến, chỉ số gấp đôi.'],
          ['Đổi tông', 'Mất hạng và toàn bộ cống hiến, giữ số lượt nhiệm vụ đã dùng.']] },
      { head: 'So sánh tông môn', note: 'Mỗi tông có thêm một nhiệm vụ riêng bên cạnh nộp 2 Linh Thảo.' },
      ...SECTS.map((sect): Card => {
        const { atk, hp, mp, task, amount, item } = SCHOOLS[sect], joined = sect === currentSect(c.state.sect);
        return { title: sect, flag: sectFlag(sect), half: true, on: joined, tag: joined ? 'Đã bái nhập' : undefined,
          text: `${[[atk, 'công'], [hp, 'máu'], [mp, 'linh lực']].filter(([n]) => n).map(([n, unit]) => `+${n} ${unit}`).join(' · ')}. ${task} cần ${amount} ${item}.`,
          actions: joined ? [] : [{ label: c.state.sect ? 'Đổi tông' : 'Bái nhập', path: '/social/sect/join', body: { sect },
            confirm: c.state.sect ? `Gia nhập ${sect} sẽ mất ${c.state.sectContribution ?? 0} cống hiến và trở về Ngoại môn. Vẫn đổi tông?` : undefined }] };
      }),
    ];
  },
  'Bang hội': async () => {
    const [g, c] = await Promise.all([get('/social/guilds'), me()]);
    return [{ head: 'Bang hội', note: '+5% Linh Thạch, tu vi mỗi cấp trên cấp 1' }, ...guildRows(g, c.state)];
  },
  'Tổ đội': async () => [{ head: 'Tổ đội', note: '+10% mỗi đồng đội cùng bản đồ · Rời game hẳn sẽ rời đội' }, ...partyRows(await get('/social/parties'))],
  'Quầy chiến công': async () => {
    const c = await me();
    return [
      { head: 'Quầy chiến công', note: 'Còn ' + honorLeft(c.state) + ' · Đổi ngoại hình vẫn giữ thành tích. Mặc ở Nhân vật > Ngoại hình.' },
      ...Object.entries(HONOR_PRICES).map(([id, cost]): Card => {
        const owned = c.state.fashion?.owned?.includes(id) ?? false;
        const spare = honorLeft(c.state), why = owned ? 'Đã có' : notForSale(FASHION[id]) || (spare < cost ? `Còn thiếu ${cost - spare} chiến công` : '');
        return { title: FASHION[id].name, tag: cost + ' chiến công', actions: [
          { label: 'Đổi', path: '/extras/fashion/honor', body: { id }, why, off: !!why,
            confirm: 'Đổi ' + cost + ' chiến công lấy ' + FASHION[id].name + '?' },
        ] };
      }),
    ];
  },
  'Xếp hạng': async () => {
    const [{ leaderboard }, tower, c] = await Promise.all([get('/extras/leaderboard'), get('/tower'), me()]);
    const floors = (rows: any[]): Row[] => rows.length
      ? rows.map((x, i): Row => ({ rank: i + 1, title: x.name, on: x.name === c.name, text: x.title || 'Chưa có danh hiệu tháp', value: `Tầng ${x.floor}` }))
      : [{ title: 'Chưa ai qua tầng nào' }];
    return [
      { head: 'Tu vi' },
      ...leaderboard.map((x: any, i: number): Row => ({ rank: i + 1, title: x.name, on: x.name === c.name,
        text: `${x.realm} tầng ${x.layer} · cầu ${x.bridge}/9 · chiến công ${x.honor}`, value: x.cultivation.toLocaleString('vi') })),
      { head: 'Tháp Thử Thách', note: 'tầng cao nhất từ trước tới nay' }, ...floors(tower.boards.all),
      { head: `Mùa ${tower.seasonName}`, note: `${TOWER_PRIZE_RANKS} hạng đầu nhận thưởng khi hết mùa` }, ...floors(tower.boards.season),
    ];
  },
  'Treo máy': async () => {
    const s = loadSettings(), weapon = (window as any).__auth?.weapon, names = SKILLS[weapon] ?? {};
    const pick = (label: string, change: Partial<Settings>, on: boolean): Action => ({ label, on, run: () => { saveSettings({ ...loadSettings(), ...change }); return true; } });
    const percent = (n: number) => (n ? `Dưới ${n}%` : 'Không dùng');
    return [
      { title: 'Tự ra chiêu', text: 'Tới gần quái thì tự đánh thường, bạn tự đi và tự tung chiêu khác. Không tự mở đầu với boss thế giới: đánh trúng một đòn trước thì mới đánh tiếp.',
        chips: [pick('Bật', { strike: true }, s.strike), pick('Tắt', { strike: false }, !s.strike)] },
      { title: 'Treo máy đánh quái', icon: menuArt('Treo máy'), text: `Tự đánh quái khi đang mở game. Tự di chuyển thì tạm nhường, thả ra thì cày tiếp.${byDevice(' Phím tắt: T.', '')}`,
        chips: [{ label: 'Bật', on: farming(), run: press => { if (!farming()) press('farm'); } }, { label: 'Tắt', on: !farming(), run: press => { if (farming()) press('farm'); } }] },
      { head: 'Cách đánh' },
      { title: 'Phạm vi', text: 'Quanh chỗ đứng: tính từ nơi bật, hết quái thì quay về.', chips: [pick('Quanh chỗ đứng', { scope: 'spot' }, s.scope === 'spot'), pick('Cả bản đồ', { scope: 'map' }, s.scope === 'map')] },
      { title: 'Boss', text: 'Trong Bí cảnh luôn đánh thủ vệ, kể cả ngoài phạm vi đã chọn. Từ Huyết Nham Hiệp trở đi, các bản đồ chỉ có boss.', chips: [pick('Bỏ qua boss', { boss: false }, !s.boss), pick('Đánh boss', { boss: true }, s.boss)] },
      { title: 'Chiêu được dùng', text: 'Chiêu đang hồi hoặc thiếu linh lực thì đánh thường.',
        chips: AUTO_SKILLS.map(k => pick(names[k] ?? k, { skills: s.skills.includes(k) ? s.skills.filter(x => x !== k) : [...s.skills, k] }, s.skills.includes(k))) },
      { head: 'Giữ mạng' },
      { title: `Hồi bằng ${names.e ?? 'chiêu 3'}`, text: weapon === 'Trượng' ? `Nếu bật ${names.r}, cũng dùng mức này cho bản thân và đồng đội trong tầm.` : 'Theo phần trăm khí huyết.', chips: HEAL_STEPS.map(n => pick(percent(n), { healAt: n }, s.healAt === n)) },
      { title: 'Dùng Hồi Xuân Đan', text: 'Theo phần trăm khí huyết. Hết đan thì báo, không tự mua.', chips: PILL_STEPS.map(n => pick(percent(n), { pillAt: n }, s.pillAt === n)) },
      { head: 'Điểm dừng' },
      { title: 'Khi đủ tu vi độ kiếp', text: 'Không bao giờ tự độ kiếp. Trọng thương thì luôn dừng.', chips: [pick('Cày tiếp', { stopWhenReady: false }, !s.stopWhenReady), pick('Tự dừng', { stopWhenReady: true }, s.stopWhenReady)] },
    ];
  },
  'Giao diện': async () => [{
    title: 'Cỡ giao diện',
    text: 'Phóng to thanh trạng thái, bảng và chat trên máy tính. Điện thoại ngang giữ cỡ nhỏ.',
    chips: UI_SIZES.map(size => ({
      label: size + '%', on: size === Number(document.documentElement.dataset.uiSize ?? 100),
      run: () => {
        applyUiSize(size);
        try { localStorage.setItem(UI_SIZE_KEY, String(size)); }
        catch { return 'chỉ áp dụng trong phiên này'; }
        return true;
      },
    })),
  }],
  'Âm thanh': async () => [{ audio: true }],
  'Phím tắt': async () => [{ keys: isTouch() ? KEYS.filter(row => row.touch) : KEYS }],
  'Tài khoản': async () => {
    const [{ guest, email, emailVerified, mailReady, deleteAt, character }, open] = await Promise.all([get('/auth/character'), donateOpen()]);
    const leave: Row = { title: 'Đăng xuất', text: guest ? 'Tài khoản khách chưa gắn email sẽ mất nhân vật khi đăng xuất.' : 'Lưu tiến trình và về màn hình đăng nhập.',
      actions: [{ label: 'Đăng xuất', quiet: true, run: () => window.dispatchEvent(new CustomEvent('cuutieu-ask-logout', { detail: { guest } })) }] };
    const donate: Row[] = open ? [{ title: 'Ủng hộ', text: 'Góp chi phí duy trì và phát triển game. Không kèm quyền lợi trong game. Trang mở ở tab mới.',
      actions: [{ label: 'Mở trang Ủng hộ', quiet: true, run: () => { window.open('/donate', '_blank', 'noopener'); } }] }] : [];
    // Deleting is scheduled, not done at once: until then the same place takes it back.
    const remove: Row[] = deleteAt ? [{ title: 'Tài khoản đang chờ xóa', on: true,
      text: `Sẽ xóa vĩnh viễn sau ${new Date(deleteAt).toLocaleString('vi')}. Trước lúc đó vẫn chơi và hủy được.${guest ? ' Đăng xuất là không hủy được nữa.' : ''}`,
      actions: [{ label: 'Hủy xóa tài khoản', path: '/auth/delete-account/cancel' }] }] : [
      { form: 'Xóa tài khoản', note: `Sau 7 ngày, ${guest ? 'nhân vật và vật phẩm' : 'nhân vật, vật phẩm và email'} bị xóa hẳn. Trong 7 ngày đó hủy được. ${guest ? `Gõ đúng tên ${character.name} để xác nhận.` : 'Nhập lại mật khẩu để xác nhận.'}`, path: '/auth/delete-account', submit: 'Xóa sau 7 ngày', fields: [
        guest ? { name: 'name', label: 'Tên nhân vật' } : { name: 'password', label: 'Mật khẩu', type: 'password' }] },
    ];
    return guest ? [
      { title: 'Tài khoản khách', icon: menuArt('Tài khoản'), text: 'Nhân vật chỉ nằm trên trình duyệt này. Gắn email để không mất.' },
      { form: 'Gắn email', path: '/auth/upgrade', submit: 'Gắn email', fields: [
        { name: 'email', label: 'Email', type: 'email' }, { name: 'password', label: 'Mật khẩu (từ 8 ký tự)', type: 'password' }] },
      ...donate, leave, ...remove,
    ] : [{ title: 'Tài khoản đã gắn email', icon: menuArt('Tài khoản'), tag: emailVerified ? 'Đã xác nhận' : 'Chưa xác nhận',
      text: `${email}. Đăng nhập được trên thiết bị khác.${emailVerified ? '' : mailReady
        ? ' Mở liên kết trong thư để xác nhận email. Dưới Ngưng Hồn phải xác nhận mới chuyển được Linh Thạch.'
        : ' Máy chủ chưa bật gửi email nên chưa xác nhận được. Đạt Ngưng Hồn thì chuyển được Linh Thạch.'}`,
      actions: emailVerified || !mailReady ? undefined : [{ label: 'Gửi lại thư xác nhận', path: '/auth/verify-email/send' }] },
      { form: 'Đổi mật khẩu', path: '/auth/password', submit: 'Đổi mật khẩu', fields: [
        { name: 'oldPassword', label: 'Mật khẩu cũ', type: 'password' }, { name: 'password', label: 'Mật khẩu mới', type: 'password' }] },
      ...donate, leave, ...remove];
  },
};

type Person = { name: string; online: boolean };
type Member = Person & { leader: boolean };
type PartyView = { limit: number } & (
  { id: string; members: Member[]; leader: boolean } | { id?: undefined; invites: { id: string; name: string }[] }
);
type Guild = { id: string; name: string; level: number; fund: string };
type GuildView = { limit: number } & (
  { mine: Guild & { ritual_week: string | null; ritual_count: number }; week: string; members: Member[]; leader: boolean; applications: Person[] } |
  { mine?: undefined; guilds: (Guild & { size: number; pending: boolean })[] }
);
function roster(members: Member[], leader: boolean, guildId?: string): Card[] {
  const group = guildId ? 'bang' : 'đội';
  return members.map(({ name, online, leader: chief }) => {
    const actions: Action[] = [];
    if (leader && !chief) {
      if (guildId) actions.push({ label: 'Chuyển chức', path: '/social/guild/transfer', body: { id: guildId, name },
        confirm: `Trao chức bang chủ cho ${name}? Bạn sẽ trở thành thành viên.` });
      actions.push({ label: 'Đuổi', quiet: true, path: guildId ? '/social/guild/kick' : '/social/party/kick',
        body: { id: guildId, name }, confirm: `Đuổi ${name} khỏi ${group}?` });
    }
    return { title: name, text: chief ? (guildId ? 'Bang chủ' : 'Đội trưởng') : 'Thành viên',
      tag: online ? 'Đang online' : 'Ngoại tuyến', actions };
  });
}

function partyRows(p: PartyView): Row[] {
  if (p.id === undefined) return [
    ...p.invites.map(({ id, name }: { id: string; name: string }): Card => ({ title: `${name} mời bạn vào đội`, actions: [
      { label: 'Nhận lời', path: '/social/party/join', body: { id } },
      { label: 'Từ chối', path: '/social/party/decline', quiet: true, body: { id } },
    ] })),
    { title: 'Chưa có đội', tag: `Tối đa ${p.limit} người`, actions: [{ label: 'Lập đội', path: '/social/party/create' }] },
  ];
  const rows: Row[] = [{ title: 'Đội của bạn', tag: `${p.members.length}/${p.limit}`, actions: [
    { label: 'Rời đội', path: '/social/party/leave', quiet: true, confirm: 'Rời tổ đội hiện tại?' },
  ] }];
  if (p.leader && p.members.length < p.limit) rows.push({ form: 'Mời vào đội', path: '/social/party/invite', submit: 'Mời', fields: [{ name: 'name', label: 'Tên nhân vật' }] });
  return rows.concat(roster(p.members, p.leader));
}

function guildRows(g: GuildView, state: { ritualClaim?: string; ritualGift?: { week: string; guild: string } }): Row[] {
  if (!g.mine) return [
    { form: 'Lập bang mới · 50 Linh Thạch', path: '/social/guild/create', submit: 'Lập bang', fields: [{ name: 'name', label: 'Tên bang' }] },
    ...g.guilds.map((x): Card => ({ title: x.name, tag: `${x.size}/${g.limit}`, text: `Cấp ${x.level} · Quỹ ${x.fund} Linh Thạch`,
      actions: [{ label: x.pending ? 'Đã gửi đơn' : x.size >= g.limit ? 'Đã đầy' : 'Xin vào', off: x.pending || x.size >= g.limit,
        path: '/social/guild/join', body: { id: x.id } }] })),
  ];
  const { id, name, level, fund } = g.mine;
  const rows: Row[] = [{ title: name, tag: `${g.members.length}/${g.limit}`, text: `Cấp ${level} · Quỹ ${fund} Linh Thạch`, actions: [
    { label: 'Góp 20 Linh Thạch', path: '/social/guild/contribute' },
    { label: 'Rời bang', path: '/social/guild/leave', quiet: true, confirm: `Rời bang ${name}?` +
      (g.leader ? (g.members.length === 1 ? ' Bang sẽ giải tán.' : ' Chức bang chủ sẽ tự chuyển cho thành viên khác.') : '') },
  ] }];
  const count = g.mine.ritual_week === g.week ? g.mine.ritual_count : 0;
  const claimed = state.ritualClaim === g.week;
  const contributed = state.ritualGift?.week === g.week && state.ritualGift.guild === id;
  rows.push({ title: 'Tụ Linh Trận', meters: [['Lượt góp quỹ tuần này', count, RITUAL_GOAL]],
    text: 'Mỗi lượt góp 20 Linh Thạch. Người góp nhận 1 Hồi Xuân Đan khi đủ lượt. Mỗi tuần một lần dù đổi bang, đặt lại lúc 0 giờ thứ Hai.',
    actions: [{ label: 'Nhận đan', path: '/social/guild/ritual', why: claimed ? 'Đã nhận' : contributed ? 'Chờ đủ lượt góp' : 'Cần góp quỹ',
      off: claimed || !contributed || count < RITUAL_GOAL }] });
  if (g.applications.length) rows.push({ head: 'Đơn xin vào bang' },
    ...g.applications.map((a): Card => ({ title: a.name, tag: a.online ? 'Đang online' : 'Ngoại tuyến', actions: [
      { label: 'Duyệt', path: '/social/guild/approve', body: { id, name: a.name }, off: g.members.length >= g.limit, why: 'Bang đã đầy' },
      { label: 'Từ chối', path: '/social/guild/reject', body: { id, name: a.name }, quiet: true },
    ] })), { head: 'Thành viên bang' });
  return rows.concat(roster(g.members, g.leader, id));
}

/** The key list has no keys to show on a touch screen, so it goes by another name there. */
const tabName = (tab: string) => (tab === 'Phím tắt' ? byDevice(tab, 'Hướng dẫn') : tab);

/** Turns a server answer into one readable line; fields without a label here are skipped. */
const LABELS: Record<string, string> = {
  bought: 'Đã mua', caught: 'Nhận', received: 'Nhận', equipped: 'Đã mặc', gathered: 'Nhận', crafted: 'Luyện được', used: 'Đã dùng', text: '', cultivationGain: 'tu vi +', stones: 'Linh Thạch +', gained: 'Linh Thảo +',
  readyInSeconds: 'chín sau (giây)', streak: 'chuỗi ngày', claimed: 'Linh Thạch +', unlocked: 'mở Đạo Ảnh', completed: 'xong chương',
  bridge: 'cầu', bodyStar: 'sao', activeMount: 'thú cưỡi', activeWing: 'cánh', caveLevel: 'cấp động phủ', insight: 'ngộ', title: 'danh hiệu', message: '',
};
export function summarize(data: any): string {
  if (data?.mail) return 'Đã gửi thư tới ' + data.mail.to_name + (data.mail.spirit_stones ? ' kèm ' + viNumber(data.mail.spirit_stones) + ' Linh Thạch' : '');
  if (data?.trade) return 'Đã đề nghị bán ' + data.trade.item_name + ' cho ' + data.trade.buyer_name + ' với giá ' + viNumber(data.trade.price) + ' Linh Thạch';
  if (data?.auction) return 'Đã mở phiên đấu giá ' + data.auction.item_name;
  if (data?.listing) return 'Đã rao bán ' + viNumber(data.listing.quantity) + ' ' + data.listing.item_name;
  if (data?.incoming === true) return 'người này đã gửi lời mời cho bạn';
  if (data?.started) return `đã vào thiên kiếp, trụ ${Math.round((data.durationMs || 20000) / 1000)} giây`;
  if (typeof data?.success === 'boolean') return data.success ? `thành công, đạt ${data.realm}` : `thất bại, còn ${viNumber(data.cultivation)} tu vi`;
  const parts = Object.entries(LABELS).filter(([k]) => ['string', 'number'].includes(typeof data?.[k])).map(([k, label]) => `${label} ${typeof data[k] === 'number' ? viNumber(data[k]) : data[k]}`.trim());
  if (typeof data?.reward === 'number') parts.push(`Nhận ${viNumber(data.reward)} Linh Thạch`);
  if (typeof data?.reward?.pills === 'number') parts.push(`Nhận ${viNumber(data.reward.stones)} Linh Thạch và ${data.reward.pills} Ngưng Khí Đan`);
  return parts.join(' · ') || 'Đã thực hiện thành công.';
}

/** Posts an action, tells the player the result and lets the game refresh. */
export async function runAction(label: string, path: string, body: Record<string, unknown>, report: Report = logReport): Promise<boolean> {
  const token = auth()?.token;
  try {
    // The server signs out every other place; this names the one to keep.
    const answer = call('POST', path, path === '/auth/password' ? { ...body, sessionId: auth()?.sessionId } : body);
    // The game plays a scene for a tribulation and says when the result may be told.
    const data = await answer;
    if (token !== auth()?.token) return false; // logged out or switched account while the request was in flight
    if (path === '/auth/password') window.dispatchEvent(new CustomEvent('cuutieu-token', { detail: data.token }));
    report(label, summarize(data), true);
    if (path === '/progression/tribulation' && data?.started) document.getElementById('system')?.setAttribute('hidden', '');
    window.dispatchEvent(new CustomEvent('cuutieu-api-success', { detail: { path: '/api' + path, body, data } }));
    return true;
  } catch (e) {
    if (token !== auth()?.token) return false;
    report(label, (e as Error).message, false);
    return false;
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
  const node = document.createElement(tag);
  node.textContent = text; node.className = cls;
  return node;
};
const putText = (node: Element, text: string) => { if (node.textContent !== text) node.textContent = text; };
/** Keep the full currency name for assistive technology in narrow controls. */
function compactPrice<T extends HTMLElement>(node: T) {
  const text = node.textContent ?? '';
  const at = text.indexOf('Linh Thạch');
  if (at < 0) return node;
  const stone = document.querySelector('.lt svg')?.cloneNode(true);
  if (!stone || !(stone instanceof SVGElement)) return node;
  stone.setAttribute('width', '1em');
  stone.setAttribute('height', '1em');
  node.title = text;
  node.replaceChildren(text.slice(0, at), stone, el('span', 'Linh Thạch', 'an'), text.slice(at + 'Linh Thạch'.length));
  return node;
}

const ALL_KINDS = 'Tất cả';
/** Long enough to read: a success goes away by itself, an error stays until the next action. */
const readingTime = (text: string) => Math.min(12_000, Math.max(4_000, text.length * 80));

/** Builds the panel; `toggle` opens it on a given tab. `stones` reads the live Linh Thạch, the API only knows the last save; `live` is the player in the room, for bars that move between saves; `press` runs a HUD action and `send` a room message; both report back through `ask`. */
export function mountPanel(stones: () => number, press: (action: string, ask: Ask) => void, send: (type: string, payload: string | undefined, ask: Ask) => void, live: () => any = () => undefined) {
  try { applyUiSize(Number(localStorage.getItem(UI_SIZE_KEY))); } catch { /* Storage may be disabled. */ }
  const root = document.getElementById('system')!, title = document.getElementById('sysname')!, list = document.getElementById('sysrows')!, status = document.getElementById('sysstatus')!, rail = document.getElementById('systabs')!, purse = document.getElementById('sysstones')!;
  let current = panelRoute('Nhiệm vụ'), loadId = 0, shelf: Shelf = 'Vật phẩm', kind = ALL_KINDS, picked = 0, worn: GearSlot = 'weapon', reasonId = 0, shown = ''; // shelf, kind, picked and worn keep the bag and the gear slot where they were after an action
  let viewId = 0;
  window.addEventListener('cuutieu-api-success', (e: any) => { if (e.detail.path === '/api/progression/tribulation') lastTribulation = summarize(e.detail.data); });

  // Numbers on the menu bar and on the tabs: rewards, invitations and letters that wait for the player.
  let waiting = NOTHING, waitingId = 0;
  const countOf = (name: string) => ({ 'Nhiệm vụ': waiting.quests, 'Chính tuyến': waiting.story, 'Hằng ngày': waiting.quests - waiting.story, 'Bạn bè': waiting.friends, 'Hộp thư': waiting.mail, 'Khác': waiting.friends + waiting.mail })[name] ?? 0;
  const mark = (button: HTMLElement, n: number) => {
    const old = button.querySelector('.cho-nhan');
    if (!n) { old?.remove(); return; }
    const badge = old ?? button.appendChild(el('b', '', 'cho-nhan'));
    putText(badge, n > 9 ? '9+' : String(n));
    badge.setAttribute('aria-label', `${n} việc đang chờ`);
  };
  const bar = document.getElementById('muc')!;
  const markAll = () => {
    for (const b of bar.querySelectorAll<HTMLElement>('[data-section]')) {
      mark(b, countOf(b.dataset.section!));
      b.setAttribute('aria-expanded', String(!root.hidden && b.dataset.section === current.section));
    }
    // what waits inside the closed menu
    mark(document.getElementById('menu-nut')!, [...bar.querySelectorAll<HTMLElement>('#menu [data-section]')].reduce((sum, b) => sum + countOf(b.dataset.section!), 0));
    for (const b of root.querySelectorAll<HTMLElement>('[data-tab]')) mark(b, countOf(b.dataset.tab!));
  };
  const refreshWaiting = async () => {
    const who = auth(), id = ++waitingId;
    if (!who?.token) return;
    const next = await get('/extras/waiting').catch(() => undefined);
    if (!next || id !== waitingId || who !== auth()) return;
    waiting = next; markAll();
  };
  setInterval(() => { if (!document.hidden) void refreshWaiting(); }, 60_000);
  window.addEventListener('cuutieu-api-success', () => void refreshWaiting());
  window.addEventListener('cuutieu-login', () => void refreshWaiting());

  // The outcome of an action floats over the popup, so an idle popup gives all its room to the list.
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  const clearStatus = () => { clearTimeout(statusTimer); status.className = 'cho'; status.textContent = ''; };
  const say = (cls: string, ...nodes: (Node | string)[]) => { clearTimeout(statusTimer); status.className = cls; status.replaceChildren(...nodes); };
  const report: Report = (label, text, ok) => {
    say(ok ? '' : 'loi', el('b', `${ok ? '✓' : '⚠ Lỗi ·'} ${label}: `), text);
    if (ok) statusTimer = setTimeout(clearStatus, readingTime(label + text));
  };
  // Only reload a failed read. A submitted action may have committed before the connection dropped.
  const retryRead = () => {
    if (root.hidden || !list.querySelector('[data-retry-read]')) return;
    void load();
    void refreshWaiting();
  };
  window.addEventListener('online', retryRead);
  const busy = (label: string) => say('', `${label}: đang thực hiện…`);
  /** `quiet` keeps the list as it is unless the data changed, so a refresh never swallows a click or the focus. */
  const load = async (quiet = false, restore = keepFocus(list), keepFriendDraft = false, periodic = false) => {
    const id = quiet ? loadId : ++loadId; // a quiet refresh must not cancel a real load
    let nodes: Node[], data = '';
    try {
      const rows = await TABS[current.view](stones);
      if (id !== loadId) return; // another tab was opened meanwhile
      data = JSON.stringify(rows);
      if (quiet && (data === shown || (periodic && !stale()))) return;
      if (periodic) restore = keepFocus(list);
      nodes = rows.map(renderRow);
    } catch (e) {
      if (quiet || id !== loadId || (keepFriendDraft && list.querySelector('form'))) return;
      const p = el('p', (e as Error).message, 'err'); p.setAttribute('role', 'alert'); nodes = [p];
      if (e instanceof ConnectionError) {
        const retry = el('button', 'Thử lại', 'lam');
        retry.type = 'button';
        retry.dataset.retryRead = '';
        retry.onclick = retryRead;
        nodes.push(retry);
      }
    }
    const draft = keepFriendDraft ? list.querySelector<HTMLInputElement>('input[name="name"]')?.value : undefined;
    const scroll = list.scrollTop;
    shown = data;
    list.replaceChildren(...subtabs(), ...(nodes.length ? nodes : [el('p', 'Chưa có gì ở đây')]));
    if (draft) {
      const input = list.querySelector<HTMLInputElement>('input[name="name"]');
      if (input) input.value = draft;
    }
    restore();
    if (periodic) list.scrollTop = scroll;
  };
  const run = async (label: string, path: string, body: Record<string, unknown>, button: HTMLButtonElement) => {
    const restore = keepFocus(list); // taken before the button turns itself off and drops the focus
    button.disabled = true; busy(label);
    // Concurrent actions can redraw the same view while this request is pending.
    const view = viewId, who = auth(); // one object per login: a password change swaps only the token inside it
    const ok = await runAction(label, path, body, (...args) => {
      if (view === viewId && !root.hidden) report(...args);
      else logReport(...args);
    });
    if (who !== auth()) return;
    // A conflict can mean the other player already changed the relationship.
    // A reopened friends tab may also have loaded before this request committed.
    const friendAction = path.startsWith('/extras/friends/') && current.section === 'Khác' && !root.hidden;
    if ((!ok || view !== viewId) && friendAction && current.view === 'Bạn bè') {
      await load(false, view === viewId ? restore : keepFocus(list), true);
    } else if (view !== viewId || root.hidden) {
      button.disabled = false;
      return;
    } else if (ok && path === '/extras/friends/add' && current.view === 'Bạn bè') {
      await load(false, () => {
        const invitation = [...list.querySelectorAll<HTMLElement>('[data-invite]')].find(row => row.dataset.invite === String(body.name).normalize('NFC').trim());
        if (!invitation) return restore();
        invitation.classList.add('sang');
        invitation.tabIndex = -1;
        invitation.focus({ preventScroll: true });
        invitation.scrollIntoView({ block: 'nearest' });
      });
    } else if (ok) await load(false, restore);
    button.disabled = false;
    if (!ok && view === viewId && list.contains(button)) restore();
  };
  /** `subject` is the card or item the button belongs to: "Nhận thưởng" alone does not say which one. */
  const actionButton = (a: Action, subject = '') => {
    const label = subject && subject !== a.label ? `${subject} · ${a.label}` : a.label;
    const b = compactPrice(el('button', a.price ? `${a.label} · ${a.price}` : a.label, a.quiet ? 'phu' : 'lam')); b.type = 'button'; b.disabled = !!a.off;
    b.onclick = async () => {
      if (a.confirm && (!await confirmAction(a.confirm, a.label) || !b.isConnected || b.disabled || b.closest('[hidden]'))) return;
      if (a.run) { const done = a.run(action => press(action, { label, report }), open); if (done) { report(label, done === true ? 'đã lưu' : done, true); void load(true); } }
      else if (a.act) {
        busy(label); send(a.act[0], a.act[1], { label, report });
        if (a.act[0] === 'equipArtifact') setTimeout(() => void load(), 250);
      } else {
        void run(label, a.path, a.body ?? {}, b);
      }
    };
    return b;
  };
  /** Visible lines that say why a button is off, each tied to its button for screen readers. */
  const reasons = (actions: Action[], buttons: HTMLButtonElement[]) => {
    const lines = new Map<string, HTMLElement>(); // buttons off for the same reason share one line
    actions.forEach((a, i) => {
      if (!a.off || !a.why) return;
      let line = lines.get(a.why);
      if (!line) { lines.set(a.why, line = el('p', a.why, 'thieu')); line.id = `why-${++reasonId}`; }
      buttons[i].setAttribute('aria-describedby', line.id);
    });
    return [...lines.values()];
  };
  const picture = (name: string) => { const img = el('img'); if (PRODUCT_ART.has(name)) img.className = 'nong'; /* farm goods, not the animals */ img.src = FARM_ART[name] ?? (name.includes('/') ? name : hudIcon(name)); img.alt = ''; return img; };
  const pieceIcon = (slot: GearSlot, piece: Piece | undefined, weapon: string) =>
    slot === 'weapon' ? weaponIcons(weapon)[piece && piece.plus >= 8 ? 2 : piece && piece.plus >= 4 ? 1 : 0] : gearIcon(slot, piece?.plus);
  /** The chosen piece: what it is, what one more level costs and gives, and whether the forge can replace it. */
  const renderPiece = (slot: GearSlot, piece: Piece | undefined, weapon: string): Node[] => {
    const forged = GEAR[`${slot}-linh`], canCraft = gradeRank(piece) < gradeRank(forged); // the forge knows one grade only
    const name = piece?.name ?? `Chưa có ${GEAR_SLOTS[slot].toLowerCase()}`, head = el('div', '', 'mon-dau'), words = el('div'), actions: Action[] = [], nodes: Node[] = [head];
    words.append(el('p', name, 'ten'), el('p', [GEAR_SLOTS[slot], piece?.grade].filter(Boolean).join(' · '), 'phu-de'));
    const stats = [piece?.atk && `+${piece.atk} công`, piece?.hp && `+${piece.hp} HP`].filter(Boolean).join(', ');
    if (stats) words.append(el('b', stats));
    head.append(picture(pieceIcon(slot, piece, weapon)), words);
    if (piece) {
      const step = el('p', '', 'mon-cap'), maxed = piece.plus >= GEAR_MAX_PLUS;
      step.append(el('b', `+${piece.plus}`));
      if (maxed) step.append(el('span', 'Đã tối đa'));
      else { step.append(' → ', el('b', `+${piece.plus + 1}`, 'sau'), el('span', 'thêm 1 công')); actions.push({ label: 'Cường hóa', price: `${viNumber(enhanceCost(piece.plus))} Linh Thạch`, path: '/extras/equipment/enhance', body: { slot } }); }
      nodes.push(step);
    }
    if (canCraft) {
      nodes.push(el('p', `Rèn được ${forged.name}: 100 Linh Thạch và 3 Linh Thảo${piece?.plus ? ', cấp cường hóa về +0' : ''}.`));
      actions.push({ label: 'Rèn', price: '100 Linh Thạch', quiet: !!actions.length, path: '/extras/equipment/craft', body: { slot } });
    }
    const set = el('div', '', 'ta-nut'); set.append(...actions.map(a => actionButton(a, name)));
    return [...nodes, set];
  };
  const paintCurrencies = (box: HTMLElement) => {
    const me = live();
    const honor = box.querySelector<HTMLElement>('[data-live=honor]'); if (honor && me) putText(honor, Number(me.honor ?? 0).toLocaleString('vi'));
  };
  const renderSheet = (sheet: Sheet): Node => {
    const box = el('div', '', 'tui-than hoso-than');
    const draw = () => {
      const restore = keepFocus(box), me = live() ?? {}, scrolled = box.querySelector('.ta')?.scrollTop ?? 0;
      const stage = el('div', '', 'tui-trai hoso-trai'), board = el('div', '', 'hoso-trang'), figure = el('div', '', 'hoso-hinh'), canvas = el('canvas');
      canvas.width = 240; canvas.height = 264; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `Nhân vật ${sheet.name}`);
      drawHero(canvas, sheet.gender, 'down');
      figure.append(canvas);
      const slotButton = (slot: GearSlot) => {
        const piece = sheet.equipment[slot], b = el('button', '', `o mon ${slot}${piece ? '' : ' trong'}`); b.type = 'button';
        b.setAttribute('aria-pressed', String(slot === worn)); b.setAttribute('aria-label', piece ? `${GEAR_SLOTS[slot]}: ${piece.name} +${piece.plus}` : `${GEAR_SLOTS[slot]}: chưa có`);
        b.append(picture(pieceIcon(slot, piece, sheet.weapon)));
        if (piece) b.append(el('b', `+${piece.plus}`));
        b.title = `${GEAR_SLOTS[slot]}: ${piece?.name ?? 'chưa có'}`;
        b.onclick = () => { worn = slot; draw(); };
        return b;
      };
      board.append(slotButton('weapon'), slotButton('armor'), figure, slotButton('boots'), slotButton('ring'));
      const plate = el('div', '', 'hoso-ten'), who = el('div'), rank = el('div'), layers = el('span', '', 'tang');
      who.append(el('p', sheet.name, 'ten'), el('p', sheet.title || 'Chưa đeo danh hiệu', 'phu-de'));
      layers.setAttribute('aria-hidden', 'true'); // the words beside it say the same
      layers.append(...Array.from({ length: TOP_LAYER }, (_, i) => el('i', '', i < sheet.layer ? 'co' : '')));
      rank.append(el('b', `${sheet.realm}, tầng ${sheet.layer}`), layers);
      plate.append(who, rank); stage.append(board, plate);
      const facts = el('dl', '', 'hoso-so-luoi');
      const fact = (label: string, value: string, key = '') => {
        const row = el('div'); row.append(el('dt', label), el('dd', value)); if (key) row.querySelector('dd')!.dataset.live = key;
        facts.append(row);
      };
      fact('Tu vi', viNumber(Number(me.cultivation ?? 0))); fact('Tốc độ', String(Math.round(me.speed ?? 0))); fact('Binh khí', sheet.weapon);
      if (me.artifact) fact('Pháp bảo', me.artifact);
      fact('Chiến công', viNumber(Number(me.honor ?? 0)), 'honor'); fact('Săn hôm nay', huntText(sheet.realm, me.huntUsed ?? 0));
      const titles = el('div', '', 'hoso-hieu'), chips = el('div', '', 'chips');
      const wear = (titleName: string): Action => ({ label: titleName, path: '/extras/achievements/wear', body: { title: titleName }, on: titleName === sheet.title });
      chips.append(...(sheet.titles.length ? sheet.titles.map(name => chip(wear(name), 'Danh hiệu')) : [el('p', 'Chưa có danh hiệu')]));
      titles.append(el('h4', 'Danh hiệu', 'nhom'), chips, actionButton({ label: 'Nhận thành tựu', quiet: true, path: '/extras/achievements/claim' }, 'Danh hiệu'));
      const detail = el('aside', '', 'ta');
      detail.append(...renderPiece(worn, sheet.equipment[worn], sheet.weapon), facts, titles);
      box.replaceChildren(stage, detail);
      detail.scrollTop = scrolled;
      restore();
    };
    draw();
    return box;
  };
  const renderLookTabs = () => {
    const bar = el('div', '', 'the con ngoai-hinh');
    for (const name of ['Đạo Ảnh', 'Thời trang'] as const) {
      const b = el('button', name); b.type = 'button'; b.setAttribute('aria-pressed', String(name === lookShelf));
      b.onclick = () => { if (name !== lookShelf) show(name, () => list.querySelector<HTMLButtonElement>('.ngoai-hinh [aria-pressed=true]')?.focus({ preventScroll: true })); };
      bar.append(b);
    }
    return bar;
  };
  let drawBag = () => {}; // the tabs of the bag switch without asking the server again
  /** Empty slots down to the bottom of the grid, however many columns and rows the popup has room for. */
  const fillGrid = (shelfBox: HTMLElement, grid: HTMLElement) => {
    const items = grid.querySelectorAll('button').length, first = grid.firstElementChild;
    if (!first) return;
    const { columnGap, gridTemplateColumns } = getComputedStyle(grid), gap = parseFloat(columnGap) || 0;
    const columns = gridTemplateColumns.split(' ').length, size = first.getBoundingClientRect().height + gap;
    if (size <= gap) return; // not laid out yet
    const room = shelfBox.getBoundingClientRect().bottom - grid.getBoundingClientRect().top - shelfBox.scrollTop;
    const slots = Math.max(Math.ceil(items / columns), Math.floor((room + gap) / size), 2) * columns;
    const old = grid.querySelectorAll('span.o');
    for (let i = old.length; i > slots - items; i--) old[i - 1].remove();
    for (let i = old.length; i < slots - items; i++) grid.append(el('span', '', 'o'));
  };
  const renderBag = (bag: Record<Shelf, Item[]>): Node => {
    const box = el('div', '', 'tui-than'), left = el('div', '', 'tui-trai'), detail = el('aside', '', 'ta');
    let selected = list.querySelector<HTMLButtonElement>('.luoi [aria-pressed=true]')?.title;
    const draw = () => {
      const restore = keepFocus(box), all = bag[shelf], brewing = shelf === 'Luyện đan';
      const kinds = brewing ? [] : [...new Set(all.map(x => x.kind!))];
      if (!kinds.includes(kind as ItemKind)) kind = ALL_KINDS; // the last one of its kind is gone
      const items = kind === ALL_KINDS ? all : all.filter(x => x.kind === kind);
      if (selected) { const index = items.findIndex(x => x.name === selected); if (index >= 0) picked = index; selected = undefined; }
      const item = items[picked = Math.min(picked, Math.max(0, items.length - 1))];
      const press = (b: HTMLButtonElement, on: boolean, pick: () => void) => {
        b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.onclick = () => { pick(); draw(); };
        return b;
      };
      const filter = el('div', '', 'the con'), grid = el('div', '', brewing ? 'cong-thuc' : 'luoi');
      filter.setAttribute('role', 'group'); filter.setAttribute('aria-label', 'Lọc theo loại');
      filter.append(...[ALL_KINDS, ...kinds].map(name => press(el('button', name), name === kind, () => { kind = name; picked = 0; })));
      grid.append(...items.map((x, i) => {
        const b = press(el('button', '', brewing ? 'ct' : 'o'), i === picked, () => { picked = i; });
        b.append(picture(x.icon));
        if (brewing) { b.append(el('span', x.name), el('small', x.badge)); b.classList.toggle('trong', !!x.empty); }
        else { b.setAttribute('aria-label', `${x.name}, có ${x.badge}`); b.title = x.name; b.append(el('b', x.badge)); }
        return b;
      }));
      if (!brewing && !items.length) grid.append(el('span', '', 'o'));
      left.replaceChildren(...(kinds.length > 1 ? [filter] : []), grid);
      if (item) {
        const words = el('div', '', 'ta-chu'), actions = item.actions ?? [], buttons = actions.map(a => actionButton(a, item.name)), row = el('div', '', 'ta-nut');
        words.append(el('p', item.name, 'ten'));
        if (item.kind) words.append(el('p', `${item.kind} · có ${item.badge}`, 'phu-de'));
        words.append(el('p', item.text), ...(item.needs ?? []).map(need => renderMeter(need, true)), ...reasons(actions, buttons));
        row.append(...buttons);
        detail.replaceChildren(picture(item.icon), words, row);
      } else {
        const words = el('div', '', 'ta-chu'), row = el('div', '', 'ta-nut');
        words.append(el('p', 'Túi trống', 'ten'), el('p', 'Hái Linh Thảo hoặc câu cá để có nguyên liệu luyện đan.'));
        row.append(...Object.values(GATHER).map(spot => actionButton(visitActivity(spot))));
        detail.replaceChildren(words, row);
      }
      if (!brewing) fillGrid(left, grid);
      restore();
    };
    drawBag = draw; draw(); box.append(left, detail);
    new ResizeObserver(() => { const grid = left.querySelector<HTMLElement>('.luoi'); if (grid) fillGrid(left, grid); }).observe(left);
    return box;
  };
  const volumeControls = el('div', '', 'am-luong');
  for (const channel of ['music', 'effects'] as const) {
    const name = channel === 'music' ? 'Nhạc nền' : 'Âm thanh hiệu ứng';
    const row = el('div', '', 'tam'), words = el('div', '', 'chu');
    words.append(el('h3', name), el('p', channel === 'music' ? 'Vân Lộ – Hoài Hương' : 'Ra chiêu, trúng đòn và cảnh báo boss'));
    const toggle = el('button'), slider = el('input'), value = el('span');
    toggle.type = 'button';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-label', name);
    toggle.onclick = () => {
      const enabled = gameAudio.toggle(channel);
      if (channel === 'effects' && enabled) void gameAudio.previewEffects();
    };
    slider.type = 'range';
    slider.setAttribute('aria-label', name);
    const sync = () => {
      const volume = gameAudio.volume(channel);
      toggle.setAttribute('aria-checked', String(volume > 0));
      putText(toggle, volume ? 'Bật' : 'Tắt');
      slider.value = String(volume);
      value.textContent = volume + '%';
      slider.setAttribute('aria-valuetext', value.textContent);
    };
    let dragStart: number | undefined;
    slider.onpointerdown = () => { dragStart = gameAudio.volume(channel); };
    slider.oninput = () => gameAudio.setVolume(channel, slider.valueAsNumber, dragStart);
    if (channel === 'effects') slider.onchange = () => { void gameAudio.previewEffects(); };
    slider.onpointerup = slider.onpointercancel = () => { dragStart = undefined; slider.blur(); };
    window.addEventListener('cuutieu-volume', sync);
    sync();
    row.append(words, slider, value, toggle);
    volumeControls.append(row);
  }
  const renderKeys = (rows: KeyRow[]): Node => {
    const box = el('div'), grid = el('div', '', 'phim'), touch = isTouch();
    for (const { key, action, text, touch: name } of rows) {
      const line = el(action ? 'button' : 'div'), label = touch ? name! : text;
      if (!touch) line.append(el('kbd', key));
      line.append(el('span', label)); grid.append(line);
      if (!(line instanceof HTMLButtonElement)) continue;
      line.type = 'button';
      line.onclick = () => press(action!, { label, report: (...result) => {
        report(...result);
        // On a small screen the panel covers what these two open.
        if (touch && result[2] && (action === 'interact' || action === 'char')) root.hidden = true;
      } });
    }
    box.append(el('p', touch ? 'Chạm vào từng dòng để dùng. Chạm hoặc giữ trên bản đồ để đi, chạm vào người chơi khác để mở menu.' : 'Bấm vào từng dòng cũng dùng được.'), grid);
    return box;
  };
  const chip = (a: Action, subject: string) => {
    const b = actionButton(a, subject); b.className = 'chip'; b.setAttribute('aria-pressed', String(!!a.on));
    return b;
  };
  /** `whole` shows all there is, such as 12/3 for an ingredient; a task stops at its goal. */
  const renderMeter = ([label, have, need]: [string, number, number], whole = false) => {
    const bar = el('div', '', 'thanh'), shown = Math.min(have, need);
    bar.style.setProperty('--v', String(need ? shown / need : 0));
    bar.append(el('span', label), el('b', `${(whole ? have : shown).toLocaleString('vi')}/${need.toLocaleString('vi')}`));
    return bar;
  };
  const renderTask = (task: Task) => {
    const box = el('article', '', `nv${task.ready ? ' duoc' : ''}${task.over ? ' roi' : ''}`), words = el('div', '', 'nv-chu'), name = el('h3', task.task), meters = (task.meters ?? []).map(m => renderMeter(m));
    // a single count stands on the line of the title, over its bar
    if (task.meters?.length === 1 && !task.meters[0][0]) meters[0].firstChild!.replaceWith(name); else words.append(name);
    if (task.text) words.append(el('p', task.text));
    words.append(...meters);
    if (task.rewards) { const pay = el('p', '', 'nv-thuong'); pay.append(...task.rewards.map(x => el('span', x))); words.append(pay); }
    box.append(words);
    if (task.actions?.length) { const set = el('div', '', 'nut'); set.append(...task.actions.map(a => actionButton(a, task.task))); box.append(set); }
    else if (task.over || task.left) box.append(el('span', task.over ?? task.left, 'con'));
    return box;
  };
  /** The buttons of a card. What cannot be done now says why in the place of its button, once for the same reason. */
  const choices = (actions: Action[], subject: string): Node[] => {
    const stops = new Set(actions.filter(a => a.off).map(a => a.why || a.label));
    return [...[...stops].map(why => el('span', why, 'con')), ...actions.filter(a => !a.off).map(a => actionButton(a, subject))];
  };
  let updateLiveActions: (() => void) | undefined;
  const renderCard = (card: Card) => {
    const box = el('article', '', `tam${card.half ? ' nua' : ''}${card.show ? ' hinh' : ''}${card.flag ? ' co' : ''}${card.on ? ' sang' : ''}`), words = el('div', '', 'chu'), name = el('h3', card.title);
    if (card.flag) { const flag = el('img'); flag.src = card.flag; flag.alt = ''; box.append(flag); } // the title beside it names the sect
    else if (card.icon) box.append(picture(card.icon));
    if (card.skill) { const icon = el('span', '', 'bieu'); paintIcon(icon, ...card.skill); box.append(icon); }
    if (card.tag) name.append(compactPrice(el('em', card.tag)));
    words.append(name);
    if (card.text) words.append(el('p', card.text));
    if (card.facts) {
      const facts = el('dl', '', 'su-that');
      for (const [name, value] of card.facts) { const line = el('div'); line.append(el('dt', name), el('dd', value)); facts.append(line); }
      words.append(facts);
    }
    for (const m of card.meters ?? []) words.append(renderMeter(m));
    box.append(words);
    for (const step of card.steps ?? []) {
      const line = el('div', '', 'buoc'), about = el('div'), button = step.action && actionButton(step.action, `${card.title} · ${step.title}`);
      about.append(el('b', step.title), el('p', step.text), ...(button ? reasons([step.action!], [button]) : []));
      line.append(about, button ?? el('span', step.left ?? '', 'con')); box.append(line);
    }
    if (card.chips?.length) { const set = el('div', '', 'chips'); set.append(...card.chips.map(a => chip(a, card.title))); box.append(set); }
    if (card.liveActions) {
      const actionsFor = card.liveActions, set = el('div', '', 'nut');
      box.append(set);
      let previous = '';
      const update = () => {
        const actions = actionsFor(live() ?? { map: '', dungeonSeconds: 0, dungeonChestState: '' });
        const key = JSON.stringify(actions);
        if (key === previous) return;
        previous = key;
        set.replaceChildren(...choices(actions, card.title));
      };
      update();
      updateLiveActions = () => { if (box.isConnected) update(); };
    }
    if (card.actions?.length) {
      const set = el('div', '', 'nut'); set.append(...choices(card.actions, card.title)); box.append(set);
    }
    return box;
  };
  const writeTo = (name: string, what: 'mail' | 'trade') => {
    show(what === 'mail' ? 'Hộp thư' : 'Giao dịch', () => {
      const to = list.querySelector<HTMLInputElement>('input[name="to"]'); if (!to) return;
      to.value = name;
      const form = to.closest('form')!;
      form.scrollIntoView({ block: 'center' });
      form.querySelector<HTMLElement>(what === 'mail' ? 'textarea[name="body"]' : 'select')?.focus({ preventScroll: true });
    });
  };
  // A name pressed in the chat or a report/block action from the player menu.
  window.addEventListener('cuutieu-player', event => {
    const name = (event as CustomEvent<string>).detail;
    show('Bạn bè', () => {
      for (const input of list.querySelectorAll<HTMLInputElement>('[data-player] input[name="name"]')) input.value = name;
      const form = list.querySelector<HTMLElement>('[data-player]');
      form?.scrollIntoView({ block: 'center' });
      form?.querySelector('select')?.focus({ preventScroll: true });
    });
  });
  /** The column of tabs: a popup's own, or the shelves of the bag and the counters of the shop. */
  const drawRail = () => {
    const restore = keepFocus(rail), { section } = current;
    const bagTab = (name: Shelf) => { shelf = name; picked = 0; clearStatus(); drawRail(); drawBag(); };
    const tabs: { name: string; on: boolean; pick: () => void }[] = section === 'Túi đồ' ? SHELVES.map(name => ({ name, on: name === shelf, pick: () => bagTab(name) }))
      : section === 'Cửa hàng' ? COUNTERS.map(name => ({ name, on: name === counter, pick: () => { counter = name; show('Cửa hàng'); } }))
      : panelTabs(section).map(name => ({ name, on: name === current.tab, pick: () => show(name) }));
    rail.setAttribute('aria-label', `Các thẻ trong ${section}`);
    rail.replaceChildren(...tabs.map(({ name, on, pick }) => {
      const button = el('button'); button.type = 'button';
      button.dataset.tab = name;
      button.setAttribute('aria-pressed', String(on));
      button.onclick = () => { if (!on) pick(); };
      button.append(tabIcon(name), el('span', tabName(name)));
      mark(button, countOf(name));
      return button;
    }));
    restore();
    rail.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  /** What stays above the list: the second row of tabs, and the refresh of the friends. */
  const subtabs = (): Node[] => {
    if (current.view === 'Bạn bè') {
      const refresh = el('button', 'Làm mới', 'phu lam-moi'); refresh.type = 'button';
      refresh.onclick = () => { void load(); void refreshWaiting(); };
      return [refresh];
    }
    const inner = innerTabs(current.tab);
    if (!inner.length) return [];
    const row = el('nav', '', 'the con');
    row.setAttribute('aria-label', `Các thẻ trong ${current.tab}`);
    for (const name of inner) {
      const button = el('button', tabName(name)); button.type = 'button';
      button.dataset.tab = name;
      button.setAttribute('aria-pressed', String(name === current.view));
      button.onclick = () => {
        if (name !== current.view) show(name, () => list.querySelector<HTMLButtonElement>('.con [aria-pressed=true]')?.focus({ preventScroll: true }));
      };
      row.append(button);
    }
    return [row];
  };
  const renderFriends = ({ friends, incoming, outgoing, saved, blocked = [] }: Friends) => {
    const content = document.createDocumentFragment();
    const action = (name: string, verb: string, label: string, quiet = false): Action =>
      ({ label, path: '/extras/friends/' + verb, body: { name }, quiet });
    const block = (name: string): Action => ({ label: 'Chặn', path: '/moderation/block', body: { name }, quiet: true,
      confirm: `Chặn ${name}? Bạn sẽ không thấy chat, thư, đề nghị giao dịch và lời mời kết bạn của họ.` });
    content.append(renderRow({ form: 'Kết bạn', path: '/extras/friends/add', submit: 'Gửi lời mời', fields: [{ name: 'name', label: 'Tên nhân vật' }] }));
    for (const [title, names, received] of [['Lời mời đến', incoming, true], ['Đã gửi', outgoing, false]] as const) {
      content.append(renderRow({ head: title, note: String(names.length) }));
      if (!names.length) content.append(renderCard({ title: received ? 'Chưa có lời mời đến' : 'Chưa gửi lời mời nào' }));
      for (const name of names) {
        const card = renderCard({ title: name, actions: received
          ? [action(name, 'accept', 'Đồng ý'), action(name, 'decline', 'Từ chối', true), block(name)]
          : [action(name, 'cancel', 'Thu hồi', true)] });
        card.dataset.invite = name;
        content.append(card);
      }
    }
    content.append(renderRow({ head: 'Bạn bè', note: `${friends.length}/50` }));
    if (!friends.length) content.append(renderCard({ title: 'Chưa có bạn' }));
    for (const { name, online } of friends) {
      content.append(renderCard({ title: name, tag: online ? 'Trực tuyến' : 'Ngoại tuyến', on: online, actions: [
        { label: 'Gửi thư', run: () => writeTo(name, 'mail') },
        { ...action(name, 'remove', 'Hủy kết bạn', true), confirm: `Hủy kết bạn với ${name}?` },
        block(name),
      ] }));
    }
    if (saved.length) content.append(renderRow({ head: 'Tên đã lưu', note: String(saved.length) }));
    for (const name of saved) {
      content.append(renderCard({ title: name, actions: [action(name, 'add', 'Kết bạn'), action(name, 'forget', 'Bỏ tên', true)] }));
    }
    const who: Field = { name: 'name', label: 'Tên nhân vật' };
    content.append(renderRow({ head: 'Chặn và báo cáo' }));
    const report = renderRow({ form: 'Báo cáo người chơi', path: '/moderation/report', submit: 'Gửi báo cáo',
      fields: [who, { name: 'reason', label: 'Lý do', options: REPORT_REASONS }, { name: 'detail', label: 'Mô tả thêm', optional: true }] }) as HTMLElement;
    const ban = renderRow({ form: 'Chặn người chơi', path: '/moderation/block', submit: 'Chặn', fields: [who] }) as HTMLElement;
    report.dataset.player = ban.dataset.player = '';
    content.append(report, ban);
    for (const name of blocked) {
      content.append(renderCard({ title: name, tag: 'Đã chặn', actions: [{ label: 'Bỏ chặn', path: '/moderation/unblock', body: { name }, quiet: true }] }));
    }
    return content;
  };
  const renderRow = (row: Row): Node => {
    if ('lookTabs' in row) return renderLookTabs();
    if ('sheet' in row) return renderSheet(row.sheet);
    if ('contacts' in row) return renderFriends(row.contacts);
    if ('bag' in row) return renderBag(row.bag);
    if ('wardrobe' in row) return renderWardrobe(row.wardrobe, row.stones, (label, path, id, subject, quiet, why) => {
      const action = buy(label, path, { id }, why, quiet), button = actionButton(action, subject);
      return [...reasons([action], [button]), button];
    }, () => actionButton(toShop('Trang phục')));
    if ('audio' in row) return volumeControls;
    if ('keys' in row) return renderKeys(row.keys);
    if ('head' in row) {
      const head = el('h4', row.head, 'nhom');
      if (row.note) head.append(el('small', row.note));
      return head;
    }
    if ('rank' in row) {
      const line = el('div', '', row.on ? 'hang sang' : 'hang'), words = el('div', '', 'chu');
      words.append(el('h3', row.title), el('p', row.text));
      line.append(el('b', String(row.rank)), words, compactPrice(el('span', row.value)));
      return line;
    }
    if ('task' in row) return renderTask(row);
    if (!('form' in row)) return renderCard(row);
    const form = el('form', '', 'mau');
    if (row.form) form.append(el('h3', row.form));
    if (row.note) form.append(el('p', row.note));
    for (const f of row.fields) {
      const label = el('label', f.label);
      const input = f.options ? el('select') : f.name === 'body' ? el('textarea') : el('input');
      if (input instanceof HTMLInputElement) {
        input.type = f.type ?? 'text';
        if (f.name === 'search') input.maxLength = 80;
        if (f.type === 'number') { input.min = f.optional ? '0' : '1'; input.step = '1'; }
      } else if (input instanceof HTMLTextAreaElement) {
        input.rows = 3;
        input.maxLength = 200;
        const count = el('small', '0/200');
        input.oninput = () => { count.textContent = input.value.length + '/' + input.maxLength; };
        label.append(' ', count);
      } else for (const o of f.options!) input.append(new Option(o, o));
      if (f.value !== undefined) input.value = f.value;
      if (f.max !== undefined && input instanceof HTMLInputElement) input.max = String(f.max);
      input.name = f.name; input.required = !f.optional;
      label.append(input); form.append(label);
    }
    const submit = el('button', row.submit, row.path === '/auth/delete-account' ? 'lam danger' : 'lam'); form.append(submit);
    if (row.unitPrice) {
      const quantity = form.querySelector<HTMLInputElement>('[name=quantity]')!, price = row.unitPrice;
      const total = () => { submit.textContent = quantity.validity.valid ? `Mua · ${viNumber(quantity.valueAsNumber * price)} Linh Thạch` : 'Mua'; };
      quantity.oninput = total;
      total();
    }
    if (row.stock) {
      const stock = row.stock, item = form.querySelector<HTMLSelectElement>('[name=item]')!;
      const quantity = form.querySelector<HTMLInputElement>('[name=quantity]')!, hint = el('small');
      const choose = () => {
        quantity.max = String(stock[item.value]);
        hint.textContent = `Trong túi: ${viNumber(stock[item.value])}. ${recentPrices(row.prices?.[item.value])}`;
      };
      item.onchange = choose;
      choose();
      form.append(hint);
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      const values = new FormData(form), body: Record<string, unknown> = {};
      for (const f of row.fields) {
        const v = String(values.get(f.name) ?? '');
        if (v || !f.optional) body[f.name] = f.type === 'number' ? Number(v) : v;
      }
      if (row.path === '/economy/market') {
        marketFilters = { search: String(body.search ?? ''), category: String(body.category), sort: String(body.sort) };
        void load();
        return;
      }
      const [path, id] = row.path.split('#'); // forms that act on one record carry its id after '#'
      void run(row.submit, path, id ? { ...body, id } : body, submit);
    };
    return form;
  };

  /** The API only knows the Linh Thạch of the last save, the room has them live. */
  const paintPurse = () => putText(purse, stones().toLocaleString('vi'));
  /** `ready` runs once the rows are there, instead of putting the focus back. */
  const show = (tab: PanelName, ready?: () => void) => {
    viewId++;
    mailPage = 0;
    marketFilters = newMarketFilters();
    forgetTrying();
    if (tab === 'Đạo Ảnh' || tab === 'Thời trang') lookShelf = tab;
    if (tab === 'Luyện đan') { shelf = tab; picked = 0; }
    current = panelRoute(tab);
    drawRail();
    list.replaceChildren(...subtabs());
    list.scrollTop = 0;
    clearStatus();
    document.getElementById('to')!.hidden = true;
    root.classList.toggle('tui', current.section === 'Túi đồ');
    root.classList.add('hoso');
    const art = el('img'); art.src = BAR_ICONS[current.section] ? hudIcon(BAR_ICONS[current.section]) : menuArt(current.section); art.alt = '';
    title.replaceChildren(art, current.section);
    root.hidden = false;
    paintPurse();
    markAll();
    void refreshWaiting();
    window.dispatchEvent(new CustomEvent('cuutieu-panel-view', { detail: { section: current.section, view: current.view, open: true } }));
    void load(false, ready);
  };
  /** From a button in the list: that button goes away, so the focus moves to the panel that opened. */
  const open = (tab: PanelName) => { show(tab); document.getElementById('sysclose')!.focus(); };
  const stale = () => {
    if (root.hidden || document.hidden) return false;
    const { view } = current;
    if (list.querySelector('form:focus-within')) return false;
    // A focused button in the cave or companion tab should not hold up progress meters.
    if (view === 'Động phủ' || view === 'Đồng hành' || view === 'Túi đồ') return true;
    if (list.contains(document.activeElement) && !document.activeElement?.closest('.the')) return false;
    if (current.section === 'Tông bang') return !Array.from(list.querySelectorAll('input')).some(input => input.value);
    if (view === 'Cửa hàng') return counter !== 'Trang phục';
    return current.section === 'Nhiệm vụ' || view === 'Tu luyện' || view === 'Tổng quan' || view === 'Trang bị';
  };
  setInterval(() => { if (stale()) void load(true, keepFocus(list), false, true); }, 10_000);
  new MutationObserver(() => { if (!root.hidden && current.view === 'Treo máy') void load(true); }).observe(document.getElementById('treo-nut')!, { attributeFilter: ['aria-pressed'] });
  onDevice(() => { if (!root.hidden) void load(); }); // open lists carry the wording of the old device
  // Keep .hoso/.tui while hidden=true so the exit transition fades in place instead of snapping to the old corner box.
  const close = () => { root.hidden = true; markAll(); window.dispatchEvent(new CustomEvent('cuutieu-panel-view', { detail: { section: current.section, view: current.view, open: false } })); };
  document.getElementById('sysclose')!.onclick = close;
  return {
    toggle(tab: PanelName) {
      const next = panelRoute(tab);
      const changesLook = (tab === 'Đạo Ảnh' || tab === 'Thời trang') && lookShelf !== tab;
      // the button of a popup closes it from any of its tabs, a link to one tab only from there
      const there = (HERO as readonly string[]).includes(tab) ? current.section === next.section : current.view === next.view;
      if (!root.hidden && there && !changesLook) close();
      else open(tab);
    },
    /** Live currencies in the header and on the overview without rebuilding the gear or the titles. */
    pulse() {
      if (!root.hidden && (current.view === 'Hoạt động' || current.view === 'Tu luyện')) updateLiveActions?.();
      if (root.hidden) return;
      paintPurse();
      if (current.view !== 'Tổng quan') return;
      const box = list.querySelector<HTMLElement>('.hoso-than'); if (box) paintCurrencies(box);
    },
    writeTo,
    retryRead,
    close,
    /** Forgets everything the last player saw. */
    reset() { lastTribulation = ''; viewId++; loadId++; forgetTrying(); root.hidden = true; root.classList.remove('hoso', 'tui'); list.replaceChildren(); rail.replaceChildren(); clearStatus(); drawBag = () => {}; current = panelRoute('Nhiệm vụ'); waiting = NOTHING; waitingId++; markAll(); shelf = 'Vật phẩm'; kind = ALL_KINDS; picked = 0; worn = 'weapon'; counter = 'Trang phục'; lookShelf = 'Đạo Ảnh'; window.dispatchEvent(new CustomEvent('cuutieu-panel-view', { detail: { section: current.section, view: current.view, open: false } })); },
  };
}
