import { gameAudio } from './game-audio';
// Panel behind the "Nhiều hơn" grid and the menu bar: plain lists and buttons over the REST API.
// Every value goes through textContent, because names, mails and listings are typed by other players.

import type { DailyQuest } from '../server/daily-quests';
import { REPORT_REASONS } from '../server/moderation-rules';
import { REALMS } from '../server/stats';
import { TOWER_PRIZE_RANKS, TOWER_REALM, TOWER_TIME_MS } from '../server/tower-rules';
import type { DropSource } from '../server/drops';
import { DROP_GEAR, GEAR, GEAR_SLOTS, GRADES, SHARDS_PER_PIECE, SUPPLIES, gearRefusal, gradeRank, leftToday, shardOf, stonesShort, type DropGear, type Piece } from '../server/shop-rules';
import { hudIcon, weaponIcons } from './hud';
import { KEYS, byDevice, isTouch, onDevice, type KeyRow } from './keys';
import { keepFocus } from './keep-focus';
import { forgetTrying, renderWardrobe, type Wardrobe } from './fashion-panel';
import { AUTO_SKILLS, HEAL_STEPS, PILL_STEPS, loadSettings, saveSettings, type Settings } from './auto-farm';
import { CAVE_SEED_COST, SKILLS, bridgeLack, pillRefusal, tribulationText } from '../server/rules';
import { daoAnhName } from '../server/dao-anh';
import { SECTS, currentSect } from '../server/sects';
import { FARM_ART, ITEM_ART } from './farm-art';
import { MOUNT_ART, WING_ICONS, daoAnhFace } from './looks';
import { portraitUrl } from './portraits';
import { artUrl } from './repo-art';
import { ANIMALS, CROPS, FARM_PRICES, FERTILIZE_COST, MILK_TASK_GOAL, MILK_TASK_REWARD, PEN_SIZE, PLOTS, animalSellValue, beastStage, cropStage, expandCost, todayKey, type Farm } from '../server/farm-rules';

/** `act` sends a room message instead of calling the API. `quiet` is a secondary button, `on` marks the choice already taken,
 *  `run` stays on this machine; it returns true, or what to report, when the list has to be drawn again.
 *  `off` disables it and `why` tells the player what is missing. Set `off` only when the data at hand proves the server would refuse. */
type Action = { label: string; body?: Record<string, unknown>; quiet?: boolean; on?: boolean; off?: boolean; why?: string; confirm?: string }
  & ({ path: string; act?: undefined; run?: undefined } | { path?: undefined; act: [string, string?]; run?: undefined } | { path?: undefined; act?: undefined; run: (press: (action: string) => void, open: (tab: string) => void) => boolean | string | void });
type Field = { name: string; label: string; type?: 'number' | 'email' | 'password'; options?: string[]; optional?: boolean };
type Item = { name: string; icon: string; badge?: string; text: string; empty?: boolean; actions?: Action[] };
type Friends = { friends: { name: string; online: boolean }[]; incoming: string[]; outgoing: string[]; saved: string[]; blocked?: string[] };
/** One thing in the panel. `half` cards sit two to a line, `show` ones with a large picture because the look is what is chosen; `chips` are the choices under the text. */
type Card = { title: string; text?: string; icon?: string; tag?: string; on?: boolean; half?: boolean; show?: boolean; meters?: [label: string, have: number, need: number][]; chips?: Action[]; actions?: Action[] };
type Row =
  | { bag: Record<string, Item[]> }
  | { mailTabs: number }
  | { contacts: Friends }
  | { keys: KeyRow[] }
  | { adminUsers: true }
  | { wardrobe: Wardrobe; stones?: number } // with `stones` it sells, without it is the closet
  | { counters: Counter[]; stones: number }
  | { head: string; note?: string }
  | { rank: number; title: string; text: string; value: string; on?: boolean }
  | Card
  | { form: string; path: string; fields: Field[]; submit: string };

/** These three have their own button on the menu bar, so the "Nhiều hơn" grid leaves them out. */
const ON_BAR = ['Nhiệm vụ', 'Tu luyện', 'Túi đồ'];
const MENU_ART = import.meta.glob<string>('./menu/*.webp', { eager: true, query: '?url', import: 'default' }); // made by design/anh-hud.py
const MENU_ICONS: Record<string, string> = { 'Hằng ngày': 'hang-ngay', 'Động phủ': 'dong-phu', 'Nông trại': 'nong-trai', 'Đạo Ảnh': 'dao-anh', 'Thời trang': 'thoi-trang', 'Thú cưỡi': 'thu-cuoi', 'Chợ': 'cho', 'Cửa hàng': 'cua-hang',
  'Thư & bạn': 'thu-ban', 'Tông & bang': 'tong-bang', 'Xếp hạng': 'xep-hang', 'Treo máy': 'treo-may', 'Phím tắt': 'phim-tat', 'Tài khoản': 'tai-khoan' };

/** The trial tower, the goal after the last realm (issue #242). */
function towerCard(realm: string, t: any): Card {
  const about = `Một Tháp Linh mỗi tầng, hạ trong ${TOWER_TIME_MS / 1000} giây. Không giới hạn lượt, không thưởng Linh Thạch hay tu vi. Qua tầng 5, 10, 20 nhận ngoại hình; danh hiệu tháp từ tầng 5.`;
  if (realm !== TOWER_REALM) return { title: 'Tháp Thử Thách', icon: 'ui2-2', tag: 'Chưa mở', text: `Mở khi đạt ${TOWER_REALM}.` };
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

export async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (auth()?.token ?? '') },
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Máy chủ báo lỗi ${res.status}`);
  return data;
}
const get = (path: string) => call('GET', path);
export const me = async () => (await get('/auth/character')).character;

const ICONS: Record<string, string> = { 'Linh Thảo': 'item4-2', 'Linh Ngư': 'item4-5', 'Thú Cốt': 'item4-6', 'Hồi Xuân Đan': 'item4-0', 'Ngưng Khí Đan': 'item4-1',
  'Trúc Cơ Đan': 'item2-1', 'Kết Đan Hoàn': 'item2-0', 'Nguyên Anh Đan': 'item3-0' };
const SOURCES: Record<string, string> = { 'Linh Thảo': 'Dùng để luyện đan và rèn đồ. Hái ở mục Hằng ngày hoặc mua ở Cửa hàng.', 'Linh Ngư': 'Dùng để luyện đan. Câu ở mục Hằng ngày hoặc mua ở Cửa hàng.', 'Thú Cốt': 'Dùng để luyện Cổ Thần thể. Cứ hạ 3 quái được 1, đánh chung thì tính theo phần sát thương.' };
const SUPPLY_USE: Record<string, string> = { 'Hồi Xuân Đan': 'Hồi đầy khí huyết và linh lực.', 'Linh Thảo': 'Dùng để luyện đan và rèn đồ.', 'Linh Ngư': 'Dùng để luyện đan.' };
const YI_JING = ['Sinh Tử', 'Nhân Quả', 'Chân Giả', 'Luân Hồi', 'Sát Lục', 'Cấm Chế', 'Thời Gian', 'Không Gian'];
const ORIGINS = ['Kim', 'Mộc', 'Thủy', 'Hỏa', 'Thổ', 'Lôi', 'Sinh Tử', 'Nhân Quả', 'Thái Sơ'];
const HOA_PHAM = ['Làm thợ điêu khắc', 'Mở quán trà', 'Dạy học sơn thôn', 'Ngắm tuyết hóa phàm'];
const ARTIFACTS = ['Nghịch Mệnh Châu', 'Phá Hồn Tiên', 'Phong Tiên Ấn'];
/** Gear looks better at +4 and again at +8. */
const GEAR_ICONS: Record<string, string[]> = { armor: ['armor4-2', 'armor2-3', 'armor3-3'], boots: ['armor3-4', 'armor4-4', 'armor2-4'], ring: ['armor3-8', 'armor4-10', 'armor3-10'] };
const gearIcon = (slot: string, plus = 0) => GEAR_ICONS[slot][plus >= 8 ? 2 : plus >= 4 ? 1 : 0];
const BEAST_ICONS: Record<string, string> = { 'Văn Thú': 'beast4-5', 'Lôi Oa': 'beast2-11' };
const BAR_ICONS: Record<string, string> = { 'Nhiệm vụ': 'ui4-10', 'Tu luyện': 'ui4-5', 'Túi đồ': 'ui4-7' };
const BEASTS: Record<string, string> = { 'Bò': 'bo', 'Gà': 'ga', 'Heo': 'heo', 'Dê': 'de' };
const menuArt = (name: string) => MENU_ART[`./menu/${MENU_ICONS[name]}.webp`];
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
const dropItems = (c: any): Item[] => {
  const have: Record<string, number> = c.state.inventory ?? {};
  return Object.values(DROP_GEAR).filter(x => have[x.name] > 0).map((x): Item => {
    const worn: Piece | undefined = c.state.equipment[x.slot], refusal = gearRefusal(x, c.realm, worn), body = { item: x.name };
    return { name: x.name, icon: dropIcon(x, c.weapon), badge: `×${have[x.name]}`,
      text: `${GEAR_SLOTS[x.slot]} ${x.grade}, mặc từ ${x.realm}. ${compareGear(x, worn)}. Chưa mặc thì bán được ở mục Chợ.`,
      actions: [
        { label: 'Mặc', path: '/extras/equipment/wear', body, off: !!refusal, why: refusal, confirm: `Mặc ${x.name}? Món này sẽ gắn với nhân vật${worn ? ` và thay hẳn ${worn.name}` : ''}, cấp cường hóa giữ nguyên.` },
        { label: 'Phân giải (+1 mảnh)', path: '/extras/equipment/dismantle', body, quiet: true, confirm: gradeRank(x) > gradeRank(worn) ? `${x.name} tốt hơn món đang đeo. Vẫn phân giải?` : undefined }] };
  });
};

const mountIcon = (name: string) => artUrl(MOUNT_ART[name]);
const wingIcon = (name: string) => WING_ICONS[name];

type Counter = 'Trang phục' | 'Trang bị' | 'Đồ rơi' | 'Vật phẩm' | 'Thú cưỡi';
let counter: Counter = 'Trang phục'; // kept while the list reloads after a purchase
const toShop = (to: Counter): Action => ({ label: 'Mở Cửa hàng', quiet: true, run: (_press, open) => { counter = to; open('Cửa hàng'); } });
const wardrobeOf = (c: any): Wardrobe => ({ owned: c.state.fashion?.owned ?? [], worn: c.state.fashion?.worn ?? {}, gender: c.gender, weapon: c.weapon });
/** A button that is off, with the reason under the card, as soon as there is one. */
const buy = (label: string, path: string, body: Record<string, unknown>, why: string, quiet = false): Action => ({ label, path, body, quiet, off: !!why, why });
/** What the game sells, by counter. `c` is the character as the server has it right now. */
const SHOP: Record<Counter, (c: any, stones: number) => Row[] | Promise<Row[]>> = {
  'Trang phục': (c, stones) => [{ wardrobe: wardrobeOf(c), stones }],
  'Trang bị': (c, stones) => GRADES.flatMap((grade): Row[] => {
    const goods = Object.entries(GEAR).filter(([, x]) => x.grade === grade);
    if (!goods.length) return []; // the grades above only drop
    return [{ head: grade, note: `từ ${goods[0][1].realm}, giữ nguyên cấp cường hóa` }, ...goods.map(([id, x]): Row => {
      const worn: Piece | undefined = c.state.equipment[x.slot], refusal = gearRefusal(x, c.realm, worn), have = worn?.name === x.name;
      return { half: true, title: x.name, icon: x.slot === 'weapon' ? weaponIcons(c.weapon)[gradeRank(x) - 1] : GEAR_ICONS[x.slot][gradeRank(x) - 1], on: have, tag: have ? 'Đang đeo' : `${x.price.toLocaleString('vi')} LT`,
        text: `${GEAR_SLOTS[x.slot]}. ${compareGear(x, worn)}.`,
        actions: have ? [] : [buy('Mua', '/shop/buy', { id }, refusal || stonesShort(x.price, stones))] };
    })];
  }).concat({ title: 'Bậc cao hơn Địa phẩm', text: 'Không bán ở đây. Quái và boss từ Xích Sa Mạc trở đi làm rơi, xem tỉ lệ ở quầy Đồ rơi.' }),
  'Đồ rơi': async c => {
    const { sources } = await get('/extras/equipment/drops') as { sources: DropSource[] }, have: Record<string, number> = c.state.inventory ?? {};
    return [{ title: 'Trang bị rơi từ quái', text: `Hạ quái có tỉ lệ ra một món ngẫu nhiên trong bốn món của bậc. Đánh chung thì mỗi con vẫn ra nhiều nhất một món, gây sát thương càng nhiều càng dễ nhận. Vào Bí cảnh cùng đội thì tỉ lệ nhân theo số người. Phân giải món thừa trong Túi đồ được 1 mảnh, ${SHARDS_PER_PIECE} mảnh đổi một món tự chọn.` },
      ...GRADES.flatMap((grade): Row[] => {
        const goods = Object.values(DROP_GEAR).filter(x => x.grade === grade), from = sources.filter(s => s.grade === grade);
        if (!goods.length) return []; // sold, not dropped
        const shard = shardOf(grade), shards = have[shard] ?? 0;
        return [{ head: grade, note: `mặc từ ${goods[0].realm}` },
          { title: 'Tỉ lệ mỗi lần hạ', tag: `${shards} mảnh`, text: [...new Set(from.map(s => s.place))].map(place => `${place}: ${from.filter(s => s.place === place).map(s => `${s.monster} ${s.chance.toLocaleString('vi')}%`).join(', ')}.`).join(' ') },
          ...goods.map((x): Row => {
            const worn: Piece | undefined = c.state.equipment[x.slot], on = worn?.name === x.name;
            return { half: true, title: x.name, icon: dropIcon(x, c.weapon), on, tag: on ? 'Đang đeo' : have[x.name] ? `Có ${have[x.name]}` : undefined, text: `${GEAR_SLOTS[x.slot]}. ${compareGear(x, worn)}.`,
              actions: [buy(`Đổi ${SHARDS_PER_PIECE} mảnh`, '/extras/equipment/exchange', { item: x.name }, shards < SHARDS_PER_PIECE ? `Còn thiếu ${SHARDS_PER_PIECE - shards} ${shard}` : '', true)] };
          })];
      })];
  },
  'Vật phẩm': (c, stones) => [{ head: 'Đan dược và nguyên liệu', note: 'có thêm lượt lúc nửa đêm' }, ...Object.entries(SUPPLIES).map(([id, x]): Row => {
    const left = leftToday(id, c.state.shop);
    return { title: id, icon: itemIcon(id), tag: `${x.price} LT`, meters: [['Còn lượt hôm nay', left, x.daily]], text: `${SUPPLY_USE[id]} Đang có ${c.state.inventory[id] ?? 0}.`, actions: [
      buy('Mua 1', '/shop/buy', { id, quantity: 1 }, left ? stonesShort(x.price, stones) : 'Hết lượt hôm nay'),
      ...(left >= 5 && stones >= x.price * 5 ? [buy(`Mua 5 (${x.price * 5} LT)`, '/shop/buy', { id, quantity: 5 }, '', true)] : [])] };
  })],
  'Thú cưỡi': async (c, stones) => {
    const m = await get('/extras/mounts');
    const rows = (list: Record<string, number>, owned: string[], icon: (name: string) => string): Row[] => Object.entries(list).map(([name, price]) => {
      const has = owned.includes(name); // the API puts away what is already owned, so those get no button here
      return { half: true, show: true, title: name, icon: icon(name), on: has, tag: has ? 'Đã có' : `${price.toLocaleString('vi')} LT`, actions: has ? [] : [buy('Mua', '/extras/mounts/buy', { name }, stonesShort(price, stones))] };
    });
    return [{ head: 'Thú cưỡi', note: 'tốc độ +50%' }, ...rows(m.mounts, c.state.mounts, mountIcon), { head: 'Cánh', note: 'tốc độ +15%' }, ...rows(m.wings, c.state.wings, wingIcon)];
  },
};
const COUNTERS = Object.keys(SHOP) as Counter[];

let mailPage = 0;
const TABS: Record<string, (friendsOpen: boolean, stones: () => number) => Promise<Row[]>> = {
  'Nhiệm vụ': async () => {
    const [q, story, c] = await Promise.all([get('/extras/quests'), get('/progression/story'), me()]);
    const daily = q.daily.map((task: DailyQuest): Row => {
      const done = task.done >= task.goal;
      return { title: task.title, icon: 'ui4-10', tag: task.claimed ? 'Đã nhận' : done ? 'Hoàn thành' : undefined, on: done && !task.claimed,
        text: `Thưởng ${task.reward} Linh Thạch và ${task.reward} tu vi.`,
        meters: [['Tiến độ', task.done, task.goal]],
        actions: task.claimed ? [] : [{ label: 'Nhận thưởng', path: '/extras/quests/claim',
          body: { kind: 'daily', id: task.id, stamp: q.stamp }, off: !done, why: `Còn thiếu ${task.goal - task.done} lượt` }] };
    });
    const weekly = (): Row => {
      const x = q.weekly;
      const lacks = ([[x.kills - x.doneKills, 'quái'], [x.herbs - x.doneHerbs, 'Linh Thảo']] as [number, string][]).filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}`), done = !lacks.length;
      return { title: 'Nhiệm vụ tuần', icon: 'ui4-10', tag: x.claimed ? 'Đã nhận' : done ? 'Hoàn thành' : undefined, on: done && !x.claimed,
        text: `Thưởng ${x.reward} Linh Thạch và ${x.reward} tu vi.`,
        meters: [['Hạ quái', x.doneKills, x.kills], ['Linh Thảo', x.doneHerbs, x.herbs]],
        actions: x.claimed ? [] : [{ label: 'Nhận thưởng', path: '/extras/quests/claim', body: { kind: 'weekly' }, off: !done, why: `Còn thiếu ${lacks.join(' và ')}` }] };
    };
    return [
      { title: 'Chính tuyến', icon: 'item4-10', text: story.objective ? `${story.current}. Mục tiêu: ${story.objective}.` : story.current, meters: [['Chương', story.chapter, story.total]],
        actions: [{ label: 'Nhận thưởng chương', path: '/progression/story/claim', off: !story.claimable, why: story.lack }] },
      { head: 'Định kỳ' },
      { title: 'Điểm danh', icon: 'ui4-7', text: 'Mỗi ngày một lần. Đi liền nhiều ngày, thưởng càng lớn (tối đa 7).', actions: [{ label: 'Điểm danh', path: '/extras/checkin' }] },
      { head: 'Nhiệm vụ ngày · Đổi lúc 0h (giờ Việt Nam)' }, ...daily,
      { head: 'Tuần và tông môn' }, weekly(),
      c.state.sect ? { title: 'Nhiệm vụ tông môn', icon: 'ui4-3', text: `Nộp 2 Linh Thảo cho ${currentSect(c.state.sect)}.`, actions: [{ label: 'Nộp', path: '/social/sect/task' }] }
        : { title: 'Nhiệm vụ tông môn', icon: 'ui4-3', tag: 'Chưa mở', text: 'Bái nhập tông môn ở mục Tông & bang để mở.' },
    ];
  },
  'Hằng ngày': async () => {
    const c = await me(), have: Record<string, number> = c.state.inventory ?? {};
    return [
      { head: 'Thu thập', note: 'chờ 5 giây mỗi lần' },
      { half: true, title: 'Câu cá', icon: 'item4-5', text: `Linh Ngư, đang có ${have['Linh Ngư'] ?? 0}`, actions: [{ label: 'Thả câu', path: '/extras/gather/fish' }] },
      { half: true, title: 'Hái linh thảo', icon: 'item4-2', text: `Linh Thảo, đang có ${have['Linh Thảo'] ?? 0}`, actions: [{ label: 'Hái', path: '/extras/gather/herb' }] },
      { head: 'Phiêu lưu' },
      { title: 'Kỳ ngộ', icon: 'item4-10', text: 'Nhận tu vi, có khi thêm Linh Thạch. Chờ 60 giây.', actions: [{ label: 'Tìm kỳ ngộ', path: '/extras/cultivation/encounter' }] },
      { title: 'Bí cảnh', icon: 'ui2-2', text: 'Chờ 10 phút kể từ khi vào. Vào cùng đội: quái có máu và thưởng nhân theo số người, ai cũng mở được rương.', actions: [
        { label: 'Vào', act: ['dungeon', 'enter'] }, { label: 'Vào cùng đội', act: ['dungeon', 'party'] }, { label: 'Mở rương', act: ['dungeon', 'chest'], quiet: true }, { label: 'Rời', act: ['dungeon', 'leave'], quiet: true }] },
      towerCard(c.realm, await get('/tower')),
      { head: 'Thành tựu' },
      { title: c.state.title || 'Chưa đeo danh hiệu', icon: 'ui4-3', text: 'Danh hiệu tăng chỉ số khi đeo.',
        chips: (c.state.titles ?? []).map((title: string) => ({ label: title, path: '/extras/achievements/wear', body: { title }, on: title === c.state.title })),
        actions: [{ label: 'Nhận thành tựu', path: '/extras/achievements/claim' }] },
    ];
  },
  'Tu luyện': async () => {
    const odds = await get('/progression/tribulation'), c = await me(); // in this order: the first call saves the room's progress, the second reads the save
    const risk = odds && ` Độ kiếp cần ${tribulationText(c.realm)}. Tỉ lệ thành công ${odds.chance}%, ${odds.pill ? 'tự dùng 1 Ngưng Khí Đan dù thành hay bại' : 'không có Ngưng Khí Đan để dùng'}. Nếu thành công, tu vi về 0. Nếu thất bại, mất 30% tu vi (${odds.loss.toLocaleString('vi')}).`;
    const origins: string[] = c.state.origins ?? [];
    const artifact = c.state.artifact || ARTIFACTS[0];
    const done: string[] = c.state.hoaPhamDone ?? [];
    const crossed = c.state.bridge || 0, noBridge = bridgeLack(c.realm, crossed, c.cultivation);
    return [
      { title: `${c.realm}, tầng ${c.layer}`, icon: 'ui4-5', text: `Tu vi ${c.cultivation.toLocaleString('vi')}.${risk ?? ''}`, actions: [{ label: 'Độ thiên kiếp', path: '/progression/tribulation' }] },
      { head: 'Rèn luyện' },
      { title: 'Cổ Thần thể', icon: 'item4-6', text: 'Mỗi lần luyện cần 2 Thú Cốt.', meters: [['Sao', c.state.bodyStar || 0, 9]], actions: [{ label: 'Luyện thể', path: '/extras/cultivation/body' }] },
      { title: 'Cầu Đạp Thiên', icon: 'ui4-3', text: crossed && !REALMS.slice(-2).includes(c.realm) ? 'Cầu đã vượt được tính vào xếp hạng khi đạt Đại Thiên Tôn.' : undefined,
        meters: [['Cầu', crossed, 9]], actions: [{ label: 'Vượt cầu', path: '/extras/cultivation/bridge', off: !!noBridge, why: noBridge }] },
      { head: 'Đạo pháp' },
      { title: byDevice('Pháp bảo (G)', 'Pháp bảo'), icon: 'icon-ding', chips: ARTIFACTS.map(name => ({ label: name, act: ['equipArtifact', name], on: name === artifact })) },
      { title: 'Ý Cảnh', text: c.state.yiJing ? undefined : 'Chưa chọn', chips: YI_JING.map(name => ({ label: name, path: '/extras/cultivation/yijing', body: { name }, on: name === c.state.yiJing })) },
      { title: 'Bản Nguyên', tag: `${origins.length}/3`, text: 'Chọn tối đa 3, bấm lại để bỏ.',
        chips: ORIGINS.map(name => ({ label: name, path: '/extras/cultivation/origin', body: { name }, on: origins.includes(name) })) },
      { title: 'Hóa phàm', text: 'Mỗi trải nghiệm một lần.', tag: `${done.length}/${HOA_PHAM.length}`,
        chips: HOA_PHAM.map(experience => ({ label: experience, path: '/extras/cultivation/hoapham', body: { experience }, on: done.includes(experience), off: done.includes(experience) })) },
    ];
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
    return [{ bag: {
      'Vật phẩm': Object.entries(have).filter(([name, n]) => n > 0 && !Object.hasOwn(DROP_GEAR, name)).map(([name, n]) => ({
        name, icon: itemIcon(name), badge: String(n), text: r.recipes[name] ? effect(name) : SOURCES[name] ?? (SHARDS.has(name) ? `Đủ ${SHARDS_PER_PIECE} mảnh thì đổi được một món tự chọn cùng bậc ở Cửa hàng, quầy Đồ rơi.` : FARM_PRICES[name] ? `Nông sản, bán ${FARM_PRICES[name]} Linh Thạch mỗi cái ở mục Nông trại.` : 'Mua bán được ở mục Chợ.'),
        actions: r.recipes[name] ? [drink(name)] : [] })),
      'Trang bị': Object.entries(GEAR_SLOTS).map(([slot, label]): Item => {
        const item = c.state.equipment?.[slot];
        const forged = GEAR[`${slot}-linh`], canCraft = gradeRank(item) < gradeRank(forged); // the forge knows one grade only
        const stats = [item?.atk ? `+${item.atk} công` : '', item?.hp ? `+${item.hp} HP` : ''].filter(Boolean).join(', ');
        const actions: Action[] = [];
        if (item && item.plus < 10) actions.push({ label: 'Cường hóa', path: '/extras/equipment/enhance', body: { slot } });
        if (canCraft) actions.push({ label: 'Rèn', path: '/extras/equipment/craft', body: { slot } });
        const desc = item
          ? `${item.grade || label}${stats ? ` (${stats})` : ''}.${item.plus < 10 ? ` Cường hóa: ${(item.plus + 1) * 50} LT, thêm 1 công.` : ' Đã tối đa +10, không cường hóa thêm được.'}`
          : '';
        const craftHint = canCraft ? ` Rèn ${forged.name}: 100 LT, 3 Linh Thảo${item?.plus ? ' (đặt lại +0)' : ''}.` : '';
        return { name: item?.name ?? `Chưa có ${label.toLowerCase()}`, icon: slot === 'weapon' ? weaponIcons(c.weapon)[item?.plus >= 8 ? 2 : item?.plus >= 4 ? 1 : 0] : gearIcon(slot, item?.plus), empty: !item, badge: item && `+${item.plus}`,
          text: (desc + craftHint).trim(), actions };
      }).concat(dropItems(c)),
      'Luyện đan': Object.entries<any>(r.recipes).map(([name, x]) => {
        const lacks = [['Linh Thảo', x.herbs], ['Linh Ngư', x.fish]].filter(([k, n]) => (have[k] ?? 0) < n).map(([k, n]) => `${n - (have[k] ?? 0)} ${k}`);
        return { name, icon: ICONS[name] ?? 'item4-10', empty: lacks.length > 0,
          text: `${effect(name)} Cần ${x.herbs} Linh Thảo${x.fish ? ` và ${x.fish} Linh Ngư` : ''}. ${lacks.length ? '' : 'Đủ nguyên liệu.'}`.trim(),
          actions: [{ label: 'Luyện', path: '/life/alchemy/craft', body: { pill: name }, off: lacks.length > 0, why: `Còn thiếu ${lacks.join(' và ')}` }] };
      }),
    } }];
  },
  'Động phủ': async (_, stones) => {
    const [b, c] = await Promise.all([get('/life/beasts'), me()]);
    const plots: any[] = c.state.cave.plots;
    const empty = plots.filter(p => !p).length, sowable = Math.min(empty, Math.floor(stones() / CAVE_SEED_COST));
    const noSeed = empty ? stonesShort(CAVE_SEED_COST, stones()) : ''; // a full garden shows in the meter, not as an error
    return [
      { title: `Dược viên cấp ${c.state.cave.level}`, icon: 'item4-2',
        meters: [['Đang trồng', plots.filter(Boolean).length, plots.length], ['Đã chín', plots.filter(p => p && p.readyAt <= Date.now()).length, plots.length]],
        actions: [{ ...buy(`Trồng (${CAVE_SEED_COST} LT)`, '/life/cave/plant', {}, noSeed), off: !empty || !!noSeed },
          { ...buy(sowable ? `Trồng tất cả (${sowable} ô, ${sowable * CAVE_SEED_COST} LT)` : 'Trồng tất cả', '/life/cave/plant', { all: true }, noSeed), off: !empty || !!noSeed },
          { label: 'Thu hoạch', path: '/life/cave/harvest' },
          { label: `Nâng cấp (${c.state.cave.level * 100} LT)`, path: '/life/cave/upgrade', quiet: true }] },
      { head: 'Linh thú' },
      ...b.beasts.map((x: any): Row => {
        const extraLv = Math.max(0, (x.level || 1) - 1);
        const stageAtk = x.stage === 'Tiến hóa' ? 8 : x.stage === 'Trưởng thành' ? 4 : 0;
        const atk = extraLv * 2 + stageAtk, hp = extraLv * 15 + stageAtk * 5, active = x.name === b.activeBeast;
        return { title: x.name, icon: BEAST_ICONS[x.name], tag: active ? 'Đang theo' : undefined, on: active,
          text: `Cấp ${x.level} · ${x.stage} · thân mật ${x.intimacy}${atk || hp ? ` · +${atk} công, +${hp} HP` : ''}`, actions: [
          { label: 'Cho ăn', path: '/life/beasts/feed', body: { name: x.name } },
          ...(active ? [] : [{ label: 'Cho theo', path: '/life/beasts/active', body: { name: x.name }, quiet: true }])] };
      }),
    ];
  },
  'Nông trại': async () => {
    const [{ farm, now }, c] = await Promise.all([get('/farm') as Promise<{ farm: Farm; now: number }>, me()]);
    const plots = farm.plots, ripe = plots.filter(p => p && cropStage(p, now) === 'chin').length, have: Record<string, number> = c.state.inventory ?? {};
    const needWater = plots.filter(p => p && cropStage(p, now) !== 'chin' && !p.watered).length;
    const needFert = plots.filter(p => p && cropStage(p, now) !== 'chin' && !p.fertilized).length;
    const today = todayKey(now), milkTask = farm.milkTask?.date === today ? farm.milkTask : { date: today, count: 0, claimed: false };
    const minutes = (ms: number) => `${ms / 60_000} phút`;
    const stock: Row[] = Object.entries(FARM_PRICES).filter(([item]) => have[item] > 0).map(([item, price]): Row => ({
      half: true, title: `${have[item]} ${item}`, icon: itemIcon(item), text: `${price} LT mỗi cái`, actions: [{ label: `Bán hết (+${have[item] * price} LT)`, path: '/farm/sell', body: { item } }] }));
    return [
      { head: 'Ruộng' },
      { title: `${plots.length}/${PLOTS.length} ô ruộng`, icon: 'soil', text: `Tưới nước miễn phí, giảm 30% giờ. Bón phân ${FERTILIZE_COST} LT mỗi ô, giảm 25% giờ và thêm 1 sản lượng.`,
        meters: [['Đang trồng', plots.filter(Boolean).length, plots.length], ['Đã chín', ripe, plots.length]], actions: [
        { label: 'Thu hoạch tất cả', path: '/farm/harvest' },
        ...(needWater ? [{ label: `Tưới nước (${needWater})`, path: '/farm/water' }] : []),
        ...(needFert ? [{ label: `Bón phân (${needFert} · ${needFert * FERTILIZE_COST} LT)`, path: '/farm/fertilize' }] : []),
        ...(plots.length < PLOTS.length ? [{ label: `Khai hoang (${expandCost(plots.length)} LT)`, path: '/farm/expand', quiet: true }] : [])] },
      { title: 'Gieo mọi ô trống', text: `${plots.filter(p => !p).length} ô trống`,
        chips: Object.entries(CROPS).map(([crop, x]) => ({ label: `${crop} · ${x.seed} LT · ${minutes(x.ms)}`, path: '/farm/plant', body: { crop } })) },
      { head: 'Chuồng' },
      { title: 'Vắt sữa Bò hôm nay', icon: 'sua-bo', text: `Thưởng ${MILK_TASK_REWARD} LT.`, tag: milkTask.claimed ? 'Đã nhận' : undefined,
        meters: [['Số lần', milkTask.count, MILK_TASK_GOAL]],
        actions: !milkTask.claimed && milkTask.count >= MILK_TASK_GOAL ? [{ label: `Nhận +${MILK_TASK_REWARD} LT`, path: '/farm/task/milk' }] : [] },
      ...Object.entries(ANIMALS).map(([animal, x]): Row => {
        const pen = farm.animals[animal] ?? [], count = (s: string) => pen.filter(b => beastStage(b, now, x) === s).length, body = { animal };
        const oldNote = x.maxEggs ? ` ${count('gia')} con già (đẻ tối đa ${x.maxEggs} lứa).` : '';
        const collectLabel = animal === 'Bò' ? 'Vắt sữa' : animal === 'Gà' ? 'Lấy trứng' : 'Thu';
        const sellTarget = x.sellPrice && pen.length ? (pen.find(b => beastStage(b, now, x) === 'gia') ?? pen[0]) : undefined;
        return { title: animal, icon: BEASTS[animal], tag: `${pen.length}/${PEN_SIZE}`, on: count('xong') > 0,
          text: `${count('doi')} đói · ${count('an')} đang nuôi · ${count('xong')} thu được.${oldNote} Ăn ${x.feedAmount} ${x.feed}, sau ${minutes(x.ms)} cho ${x.yield} ${x.product}${x.once ? ' rồi xuất chuồng' : ''}.`, actions: [
          ...(count('xong') ? [{ label: collectLabel, path: '/farm/animal/collect', body }] : []),
          ...(count('doi') ? [{ label: 'Cho ăn', path: '/farm/animal/feed', body }] : []),
          ...(pen.length < PEN_SIZE ? [{ label: `Mua (${x.cost} LT)`, path: '/farm/animal/buy', body, quiet: true }] : []),
          ...(sellTarget ? [{ label: `Bán ${beastStage(sellTarget, now, x) === 'gia' ? 'gà già' : animal.toLowerCase()} (+${animalSellValue(x, sellTarget)} LT)`, path: '/farm/animal/sell', body, quiet: true }] : [])] };
      }),
      { head: 'Kho nông sản' },
      ...(stock.length ? stock : [{ title: 'Kho trống', text: 'Thu hoạch xong sẽ hiện nút Bán hết tại đây.' }]),
    ];
  },
  'Đạo Ảnh': async () => {
    const s = await get('/progression/story');
    return Object.entries<any>(s.catalog).map(([name, x]): Row => {
      const owned = s.daoAnh.includes(name), active = s.activeDaoAnh === name;
      return { half: true, show: true, title: daoAnhName(name), icon: portraitUrl(daoAnhFace(name), 'lanh'), text: x.daoThong, on: active,
        tag: active ? 'Đang dùng' : owned ? 'Đã có' : x.price === null ? 'Chính tuyến' : `${x.price} LT`,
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
      { head: 'Thú cưỡi', note: 'tốc độ +50%' }, ...rows(c.state.mounts ?? [], c.state.activeMount, mountIcon, 'Chưa có thú cưỡi'),
      { head: 'Cánh', note: 'tốc độ +15%' }, ...rows(c.state.wings ?? [], c.state.activeWing, wingIcon, 'Chưa có cánh')];
  },
  'Cửa hàng': async () => {
    const c = await get('/shop'), stones: number = c.spirit_stones;
    return [{ counters: COUNTERS, stones }, ...(await SHOP[counter](c, stones))];
  },
  'Chợ': async () => {
    const [m, a, t, c] = await Promise.all([get('/economy/market'), get('/economy/auctions'), get('/economy/trades'), me()]);
    const items = Object.entries(c.state.inventory ?? {}).filter(([, n]) => Number(n) > 0).map(([k]) => k);
    const item: Field = { name: 'item', label: 'Vật phẩm', options: items };
    const none = (title: string): Row[] => [{ title }];
    const listings: Row[] = m.listings.map((l: any): Row => ({ title: l.item_name, icon: itemIcon(l.item_name), tag: `${l.price} LT`, text: `Người bán: ${l.seller_name}`, actions: [
      l.seller_character_id === c.id ? { label: 'Gỡ', path: '/economy/market/cancel', body: { id: l.id }, quiet: true } : { label: 'Mua', path: '/economy/market/buy', body: { id: l.id } }] }));
    const auctions: Row[] = a.auctions.flatMap((x: any): Row[] => {
      const card: Card = { title: x.item_name, icon: itemIcon(x.item_name), tag: `${x.current_bid} LT`, on: x.highest_bidder_id === c.id,
        text: `${x.seller_name} · tới ${new Date(x.ends_at).toLocaleString('vi-VN')}${x.highest_bidder_id === c.id ? ' · bạn đang dẫn đầu' : ''}` };
      return x.seller_character_id === c.id
        ? [{ ...card, actions: [{ label: 'Chốt', path: '/economy/auction/close', body: { id: x.id } }] }]
        : [card, { form: '', path: '/economy/auction/bid#' + x.id, submit: 'Trả giá', fields: [{ name: 'amount', label: 'Giá của bạn', type: 'number' }] }];
    });
    const trades: Row[] = t.trades.map((x: any): Row => ({ title: x.item_name, icon: itemIcon(x.item_name), tag: `${x.price} LT`, text: `${x.seller_name} → ${x.buyer_name}`, actions: [
      ...(x.seller_character_id === c.id ? [] : [{ label: 'Nhận', path: '/economy/trade/accept', body: { id: x.id } }]),
      { label: 'Hủy', path: '/economy/trade/cancel', body: { id: x.id }, quiet: true }] }));
    return [
      { head: 'Sạp hàng', note: 'thuế 5%' },
      { form: 'Đăng bán', path: '/economy/market/list', submit: 'Đăng bán', fields: [item, { name: 'price', label: 'Giá', type: 'number' }] },
      ...(listings.length ? listings : none('Chưa ai đăng bán')),
      { head: 'Đấu giá' },
      { form: 'Mở phiên đấu giá', path: '/economy/auction/create', submit: 'Mở đấu giá', fields: [item, { name: 'startPrice', label: 'Giá khởi điểm', type: 'number' }] },
      ...auctions,
      { head: 'Giao dịch riêng' },
      { form: 'Gửi đề nghị', path: '/economy/trade/offer', submit: 'Gửi đề nghị', fields: [item, { name: 'to', label: 'Tên người mua' }, { name: 'price', label: 'Giá', type: 'number' }] },
      ...trades,
    ];
  },
  'Thư & bạn': async friendsOpen => {
    const [contacts, m] = await Promise.all([get('/extras/friends') as Promise<Friends>, friendsOpen ? null : get('/extras/mail?page=' + mailPage)]);
    const tabs = { mailTabs: contacts.incoming.length };
    if (friendsOpen) return [tabs, { contacts: { ...contacts, blocked: (await get('/moderation/blocks')).blocked } }];
    return [
      tabs,
      { form: 'Gửi thư', path: '/extras/mail/send', submit: 'Gửi', fields: [{ name: 'to', label: 'Tên người nhận' },
        { name: 'body', label: 'Nội dung', optional: true }, { name: 'stones', label: 'Linh Thạch kèm', type: 'number', optional: true }] },
      { head: 'Thư đến' },
      ...(m.more || mailPage ? [{ title: `Trang ${mailPage + 1}`, text: 'Thư còn Linh Thạch chưa nhận luôn ở trang 1.', actions: [
        { label: 'Mới hơn', quiet: true, off: !mailPage, run: () => `trang ${mailPage--}` },
        { label: 'Cũ hơn', quiet: true, off: !m.more, run: () => `trang ${++mailPage + 1}` }] }] : []),
      ...(m.mails.length ? m.mails.map((x: any): Row => ({ title: x.from_name, text: x.body, tag: x.spirit_stones ? `+${x.spirit_stones} LT` : undefined, on: !x.claimed_at,
        actions: x.claimed_at ? [] : [{ label: 'Nhận', path: '/extras/mail/claim', body: { id: x.id } }] })) : [{ title: 'Chưa có thư' }]),
    ];
  },
  'Tông & bang': async () => {
    const [g, p, c] = await Promise.all([get('/social/guilds'), get('/social/parties'), me()]);
    return [
      { head: 'Tông môn' },
      c.state.sect ? { title: currentSect(c.state.sect), icon: 'ui4-3', tag: 'Đã bái nhập', on: true }
        : { title: 'Chưa có tông môn', text: 'Chọn một tông môn để bái nhập.', chips: SECTS.map(sect => ({ label: sect, path: '/social/sect/join', body: { sect } })) },
      { head: 'Tổ đội', note: '+10% mỗi đồng đội cùng bản đồ · Rời game hẳn sẽ rời đội' },
      ...partyRows(p),
      { head: 'Bang hội', note: '+5% Linh Thạch, tu vi mỗi cấp trên cấp 1' },
      ...guildRows(g),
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
    const s = loadSettings(), names = SKILLS[(window as any).__auth?.weapon] ?? {};
    const pick = (label: string, change: Partial<Settings>, on: boolean): Action => ({ label, on, run: () => { saveSettings({ ...loadSettings(), ...change }); return true; } });
    const percent = (n: number) => (n ? `Dưới ${n}%` : 'Không dùng');
    return [
      { title: 'Treo máy đánh quái', icon: menuArt('Treo máy'), text: `Tự đánh quái khi đang mở game. Tự di chuyển thì tạm nhường, thả ra thì cày tiếp.${byDevice(' Phím tắt: T.', '')}`,
        actions: [{ label: 'Bật hoặc tắt', run: press => press('farm') }] },
      { head: 'Cách đánh' },
      { title: 'Phạm vi', text: 'Quanh chỗ đứng: tính từ nơi bật, hết quái thì quay về.', chips: [pick('Quanh chỗ đứng', { scope: 'spot' }, s.scope === 'spot'), pick('Cả bản đồ', { scope: 'map' }, s.scope === 'map')] },
      { title: 'Boss', text: 'Từ Huyết Nham Hiệp trở đi, các bản đồ chỉ có boss.', chips: [pick('Bỏ qua boss', { boss: false }, !s.boss), pick('Đánh boss', { boss: true }, s.boss)] },
      { title: 'Chiêu được dùng', text: 'Chiêu đang hồi hoặc thiếu linh lực thì đánh thường.',
        chips: AUTO_SKILLS.map(k => pick(names[k] ?? k, { skills: s.skills.includes(k) ? s.skills.filter(x => x !== k) : [...s.skills, k] }, s.skills.includes(k))) },
      { head: 'Giữ mạng' },
      { title: `Hồi bằng ${names.e ?? 'chiêu 3'}`, text: 'Theo phần trăm khí huyết.', chips: HEAL_STEPS.map(n => pick(percent(n), { healAt: n }, s.healAt === n)) },
      { title: 'Dùng Hồi Xuân Đan', text: 'Theo phần trăm khí huyết. Hết đan thì báo, không tự mua.', chips: PILL_STEPS.map(n => pick(percent(n), { pillAt: n }, s.pillAt === n)) },
      { head: 'Điểm dừng' },
      { title: 'Khi đủ tu vi độ kiếp', text: 'Không bao giờ tự độ kiếp. Trọng thương thì luôn dừng.', chips: [pick('Cày tiếp', { stopWhenReady: false }, !s.stopWhenReady), pick('Tự dừng', { stopWhenReady: true }, s.stopWhenReady)] },
    ];
  },
  'Phím tắt': async () => [{ keys: isTouch() ? KEYS.filter(row => row.touch) : KEYS }],
  'Tài khoản': async () => {
    const { guest, email, emailVerified, mailReady, admin, deleteAt, character } = await get('/auth/character');
    const leave: Row = { title: 'Đăng xuất', text: guest ? 'Tài khoản khách chưa gắn email sẽ mất nhân vật khi đăng xuất.' : 'Lưu tiến trình và về màn hình đăng nhập.',
      actions: [{ label: 'Đăng xuất', quiet: true, run: () => window.dispatchEvent(new CustomEvent('cuutieu-ask-logout', { detail: { guest } })) }] };
    // Deleting is scheduled, not done at once: until then the same place takes it back.
    const remove: Row[] = deleteAt ? [{ title: 'Tài khoản đang chờ xóa', on: true,
      text: `Sẽ xóa vĩnh viễn sau ${new Date(deleteAt).toLocaleString('vi')}. Trước lúc đó vẫn chơi và hủy được.${guest ? ' Đăng xuất là không hủy được nữa.' : ''}`,
      actions: [{ label: 'Hủy xóa tài khoản', path: '/auth/delete-account/cancel' }] }] : [
      { title: 'Xóa tài khoản', text: `Sau 7 ngày, ${guest ? 'nhân vật và vật phẩm' : 'nhân vật, vật phẩm và email'} bị xóa hẳn. Trong 7 ngày đó hủy được. ${guest ? `Gõ đúng tên ${character.name} để xác nhận.` : 'Nhập lại mật khẩu để xác nhận.'}` },
      { form: '', path: '/auth/delete-account', submit: 'Xóa sau 7 ngày', fields: [
        guest ? { name: 'name', label: 'Tên nhân vật' } : { name: 'password', label: 'Mật khẩu', type: 'password' }] },
    ];
    return guest ? [
      { title: 'Tài khoản khách', icon: menuArt('Tài khoản'), text: 'Nhân vật chỉ nằm trên trình duyệt này. Gắn email để không mất.' },
      { form: 'Gắn email', path: '/auth/upgrade', submit: 'Gắn email', fields: [
        { name: 'email', label: 'Email', type: 'email' }, { name: 'password', label: 'Mật khẩu (từ 8 ký tự)', type: 'password' }] },
      leave, ...remove,
    ] : [{ title: 'Tài khoản đã gắn email', icon: menuArt('Tài khoản'), tag: emailVerified ? 'Đã xác nhận' : 'Chưa xác nhận',
      text: `${email}. Đăng nhập được trên thiết bị khác.${emailVerified ? '' : mailReady
        ? ' Mở liên kết trong thư để xác nhận email. Dưới Trúc Cơ phải xác nhận mới chuyển được Linh Thạch.'
        : ' Máy chủ chưa bật gửi email nên chưa xác nhận được. Đạt Trúc Cơ thì chuyển được Linh Thạch.'}`,
      actions: emailVerified || !mailReady ? undefined : [{ label: 'Gửi lại thư xác nhận', path: '/auth/verify-email/send' }] },
      { form: 'Đổi mật khẩu', path: '/auth/password', submit: 'Đổi mật khẩu', fields: [
        { name: 'oldPassword', label: 'Mật khẩu cũ', type: 'password' }, { name: 'password', label: 'Mật khẩu mới', type: 'password' }] },
      leave, ...remove, ...(admin ? await adminRows() : [])];
  },
};

const LOG_ACTIONS: Record<string, string> = { mute: 'cấm chat', unmute: 'bỏ cấm chat', ban: 'khóa', unban: 'mở khóa', resolve: 'đóng báo cáo về' };
type Person = { name: string; online: boolean };
type Member = Person & { leader: boolean };
type PartyView = { limit: number } & (
  { id: string; members: Member[]; leader: boolean } | { id?: undefined; invites: { id: string; name: string }[] }
);
type Guild = { id: string; name: string; level: number; fund: string };
type GuildView = { limit: number } & (
  { mine: Guild; members: Member[]; leader: boolean; applications: Person[] } |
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

function guildRows(g: GuildView): Row[] {
  if (!g.mine) return [
    { form: 'Lập bang mới · 50 LT', path: '/social/guild/create', submit: 'Lập bang', fields: [{ name: 'name', label: 'Tên bang' }] },
    ...g.guilds.map((x): Card => ({ title: x.name, tag: `${x.size}/${g.limit}`, text: `Cấp ${x.level} · Quỹ ${x.fund} LT`,
      actions: [{ label: x.pending ? 'Đã gửi đơn' : x.size >= g.limit ? 'Đã đầy' : 'Xin vào', off: x.pending || x.size >= g.limit,
        path: '/social/guild/join', body: { id: x.id } }] })),
  ];
  const { id, name, level, fund } = g.mine;
  const rows: Row[] = [{ title: name, tag: `${g.members.length}/${g.limit}`, text: `Cấp ${level} · Quỹ ${fund} LT`, actions: [
    { label: 'Góp 20 LT', path: '/social/guild/contribute' },
    { label: 'Rời bang', path: '/social/guild/leave', quiet: true, confirm: `Rời bang ${name}?` +
      (g.leader ? (g.members.length === 1 ? ' Bang sẽ giải tán.' : ' Chức bang chủ sẽ tự chuyển cho thành viên khác.') : '') },
  ] }];
  if (g.applications.length) rows.push({ head: 'Đơn xin vào bang' },
    ...g.applications.map((a): Card => ({ title: a.name, tag: a.online ? 'Đang online' : 'Ngoại tuyến', actions: [
      { label: 'Duyệt', path: '/social/guild/approve', body: { id, name: a.name }, off: g.members.length >= g.limit },
      { label: 'Từ chối', path: '/social/guild/reject', body: { id, name: a.name }, quiet: true },
    ] })), { head: 'Thành viên bang' });
  return rows.concat(roster(g.members, g.leader, id));
}

const CHANNELS: Record<string, string> = { world: 'Thế giới', guild: 'Bang', friend: 'Riêng', mail: 'Thư' };
const at = (time: string | number) => new Date(time).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Only drawn for admins; the server checks every one of these calls again. */
async function adminRows(): Promise<Row[]> {
  const [{ reports }, { sanctions }, { log }] = await Promise.all(['reports', 'sanctions', 'log'].map(page => get('/moderation/admin/' + page)));
  const act = (label: string, path: string, body: Record<string, unknown>, confirm?: string): Action => ({ label, path: '/moderation/admin/' + path, body, confirm, quiet: true });
  const note: Field = { name: 'note', label: 'Ghi chú', optional: true }, name: Field = { name: 'name', label: 'Tên nhân vật' };
  return [
    { head: 'Quản trị: người chơi' },
    { adminUsers: true },
    { head: 'Quản trị: báo cáo', note: String(reports.length) },
    ...reports.map((x: any): Row => ({ title: `${x.target_name}: ${x.reason}`, tag: at(x.created_at),
      text: [`Người báo cáo: ${x.reporter_name}`, x.detail, ...x.chat.map((c: any) => `[${CHANNELS[c.channel] ?? c.channel} ${at(c.at)}] ${c.text}`)].filter(Boolean).join('\n'),
      actions: [act('Cấm chat 1 giờ', 'mute', { name: x.target_name, minutes: 60 }), act('Cấm chat 1 ngày', 'mute', { name: x.target_name, minutes: 1440 }),
        act('Khóa tài khoản', 'ban', { name: x.target_name }, `Khóa tài khoản của ${x.target_name}?`), act('Đã xử lý', 'resolve', { id: x.id })] })),
    { form: 'Cấm chat', path: '/moderation/admin/mute', submit: 'Cấm chat', fields: [name, { name: 'minutes', label: 'Số phút', type: 'number' }, note] },
    { form: 'Khóa tài khoản', path: '/moderation/admin/ban', submit: 'Khóa', fields: [name, note] },
    { head: 'Đang bị phạt', note: String(sanctions.length) },
    ...sanctions.map((x: any): Row => ({ title: x.name, text: [x.banned ? 'Đã khóa tài khoản' : '', x.muted_until ? `Cấm chat đến ${at(x.muted_until)}` : ''].filter(Boolean).join('\n'),
      actions: [...(x.banned ? [act('Mở khóa', 'unban', { name: x.name })] : []), ...(x.muted_until ? [act('Bỏ cấm chat', 'unmute', { name: x.name })] : [])] })),
    { head: 'Nhật ký' },
    ...log.map((x: any): Row => ({ title: `${x.admin_name} ${LOG_ACTIONS[x.action] ?? x.action} ${x.target_name}`, tag: at(x.created_at),
      text: [x.until_at ? `Đến ${at(x.until_at)}` : '', x.note].filter(Boolean).join('\n') })),
  ];
}

/** The key list has no keys to show on a touch screen, so it goes by another name there. */
const tabName = (tab: string) => (tab === 'Phím tắt' ? byDevice(tab, 'Hướng dẫn') : tab);

/** Turns a server answer into one readable line; fields without a label here are skipped. */
const LABELS: Record<string, string> = {
  bought: 'Đã mua', caught: 'Nhận', received: 'Nhận', equipped: 'Đã mặc', gathered: 'Nhận', crafted: 'Luyện được', used: 'Đã dùng', text: '', cultivationGain: 'tu vi +', gained: 'Linh Thảo +',
  readyInSeconds: 'chín sau (giây)', streak: 'chuỗi ngày', claimed: 'Linh Thạch +', unlocked: 'mở Đạo Ảnh', completed: 'xong chương',
  bridge: 'cầu', bodyStar: 'sao', activeMount: 'thú cưỡi', activeWing: 'cánh', caveLevel: 'cấp động phủ', insight: 'ngộ', title: 'danh hiệu', message: '',
};
export function summarize(data: any): string {
  if (data?.incoming === true) return 'người này đã gửi lời mời cho bạn';
  if (typeof data?.success === 'boolean') return data.success ? `thành công, đạt ${data.realm}` : `thất bại, còn ${data.cultivation} tu vi`; // tribulation
  const parts = Object.entries(LABELS).filter(([k]) => ['string', 'number'].includes(typeof data?.[k])).map(([k, label]) => `${label} ${data[k]}`.trim());
  if (typeof data?.reward === 'number') parts.push(`thưởng ${data.reward}`);
  return parts.join(' · ') || 'xong';
}

/** Posts an action, tells the player the result and lets the game refresh. */
export async function runAction(label: string, path: string, body: Record<string, unknown>, report: Report = logReport): Promise<boolean> {
  const token = auth()?.token;
  try {
    // The server signs out every other place; this names the one to keep.
    const data = await call('POST', path, path === '/auth/password' ? { ...body, sessionId: auth()?.sessionId } : body);
    if (token !== auth()?.token) return false; // logged out or switched account while the request was in flight
    if (path === '/auth/password') window.dispatchEvent(new CustomEvent('cuutieu-token', { detail: data.token }));
    report(label, summarize(data), true);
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

/** Builds the panel; `toggle` opens it on a given tab. `stones` reads the live Linh Thạch, the API only knows the last save; `press` runs a HUD action and `send` a room message; both report back through `ask`. */
export function mountPanel(stones: () => number, press: (action: string, ask: Ask) => void, send: (type: string, payload: string | undefined, ask: Ask) => void) {
  const root = document.getElementById('system')!, title = document.getElementById('sysname')!, more = document.getElementById('more')!, list = document.getElementById('sysrows')!, status = document.getElementById('sysstatus')!;
  let current = 'Nhiệm vụ', loadId = 0, shelf = 'Vật phẩm', picked = 0, reasonId = 0, shown = ''; // shelf and picked keep the bag where it was after an action
  let friendsOpen = false, viewId = 0, badgeId = 0;
  let adminUsersQuery = '', adminUsersFilter = 'all', adminUsersPage = 0, adminUsersSelectedId: string | null = null, adminUsersReqId = 0;

  // Update the invitation count without replacing a mail draft or its focus.
  const refreshBadge = async () => {
    const id = ++badgeId, view = viewId;
    const contacts: Friends | undefined = await get('/extras/friends').catch(() => undefined);
    if (!contacts || view !== viewId || id !== badgeId) return;
    const button = list.querySelector<HTMLButtonElement>('.thu-ban button[title]');
    if (button) setInviteCount(button, contacts.incoming.length);
  };

  const report: Report = (label, text, ok) => {
    status.className = ok ? '' : 'loi';
    status.replaceChildren(el('b', `${ok ? '✓' : '⚠ Lỗi ·'} ${label}: `), text);
  };
  const waiting = (label: string) => { status.className = ''; status.textContent = `${label}: đang thực hiện…`; };
  const clearStatus = () => { status.className = 'cho'; // idle: phones give its line to the list
    status.textContent = 'Kết quả thao tác sẽ hiện ở đây.'; };
  /** `quiet` keeps the list as it is unless the data changed, so a refresh never swallows a click or the focus. */
  const load = async (quiet = false, restore = keepFocus(list), keepFriendDraft = false) => {
    const badge = badgeId;
    const id = quiet ? loadId : ++loadId; // a quiet refresh must not cancel a real load
    const art = el('img'); art.src = BAR_ICONS[current] ? hudIcon(BAR_ICONS[current]) : menuArt(current); art.alt = '';
    title.replaceChildren(art, tabName(current));
    let nodes: Node[], data = '';
    try {
      const rows = await TABS[current](friendsOpen, stones);
      data = JSON.stringify(rows);
      if (quiet && data === shown) return;
      nodes = rows.map(renderRow);
    } catch (e) {
      if (quiet || (keepFriendDraft && list.childElementCount)) return;
      const p = el('p', (e as Error).message, 'err'); p.setAttribute('role', 'alert'); nodes = [p];
    }
    // Keep invitation and guild name drafts intact while membership changes.
    if (quiet && current === 'Tông & bang' && (list.contains(document.activeElement) ||
      Array.from(list.querySelectorAll('input')).some(input => input.value))) return;
    if (id !== loadId) return; // another tab was opened meanwhile
    const draft = keepFriendDraft ? list.querySelector<HTMLInputElement>('input[name="name"]')?.value : undefined;
    shown = data;
    list.replaceChildren(...(nodes.length ? nodes : [el('p', 'Chưa có gì ở đây')]));
    if (draft) {
      const input = list.querySelector<HTMLInputElement>('input[name="name"]');
      if (input) input.value = draft;
    }
    restore();
    if (badge !== badgeId && current === 'Thư & bạn' && !friendsOpen) void refreshBadge();
  };
  const run = async (label: string, path: string, body: Record<string, unknown>, button: HTMLButtonElement) => {
    const restore = keepFocus(list); // taken before the button turns itself off and drops the focus
    button.disabled = true; waiting(label);
    // Concurrent actions can redraw the same view while this request is pending.
    const view = viewId, who = auth(); // one object per login: a password change swaps only the token inside it
    const ok = await runAction(label, path, body, (...args) => {
      if (view === viewId && !root.hidden) report(...args);
      else logReport(...args);
    });
    if (who !== auth()) return;
    // A conflict can mean the other player already changed the relationship.
    // A reopened friends tab may also have loaded before this request committed.
    const friendAction = path.startsWith('/extras/friends/') && current === 'Thư & bạn' && !root.hidden;
    if (friendAction && !friendsOpen) void refreshBadge();
    if ((!ok || view !== viewId) && friendAction && friendsOpen) {
      await load(false, view === viewId ? restore : keepFocus(list), true);
    } else if (view !== viewId || root.hidden) {
      button.disabled = false;
      return;
    } else if (ok && path === '/extras/friends/add' && current === 'Thư & bạn' && friendsOpen) {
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
    const b = el('button', a.label, a.quiet ? 'phu' : 'lam'); b.type = 'button'; b.disabled = !!a.off;
    b.onclick = () => {
      if (a.confirm && !window.confirm(a.confirm)) return;
      if (a.run) { const done = a.run(action => press(action, { label, report }), open); if (done) { report(label, done === true ? 'đã lưu' : done, true); void load(true); } }
      else if (a.act) {
        waiting(label); send(a.act[0], a.act[1], { label, report });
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
  const picture = (name: string) => { const img = el('img'); img.src = FARM_ART[name] ?? (name.includes('/') ? name : hudIcon(name)); img.alt = ''; return img; };
  const renderBag = (bag: Record<string, Item[]>): Node => {
    const box = el('div'), shelves = el('div', '', 'the'), grid = el('div', '', 'luoi'), detail = el('div', '', 'ta');
    const draw = () => {
      const restore = keepFocus(box);
      const items = bag[shelf], item = items[picked = Math.min(picked, Math.max(0, items.length - 1))];
      shelves.replaceChildren(...Object.keys(bag).map(name => {
        const b = el('button', name); b.type = 'button'; b.setAttribute('aria-pressed', String(name === shelf));
        b.onclick = () => { shelf = name; picked = 0; draw(); };
        return b;
      }), el('span', `${stones().toLocaleString('vi')} Linh Thạch`, 'tien'));
      grid.replaceChildren(...items.map((x, i) => {
        const b = el('button', '', x.empty ? 'o trong' : 'o'); b.type = 'button';
        b.setAttribute('aria-pressed', String(i === picked)); b.setAttribute('aria-label', x.name); b.title = x.name;
        b.append(picture(x.icon)); if (x.badge) b.append(el('b', x.badge));
        b.onclick = () => { picked = i; draw(); };
        return b;
      }), ...Array.from({ length: Math.max(0, 18 - items.length) }, () => el('span', '', 'o')));
      if (!item) { detail.replaceChildren(el('p', 'Túi trống. Hái Linh Thảo hoặc câu cá ở mục Hằng ngày.')); restore(); return; }
      const words = el('div'); words.append(el('p', item.name, 'ten'), el('p', item.text));
      const buttons = (item.actions ?? []).map(a => actionButton(a, item.name));
      words.append(...reasons(item.actions ?? [], buttons));
      detail.replaceChildren(picture(item.icon), words, ...buttons);
      restore();
    };
    draw(); box.append(shelves, grid, detail);
    return box;
  };
  const volumeControls = el('div', '', 'am-luong');
  for (const channel of ['music', 'effects'] as const) {
    const label = el('label'), slider = el('input'), value = el('span');
    slider.type = 'range';
    slider.setAttribute('aria-label', channel === 'music' ? 'Nhạc nền' : 'Âm thanh hiệu ứng');
    const sync = () => {
      slider.value = String(gameAudio.volume(channel));
      value.textContent = slider.value === '0' ? 'Tắt' : slider.value + '%';
      slider.setAttribute('aria-valuetext', value.textContent);
    };
    slider.oninput = () => gameAudio.setVolume(channel, slider.valueAsNumber);
    if (channel === 'effects') slider.onchange = () => gameAudio.play('cast');
    slider.onpointerup = () => slider.blur();
    window.addEventListener('cuutieu-volume', sync);
    sync();
    label.append(channel === 'music' ? 'Nhạc nền' : 'Hiệu ứng', slider, value);
    volumeControls.append(label);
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
    box.append(volumeControls, el('p', touch ? 'Chạm vào từng dòng để dùng. Chạm hoặc giữ trên bản đồ để đi, chạm vào người chơi khác để mở menu.' : 'Bấm vào từng dòng cũng dùng được.'), grid);
    return box;
  };
  const chip = (a: Action, subject: string) => {
    const b = actionButton(a, subject); b.className = 'chip'; b.setAttribute('aria-pressed', String(!!a.on));
    return b;
  };
  const renderMeter = ([label, have, need]: [string, number, number]) => {
    const bar = el('div', '', 'thanh'), shown = Math.min(have, need);
    bar.style.setProperty('--v', String(need ? shown / need : 0));
    bar.append(el('span', label), el('b', `${shown}/${need}`));
    return bar;
  };
  const renderCard = (card: Card) => {
    const box = el('article', '', `tam${card.half ? ' nua' : ''}${card.show ? ' hinh' : ''}${card.on ? ' sang' : ''}`), words = el('div', '', 'chu'), name = el('h3', card.title);
    if (card.icon) box.append(picture(card.icon));
    if (card.tag) name.append(el('em', card.tag));
    words.append(name);
    if (card.text) words.append(el('p', card.text));
    for (const m of card.meters ?? []) words.append(renderMeter(m));
    box.append(words);
    if (card.chips?.length) { const set = el('div', '', 'chips'); set.append(...card.chips.map(a => chip(a, card.title))); box.append(set); }
    if (card.actions?.length) {
      const set = el('div', '', 'nut'), buttons = card.actions.map(a => actionButton(a, card.title));
      set.append(...buttons); words.append(...reasons(card.actions, buttons)); box.append(set);
    }
    return box;
  };
  const openMailTab = (friends: boolean, recipient?: string) => {
    viewId++;
    friendsOpen = friends; mailPage = 0;
    list.replaceChildren();
    clearStatus();
    void load(false, () => {
      list.scrollTop = 0;
      const to = list.querySelector<HTMLInputElement>('input[name="to"]');
      if (recipient && to) {
        to.value = recipient;
        list.querySelector<HTMLInputElement>('input[name="body"]')?.focus();
      } else list.querySelector<HTMLButtonElement>('.the [aria-pressed=true]')?.focus({ preventScroll: true });
    });
  };
  // A name pressed in the chat.
  window.addEventListener('cuutieu-player', event => {
    const name = (event as CustomEvent<string>).detail;
    show('Thư & bạn');
    friendsOpen = true; viewId++;
    void load(false, () => {
      for (const input of list.querySelectorAll<HTMLInputElement>('[data-player] input[name="name"]')) input.value = name;
      const form = list.querySelector<HTMLElement>('[data-player]');
      form?.scrollIntoView({ block: 'center' });
      form?.querySelector('select')?.focus({ preventScroll: true });
    });
  });
  const setInviteCount = (button: HTMLButtonElement, count: number) => {
    button.textContent = `Bạn bè · ${count} lời mời`;
    button.title = `${count} lời mời đến`;
  };
  const renderMailTabs = (count: number) => {
    const tabs = el('div', '', 'the thu-ban');
    for (const friends of [false, true]) {
      const button = el('button', friends ? '' : 'Hộp thư');
      button.setAttribute('aria-pressed', String(friends === friendsOpen));
      if (friends) setInviteCount(button, count);
      button.onclick = () => { if (friends !== friendsOpen) openMailTab(friends); };
      tabs.append(button);
    }
    if (friendsOpen) {
      const refresh = el('button', 'Làm mới');
      refresh.onclick = () => void load();
      tabs.append(refresh);
    }
    return tabs;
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
      if (!names.length) content.append(el('p', received ? 'Chưa có lời mời đến.' : 'Chưa gửi lời mời nào.'));
      for (const name of names) {
        const card = renderCard({ title: name, actions: received
          ? [action(name, 'accept', 'Đồng ý'), action(name, 'decline', 'Từ chối', true), block(name)]
          : [action(name, 'cancel', 'Thu hồi', true)] });
        card.dataset.invite = name;
        content.append(card);
      }
    }
    content.append(renderRow({ head: 'Bạn bè', note: `${friends.length}/50` }));
    if (!friends.length) content.append(el('p', 'Chưa có bạn.'));
    for (const { name, online } of friends) {
      content.append(renderCard({ title: name, tag: online ? 'Trực tuyến' : 'Ngoại tuyến', on: online, actions: [
        { label: 'Gửi thư', run: () => openMailTab(false, name) },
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
  const renderAdminUsers = (): Node => {
    const box = el('div', '', 'ad-users');
    const searchForm = el('form', '', 'mau ad-search');
    const searchLabel = el('label', 'Tìm tên hoặc email');
    const searchInput = el('input');
    searchInput.type = 'search';
    searchInput.placeholder = 'Tên nhân vật hoặc email…';
    searchInput.value = adminUsersQuery;
    searchLabel.append(searchInput);
    const searchBtn = el('button', 'Tìm', 'lam');
    searchBtn.type = 'submit';
    searchForm.append(searchLabel, searchBtn);
    if (adminUsersQuery) {
      const clearBtn = el('button', 'Xóa', 'phu');
      clearBtn.type = 'button';
      clearBtn.onclick = () => {
        adminUsersQuery = ''; searchInput.value = '';
        adminUsersPage = 0; adminUsersSelectedId = null;
        void drawUsers();
      };
      searchForm.append(clearBtn);
    }

    const filters = el('div', '', 'the ad-filters');
    const filterList: [string, string][] = [
      ['all', 'Tất cả'], ['online', 'Trực tuyến'], ['guest', 'Khách'], ['sanctioned', 'Bị phạt'], ['deleting', 'Chờ xóa'],
    ];
    const filterBtns = filterList.map(([key, label]) => {
      const b = el('button', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(key === adminUsersFilter));
      b.onclick = () => {
        if (key === adminUsersFilter) return;
        adminUsersFilter = key;
        adminUsersPage = 0;
        adminUsersSelectedId = null;
        for (const btn of filterBtns) btn.setAttribute('aria-pressed', String(btn === b));
        void drawUsers();
      };
      return b;
    });
    filters.append(...filterBtns);

    const listBox = el('div', '', 'ad-list');
    const pager = el('div', '', 'ad-pager');
    box.append(searchForm, filters, listBox, pager);

    const renderDetail = async (id: string, target: HTMLElement) => {
      target.replaceChildren(el('p', 'Đang tải chi tiết…'));
      const reqId = adminUsersReqId;
      try {
        const { user: d } = await get(`/moderation/admin/users/${encodeURIComponent(id)}`);
        if (reqId !== adminUsersReqId || adminUsersSelectedId !== id) return;
        const lines = el('div', '', 'ad-detail-lines');
        lines.append(
          el('p', `Email: ${d.email ? `${d.email} (${d.emailVerified ? 'đã xác nhận' : 'chưa xác nhận'})` : 'Chưa gắn email'}`),
          el('p', `Bản đồ: ${d.map ?? 'Chưa có'} · Bang hội: ${d.guildName ?? 'Không có'}`),
          el('p', `Số báo cáo đã nhận: ${d.reportCount}`),
        );
        if (d.sanctionsLog?.length) {
          lines.append(el('p', 'Các lần bị xử phạt:'));
          for (const l of d.sanctionsLog) {
            const line = `${at(l.created_at)} · ${l.admin_name} ${LOG_ACTIONS[l.action] ?? l.action}${l.until_at ? ` (đến ${at(l.until_at)})` : ''}${l.note ? `: ${l.note}` : ''}`;
            lines.append(el('p', line, 'ad-log-line'));
          }
        } else {
          lines.append(el('p', 'Chưa từng bị xử phạt.'));
        }
        target.replaceChildren(lines);
        if (d.name) {
          const act = (label: string, path: string, body: Record<string, unknown>, confirm?: string): Action =>
            ({ label, path: '/moderation/admin/' + path, body, confirm, quiet: path !== 'ban' });
          const actions: Action[] = [];
          if (!d.isAdmin) {
            if (d.mutedUntil) actions.push(act('Bỏ cấm chat', 'unmute', { name: d.name }));
            else actions.push(act('Cấm chat 1 giờ', 'mute', { name: d.name, minutes: 60 }), act('Cấm chat 1 ngày', 'mute', { name: d.name, minutes: 1440 }));
            if (d.banned) actions.push(act('Mở khóa', 'unban', { name: d.name }));
            else actions.push(act('Khóa tài khoản', 'ban', { name: d.name }, `Khóa tài khoản của ${d.name}?`));
          } else {
            if (d.mutedUntil) actions.push(act('Bỏ cấm chat', 'unmute', { name: d.name }));
            if (d.banned) actions.push(act('Mở khóa', 'unban', { name: d.name }));
          }
          if (actions.length) {
            const nut = el('div', '', 'nut');
            nut.append(...actions.map(a => actionButton(a, d.name)));
            target.append(nut);
          }
        }
      } catch (e) {
        if (reqId !== adminUsersReqId) return;
        const err = el('p', (e as Error).message, 'err');
        err.setAttribute('role', 'alert');
        target.replaceChildren(err);
      }
    };

    const drawUsers = async () => {
      const reqId = ++adminUsersReqId;
      const restore = keepFocus(box);
      listBox.replaceChildren(el('p', 'Đang tải…'));
      pager.replaceChildren();
      try {
        const params = new URLSearchParams({
          page: String(adminUsersPage),
          filter: adminUsersFilter,
        });
        if (adminUsersQuery) params.set('q', adminUsersQuery);
        const { users, more, page, pageSize, total } = await get('/moderation/admin/users?' + params.toString());
        if (reqId !== adminUsersReqId) return;
        if (!users.length) {
          listBox.replaceChildren(el('p', 'Không tìm thấy người chơi nào.'));
        } else {
          const frag = document.createDocumentFragment();
          for (const u of users) {
            const selected = adminUsersSelectedId === u.id;
            const card = el('article', '', `tam ad-user${u.online ? ' sang' : ''}`);
            const head = el('div', '', 'ad-user-head');
            const title = el('h3', u.name ?? 'Chưa có nhân vật');
            const badges = el('div', '', 'ad-badges');
            badges.append(el('em', u.online ? 'Trực tuyến' : 'Ngoại tuyến', u.online ? 'ad-badge on' : 'ad-badge'));
            if (u.isGuest) badges.append(el('em', 'Khách', 'ad-badge'));
            if (u.isAdmin) badges.append(el('em', 'Quản trị', 'ad-badge admin'));
            if (u.banned) badges.append(el('em', 'Bị khóa', 'ad-badge warn'));
            if (u.mutedUntil) badges.append(el('em', 'Cấm chat', 'ad-badge warn'));
            if (u.deleteAfter) badges.append(el('em', 'Chờ xóa', 'ad-badge warn'));
            head.append(title, badges);

            const meta = u.name
              ? `${u.realm} · Tầng ${u.layer} · ${Number(u.spiritStones ?? 0).toLocaleString('vi')} LT · Tạo ${at(u.createdAt)}`
              : `Chưa có nhân vật · Tạo ${at(u.createdAt)}`;
            const info = el('p', meta, 'ad-user-meta');

            const toggle = el('button', selected ? 'Thu gọn' : 'Chi tiết', 'phu ad-toggle');
            toggle.type = 'button';
            toggle.setAttribute('aria-expanded', String(selected));
            const detailBox = el('div', '', 'ad-detail');
            detailBox.hidden = !selected;
            toggle.onclick = () => {
              const opening = adminUsersSelectedId !== u.id;
              adminUsersSelectedId = opening ? u.id : null;
              void drawUsers();
            };

            const body = el('div', '', 'chu');
            body.append(head, info);
            card.append(body, toggle, detailBox);
            frag.append(card);
            if (selected) void renderDetail(u.id, detailBox);
          }
          listBox.replaceChildren(frag);
        }
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const prev = el('button', 'Trang trước', 'phu');
        prev.type = 'button';
        prev.disabled = page <= 0;
        prev.onclick = () => { if (adminUsersPage > 0) { adminUsersPage--; adminUsersSelectedId = null; void drawUsers(); } };
        const next = el('button', 'Trang sau', 'phu');
        next.type = 'button';
        next.disabled = !more;
        next.onclick = () => { if (more) { adminUsersPage++; adminUsersSelectedId = null; void drawUsers(); } };
        const info = el('span', `Trang ${page + 1}/${totalPages} · ${total} tài khoản`, 'ad-page-info');
        pager.replaceChildren(prev, info, next);
      } catch (e) {
        if (reqId !== adminUsersReqId) return;
        const err = el('p', (e as Error).message, 'err');
        err.setAttribute('role', 'alert');
        listBox.replaceChildren(err);
      }
      restore();
    };

    searchForm.onsubmit = (e) => {
      e.preventDefault();
      adminUsersQuery = searchInput.value.trim();
      adminUsersPage = 0;
      adminUsersSelectedId = null;
      void drawUsers();
    };
    void drawUsers();
    return box;
  };
  const renderRow = (row: Row): Node => {
    if ('adminUsers' in row) return renderAdminUsers();
    if ('mailTabs' in row) return renderMailTabs(row.mailTabs);
    if ('contacts' in row) return renderFriends(row.contacts);
    if ('bag' in row) return renderBag(row.bag);
    if ('wardrobe' in row) return renderWardrobe(row.wardrobe, row.stones, (label, path, id, subject, quiet, why) => {
      const action = buy(label, path, { id }, why, quiet), button = actionButton(action, subject);
      return [...reasons([action], [button]), button];
    }, () => actionButton(toShop('Trang phục')));
    if ('counters' in row) {
      const bar = el('div', '', 'the quay');
      bar.append(...row.counters.map(name => {
        const b = el('button', name); b.type = 'button'; b.setAttribute('aria-pressed', String(name === counter));
        b.onclick = () => { if (name !== counter) { counter = name; forgetTrying(); void load(); } };
        return b;
      }), el('span', `${row.stones.toLocaleString('vi')} LT`, 'tien'));
      return bar;
    }
    if ('keys' in row) return renderKeys(row.keys);
    if ('head' in row) {
      const head = el('h4', row.head, 'nhom');
      if (row.note) head.append(el('small', row.note));
      return head;
    }
    if ('rank' in row) {
      const line = el('div', '', row.on ? 'hang sang' : 'hang'), words = el('div', '', 'chu');
      words.append(el('h3', row.title), el('p', row.text));
      line.append(el('b', String(row.rank)), words, el('span', row.value));
      return line;
    }
    if (!('form' in row)) return renderCard(row);
    const form = el('form', '', 'mau');
    if (row.form) form.append(el('h3', row.form));
    for (const f of row.fields) {
      const label = el('label', f.label);
      const input = f.options ? el('select') : el('input');
      if (input instanceof HTMLInputElement) {
        input.type = f.type ?? 'text';
        if (f.type === 'number') { input.min = f.optional ? '0' : '1'; input.step = '1'; }
      } else for (const o of f.options!) input.append(new Option(o, o));
      input.name = f.name; input.required = !f.optional;
      label.append(input); form.append(label);
    }
    const submit = el('button', row.submit, 'lam'); form.append(submit);
    form.onsubmit = (e) => {
      e.preventDefault();
      const values = new FormData(form), body: Record<string, unknown> = {};
      for (const f of row.fields) {
        const v = String(values.get(f.name) ?? '');
        if (v || !f.optional) body[f.name] = f.type === 'number' ? Number(v) : v;
      }
      const [path, id] = row.path.split('#'); // forms that act on one record carry its id after '#'
      void run(row.submit, path, id ? { ...body, id } : body, submit);
    };
    return form;
  };

  /** `ready` runs once the rows are there, instead of putting the focus back. */
  const show = (tab: string, ready?: () => void) => {
    more.hidePopover();
    viewId++;
    friendsOpen = false; mailPage = 0;
    if (tab !== current) forgetTrying();
    if (tab !== current || tab === 'Thư & bạn') list.replaceChildren(); // the old rows must not sit under the new title while loading
    clearStatus();
    document.getElementById('to')!.hidden = true; // the character sheet stands in the same place
    root.classList.toggle('tui', tab === 'Túi đồ'); // the bag has its own size (hud.css)
    current = tab; root.hidden = false; void load(false, ready);
  };
  /** From a button in the list: that button goes away, so the focus moves to the panel that opened. */
  const open = (tab: string) => { show(tab); document.getElementById('sysclose')!.focus(); };
  for (const name of Object.keys(TABS).filter(x => !ON_BAR.includes(x))) {
    const b = el('button'), img = el('img'); b.type = 'button';
    img.src = menuArt(name); img.alt = '';
    const words = document.createTextNode(name);
    b.append(img, words);
    onDevice(() => { words.data = tabName(name); });
    b.onclick = () => show(name);
    more.append(b);
  }
  // Kills, herbs and Linh Thạch count up while the panel is open (redrawing the fitting room would make it flicker), and a disabled button cannot be pressed to find out.
  // The cave has nothing to type in and keepFocus() puts the focus back, so it refreshes under a focused button too: pressing one leaves the focus in the list.
  const stale = () => current === 'Động phủ' || (!list.contains(document.activeElement) &&
    (current === 'Tông & bang' || current === 'Nhiệm vụ' || current === 'Tu luyện' || (current === 'Cửa hàng' && counter !== 'Trang phục')));
  setInterval(() => { if (!root.hidden && !document.hidden && stale()) void load(true); }, 10_000);
  onDevice(() => { if (!root.hidden) void load(); }); // open lists carry the wording of the old device
  document.getElementById('sysclose')!.onclick = () => { root.hidden = true; };
  return {
    toggle(tab: string) { if (!root.hidden && current === tab) root.hidden = true; else show(tab); },
    /** Opens the letter or the private trade offer with the name of the other player filled in. */
    writeTo(name: string, what: 'mail' | 'trade') {
      show(what === 'mail' ? 'Thư & bạn' : 'Chợ', () => {
        const to = list.querySelector<HTMLInputElement>('input[name="to"]'); if (!to) return;
        to.value = name;
        const form = to.closest('form')!;
        form.scrollIntoView({ block: 'center' });
        form.querySelector<HTMLElement>(what === 'mail' ? 'input[name="body"]' : 'select')?.focus({ preventScroll: true });
      });
    },
    /** Forgets everything the last player saw. */
    reset() { viewId++; loadId++; forgetTrying(); root.hidden = true; if (more.matches(':popover-open')) more.hidePopover(); list.replaceChildren(); current = 'Nhiệm vụ'; shelf = 'Vật phẩm'; picked = 0; counter = 'Trang phục'; adminUsersQuery = ''; adminUsersFilter = 'all'; adminUsersPage = 0; adminUsersSelectedId = null; },
  };
}
