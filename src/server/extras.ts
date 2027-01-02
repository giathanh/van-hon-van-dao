import { ACTIVITY_SPOTS, HERB_REGROW_MS, encounterAt, inReach, type Activity } from './activity-spots.js';
import { advanceDaily, dailyReward, weeklyReward, type DailyQuest } from './daily-quests.js';
import { CHAPTERS, storyLack } from './story.js';
import { maskBannedWords } from './text-filter.js';
import { HONOR_PRICES, honorLeft } from './guild-rules.js';
import { FASHION, notForSale } from './fashion-rules.js';
import { DROP_GEAR, GEAR, GEAR_MAX_PLUS, SHARDS_PER_PIECE, enhanceCost, gearRefusal, pieceOf, shardOf, type Gear } from './shop-rules.js';
import { DROP_SOURCES } from './drops.js';
import { Router } from 'express';
import { sql } from 'kysely';
import { pool } from './db.js';
import { first, now, qb, run } from './query.js';
import { authMiddleware } from './auth.js';
import { muteText } from './chat.js';
import { assertCanContact } from './moderation.js';
import { sendStones } from './transfer.js';
import { bridgeLayer } from './realms.js';
import { REALMS, VALID_ORIGINS, VALID_YI_JING, cultivationBonus, MOUNT_SPEED_PCT } from './stats.js';
import { BODY_BONES, BODY_STARS, ENCOUNTER_STONE_LIMIT, activityDailyCap, bodyStoneCost, bridgeLack, bridgeNeed, layerReward } from './rules.js';
import { worldClock } from './clock.js';
import { WEATHER_NAMES, fishingBonus, weatherAt } from './weather.js';
import {
  Character, GameError, amount, cooldown, giveItem, myCharacterId, onlineCharacters, periodStamps, pick, season, spendStones, takeItem, text, uuid, withCharacters, withDefaults, withMyCharacter,
} from './character.js';

export const extrasRouter: Router = Router();
extrasRouter.use(authMiddleware);
export const ENCOUNTER_COOLDOWN_MS = 60_000;
export const GATHER_COOLDOWN_MS = 5_000;
export const MAIL_DAILY_STONE_CAP = 10_000;
const MAIL_BURST = 10, MAIL_BURST_MINUTES = 10; // letters one character may send in that time
const MAIL_PAGE = 50;

// Equipment
const CRAFT: Record<string, Gear> = { weapon: GEAR['weapon-linh'], armor: GEAR['armor-linh'], boots: GEAR['boots-linh'], ring: GEAR['ring-linh'] };
extrasRouter.post('/equipment/craft', async (req, res) => {
  const made = pick(CRAFT, req.body?.slot, 'Ô trang bị');
  res.json(await withMyCharacter(req, (c) => {
    const refusal = gearRefusal(made, c.realm, c.state.equipment[made.slot], c.layer); // the forge must not swap a better piece for this one
    if (refusal) throw new GameError(`${refusal}, hãy cường hóa thay vì rèn lại`);
    spendStones(c, 100);
    takeItem(c, 'Linh Thảo', 3);
    c.state.equipment[made.slot] = pieceOf(made);
    return { equipment: c.state.equipment };
  }));
});
extrasRouter.post('/equipment/enhance', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const item = pick<any>(c.state.equipment, req.body?.slot, 'Ô trang bị');
    if (item.plus >= GEAR_MAX_PLUS) throw new GameError(`Đã cường hóa tối đa +${GEAR_MAX_PLUS}`);
    spendStones(c, enhanceCost(item.plus));
    item.plus++;
    return { item };
  }));
});
// Dropped pieces wait in the bag as items; only wearing one ties it to the character.
extrasRouter.get('/equipment/drops', (_req, res) => { res.json({ sources: DROP_SOURCES }); });
extrasRouter.post('/equipment/wear', async (req, res) => {
  const gear = pick(DROP_GEAR, req.body?.item, 'Trang bị');
  res.json(await withMyCharacter(req, (c) => {
    const worn = c.state.equipment[gear.slot], refusal = gearRefusal(gear, c.realm, worn, c.layer);
    if (refusal) throw new GameError(refusal);
    takeItem(c, gear.name);
    c.state.equipment[gear.slot] = pieceOf(gear, worn?.plus);
    return { equipped: gear.name };
  }));
});
extrasRouter.post('/equipment/dismantle', async (req, res) => {
  const gear = pick(DROP_GEAR, req.body?.item, 'Trang bị'), shard = shardOf(gear.grade);
  res.json(await withMyCharacter(req, (c) => {
    takeItem(c, gear.name);
    giveItem(c, shard);
    return { received: `1 ${shard}` };
  }));
});
extrasRouter.post('/equipment/exchange', async (req, res) => {
  const gear = pick(DROP_GEAR, req.body?.item, 'Trang bị');
  res.json(await withMyCharacter(req, (c) => {
    takeItem(c, shardOf(gear.grade), SHARDS_PER_PIECE);
    giveItem(c, gear.name);
    return { received: gear.name };
  }));
});

function requireSpot(c: Character, kind: Activity) {
  const player = onlineCharacters.get(c.id)?.activityPosition?.();
  const spot = player && ACTIVITY_SPOTS.find(s => s.kind === kind && inReach(s, player));
  if (!spot) throw new GameError('Hãy tới đúng địa điểm ở Sương Khẩu');
  if (kind === 'encounter' && encounterAt(worldClock.now()) !== spot.id) throw new GameError('Kỳ ngộ đã khép lại');
  return spot;
}

// Gathering
/** Pays as much of `gain` as today's shared cap still allows and returns what was paid. */
function payActivity(c: Character, gain: number): number {
  const paid = Math.max(0, Math.min(gain, activityDailyCap(c.realm) - c.state.activities.gained));
  c.state.activities.gained += paid;
  c.cultivation += paid;
  return paid;
}
extrasRouter.get('/activities', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => ({
    used: c.state.activities.gained, cap: activityDailyCap(c.realm),
    stoneLeft: Math.max(0, ENCOUNTER_STONE_LIMIT - c.state.activities.encounters), stoneLimit: ENCOUNTER_STONE_LIMIT,
  })));
});
extrasRouter.post('/gather/fish', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    requireSpot(c, 'fish');
    cooldown(c, 'fish', GATHER_COOLDOWN_MS);
    advanceDaily(c, 'fish');
    giveItem(c, 'Linh Ngư');
    const weather = weatherAt('village', worldClock.now()), gain = payActivity(c, Math.round((season() === 'Hạ' ? 30 : 10) * fishingBonus(weather))); // the pond is in Sơn Thôn
    return { caught: 'Linh Ngư', cultivationGain: gain, season: season(), weather: WEATHER_NAMES[weather] };
  }));
});
extrasRouter.post('/gather/herb', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const spot = requireSpot(c, 'herb');
    cooldown(c, spot.id, HERB_REGROW_MS);
    cooldown(c, 'herb', GATHER_COOLDOWN_MS);
    giveItem(c, 'Linh Thảo');
    c.state.stats.herbs++;
    const gain = payActivity(c, season() === 'Thu' ? 24 : 12);
    return { gathered: 'Linh Thảo', cultivationGain: gain, season: season() };
  }));
});

// Achievements and titles
const TITLES: [string, (c: Character) => boolean][] = [
  ['Sơ Nhập Tiên Đồ', () => true],
  ['Trảm Yêu Giả', (c) => c.state.stats.kills >= 20],
  ['Dược Sư', (c) => c.state.stats.herbs >= 20],
  ['Chiến Thần', (c) => (c.state.honor || 0) >= 100],
  ['Đạo Tâm Kiên Định', (c) => (c.state.daoTam || 0) >= 4],
  ['Cổ Thần Chi Thể', (c) => (c.state.bodyStar || 0) >= 1],
  ['Đạp Thiên Giả', (c) => (c.state.bridge || 0) >= 9],
];
extrasRouter.post('/achievements/claim', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const gained = TITLES.filter(([name, check]) => check(c) && !c.state.titles.includes(name)).map(([name]) => name);
    c.state.titles.push(...gained);
    c.spirit_stones += gained.length * 100;
    return { gained, titles: c.state.titles };
  }));
});
extrasRouter.post('/achievements/wear', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    if (!c.state.titles.includes(req.body?.title)) throw new GameError('Chưa đạt danh hiệu này');
    c.state.title = req.body.title;
    return { title: c.state.title };
  }));
});

// Daily check-in
extrasRouter.post('/checkin', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const today = periodStamps().daily;
    const yesterday = periodStamps(Date.now() - 86400_000).daily;
    const last = c.state.checkin ?? { last: '', streak: 0 };
    if (last.last === today) throw new GameError('Đã điểm danh hôm nay');
    const streak = last.last === yesterday ? (last.streak % 7) + 1 : 1;
    c.state.checkin = { last: today, streak };
    c.spirit_stones += 50 * streak;
    c.cultivation += 50 * streak;
    giveItem(c, 'Ngưng Khí Đan', streak);
    return { streak, cultivationGain: 50 * streak, reward: { stones: 50 * streak, pills: streak } };
  }));
});

function weeklyProgress(c: Character) {
  const q = c.state.quests.weekly;
  return { kills: 30, herbs: 15, ...weeklyReward(c.realm), doneKills: c.state.stats.kills - q.kills, doneHerbs: c.state.stats.herbs - q.herbs, claimed: q.claimed };
}
extrasRouter.get('/quests', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => ({
    stamp: c.state.quests.daily.stamp,
    daily: (c.state.quests.daily.tasks as DailyQuest[]).map(task => ({ ...task, ...dailyReward(c.realm, task.reward) })),
    weekly: weeklyProgress(c),
  })));
});
/** What waits for the player, for the numbers on the menu bar. Asked every minute, so it reads the last save and locks nothing. */
extrasRouter.get('/waiting', async (req, res) => {
  const id = await myCharacterId((req as any).userId);
  const row = await first(pool, qb.selectFrom('characters as c').selectAll('c').select(eb => [
    eb.selectFrom('friendships as f').select(f => f.fn.countAll<number>().as('n')).whereRef('f.receiver_id', '=', 'c.id').where('f.accepted', '=', false).as('invites'),
    eb.selectFrom('mails as m').select(m => m.fn.countAll<number>().as('n')).whereRef('m.to_name', '=', 'c.name')
      .where('m.spirit_stones', '>', 0).where('m.claimed_at', 'is', null).as('letters'),
  ]).where('c.id', '=', id));
  const { invites, letters, ...saved } = row!, c = withDefaults(saved), week = weeklyProgress(c);
  const daily = (c.state.quests.daily.tasks as DailyQuest[]).filter(t => !t.claimed && t.done >= t.goal).length;
  const weekly = Number(!week.claimed && week.doneKills >= week.kills && week.doneHerbs >= week.herbs);
  const checkin = Number(c.state.checkin?.last !== c.state.quests.daily.stamp);
  const chapter = CHAPTERS[c.state.story.chapter - 1];
  const story = chapter && !storyLack(c, chapter) ? 1 : 0;
  res.json({ friends: invites, mail: letters, story, quests: daily + weekly + checkin + story });
});
extrasRouter.post('/quests/claim', async (req, res) => {
  const kind = req.body?.kind;
  if (kind !== 'daily' && kind !== 'weekly') throw new GameError('Loại nhiệm vụ không hợp lệ');
  res.json(await withMyCharacter(req, (c) => {
    let payout: ReturnType<typeof dailyReward>;
    if (kind === 'daily') {
      const daily = c.state.quests.daily;
      if (daily.stamp !== req.body.stamp) throw new GameError('Ngày đã đổi, hãy mở lại bảng nhiệm vụ');
      const task = (daily.tasks as DailyQuest[]).find(t => t.id === req.body.id);
      if (!task) throw new GameError('Nhiệm vụ không có trong ngày');
      if (task.claimed) throw new GameError('Đã nhận thưởng hôm nay');
      if (task.done < task.goal) throw new GameError(`Tiến độ: ${task.done}/${task.goal}`);
      task.claimed = true;
      payout = dailyReward(c.realm, task.reward);
    } else {
      const q = weeklyProgress(c);
      if (q.claimed) throw new GameError('Đã nhận thưởng kỳ này');
      if (q.doneKills < q.kills || q.doneHerbs < q.herbs) {
        throw new GameError(`Tiến độ: ${q.doneKills}/${q.kills} quái, ${q.doneHerbs}/${q.herbs} Linh Thảo`);
      }
      c.state.quests.weekly.claimed = true;
      payout = { reward: q.reward, cultivationGain: q.cultivationGain };
    }
    c.spirit_stones += payout.reward;
    c.cultivation += payout.cultivationGain;
    return { kind, ...payout };
  }));
});

// Mounts and wings
export const MOUNTS: Record<string, number> = { 'Tiên Hạc': 200, 'Cửu Vĩ Hồ Cưỡi': 350, 'Hỏa Phượng Linh Cưỡi': 600, 'Thái Cổ Lôi Long Cưỡi': 1000 };
export const WINGS: Record<string, number> = { 'Băng Lam Chi Dực': 250, 'Hỏa Diễm Chi Dực': 400, 'Thất Thải Tiên Dực': 800 };
extrasRouter.get('/mounts', (_req, res) => { res.json({ mounts: MOUNTS, wings: WINGS }); });
extrasRouter.post('/mounts/buy', async (req, res) => {
  const name = req.body?.name;
  const price = pick({ ...MOUNTS, ...WINGS }, name, 'Thú cưỡi / cánh');
  const [owned, active] = Object.hasOwn(MOUNTS, name) ? ['mounts', 'activeMount'] : ['wings', 'activeWing'];
  res.json(await withMyCharacter(req, (c) => {
    if (!c.state[owned].includes(name)) {
      spendStones(c, price);
      c.state[owned].push(name);
    }
    c.state[active] = c.state[active] === name ? null : name;
    return { activeMount: c.state.activeMount, activeWing: c.state.activeWing, speedBonus: (c.state.activeMount ? MOUNT_SPEED_PCT : 0) + (c.state.activeWing ? 15 : 0) };
  }));
});

// Fashion: looks only, kept apart from equipment and stats
extrasRouter.post('/fashion/buy', async (req, res) => {
  const id = req.body?.id, item = pick(FASHION, id, 'Thời trang');
  if (notForSale(item)) throw new GameError(notForSale(item));
  res.json(await withMyCharacter(req, (c) => {
    if (c.state.fashion.owned.includes(id)) throw new GameError('Đã có ' + item.name);
    spendStones(c, item.price);
    c.state.fashion.owned.push(id);
    c.state.fashion.worn[item.slot] = id;
    return { bought: item.name, fashion: c.state.fashion };
  }));
});
extrasRouter.post('/fashion/honor', async (req, res) => {
  const id = req.body?.id, cost = pick(HONOR_PRICES, id, 'Quầy chiến công');
  const item = pick(FASHION, id, 'Thời trang');
  if (notForSale(item)) throw new GameError(notForSale(item));
  res.json(await withMyCharacter(req, c => {
    if (c.state.fashion.owned.includes(id)) throw new GameError('Đã có ' + item.name);
    if (honorLeft(c.state) < cost) throw new GameError('Không đủ chiến công');
    // The leaderboard, titles and story continue to read lifetime honor.
    c.state.honorSpent = (c.state.honorSpent ?? 0) + cost;
    c.state.fashion.owned.push(id);
    return { bought: item.name, left: honorLeft(c.state) };
  }));
});
extrasRouter.post('/fashion/wear', async (req, res) => {
  const id = req.body?.id, item = pick(FASHION, id, 'Thời trang');
  res.json(await withMyCharacter(req, (c) => {
    if (!c.state.fashion.owned.includes(id)) throw new GameError('Chưa có ' + item.name);
    if (c.state.fashion.worn[item.slot] === id) delete c.state.fashion.worn[item.slot];
    else c.state.fashion.worn[item.slot] = id;
    return { fashion: c.state.fashion };
  }));
});

// Cultivation
extrasRouter.post('/cultivation/yijing', async (req, res) => {
  if (!VALID_YI_JING.includes(req.body?.name)) throw new GameError('Ý Cảnh: ' + VALID_YI_JING.join(', '));
  res.json(await withMyCharacter(req, (c) => {
    c.state.yiJing = req.body.name;
    return { yiJing: c.state.yiJing, skillDamageBonus: cultivationBonus({ yiJing: c.state.yiJing }).atk };
  }));
});
extrasRouter.post('/cultivation/origin', async (req, res) => {
  if (!VALID_ORIGINS.includes(req.body?.name)) throw new GameError('Bản Nguyên: ' + VALID_ORIGINS.join(', '));
  res.json(await withMyCharacter(req, (c) => {
    const i = c.state.origins.indexOf(req.body.name);
    if (i >= 0) c.state.origins.splice(i, 1);
    else if (c.state.origins.length >= 3) throw new GameError('Tối đa 3 Bản Nguyên');
    else c.state.origins.push(req.body.name);
    c.state.originsUsed = true; // keeps the section on the panel after the last one is dropped, see cultivationShown()
    return { origins: c.state.origins, skillDamageBonus: cultivationBonus({ origins: c.state.origins }).atk };
  }));
});
extrasRouter.post('/cultivation/body', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const star = c.state.bodyStar || 0;
    if (star >= BODY_STARS) throw new GameError('Cổ Thần cửu tinh là tối đa');
    spendStones(c, bodyStoneCost(star));
    takeItem(c, 'Thú Cốt', BODY_BONES);
    c.state.bodyStar = star + 1;
    return { bodyStar: c.state.bodyStar, maxHpBonus: c.state.bodyStar * 50 };
  }));
});
const HOA_PHAM: Record<string, string> = {
  'Làm thợ điêu khắc': 'Sinh Tử', 'Mở quán trà': 'Nhân Quả', 'Dạy học sơn thôn': 'Chân Giả', 'Ngắm tuyết hóa phàm': 'Luân Hồi',
};
extrasRouter.post('/cultivation/hoapham', async (req, res) => {
  const experience = req.body?.experience;
  const insight = pick(HOA_PHAM, experience, 'Trải nghiệm hóa phàm');
  res.json(await withMyCharacter(req, (c) => {
    if (c.state.hoaPhamDone.includes(experience)) throw new GameError('Đã trải nghiệm rồi, mỗi trải nghiệm chỉ nhận thưởng 1 lần');
    c.state.hoaPhamDone.push(experience);
    c.state.daoTam = (c.state.daoTam || 0) + 1;
    c.cultivation += 100;
    return { experience, insight, daoTam: c.state.daoTam, hoaPhamDone: c.state.hoaPhamDone };
  }));
});
const ENCOUNTERS = [
  { text: 'Lão nhân đánh cờ chỉ một nước ngộ đạo', stones: 50, cultivation: 150 },
  { text: 'Mở túi trữ vật dưới bàn cờ', stones: 200, cultivation: 80 },
  { text: 'Linh tuyền ẩn hồi đầy HP/MP', stones: 0, cultivation: 120, heal: true },
  { text: 'Thiên ngoại vẫn thạch chứa tinh hoa cổ thần', stones: 100, cultivation: 200 },
];
extrasRouter.post('/cultivation/encounter', async (req, res) => {
  const { id, sessionId, spot, ...out } = await withMyCharacter(req, (c) => {
    const spot = requireSpot(c, 'encounter');
    const choice = req.body?.choice;
    if (choice !== 0 && choice !== 1) throw new GameError('Hãy chọn cách ứng xử');
    cooldown(c, 'encounter', ENCOUNTER_COOLDOWN_MS);
    const e = ENCOUNTERS[(spot.id === 'chess' ? 0 : 2) + choice];
    const stones = c.state.activities.encounters < ENCOUNTER_STONE_LIMIT ? e.stones : 0;
    c.state.activities.encounters++;
    c.spirit_stones += stones;
    const { cultivation, ...found } = e; // the result line reads cultivationGain, as for the other two activities
    return { ...found, stones, cultivationGain: payActivity(c, cultivation), cooldownSec: ENCOUNTER_COOLDOWN_MS / 1000,
      id: c.id, sessionId: onlineCharacters.get(c.id)?.sessionId, spot };
  });
  if (out.heal) {
    // A map change or session takeover can finish during commit and reload.
    const current = onlineCharacters.get(id);
    const position = current?.activityPosition?.();
    if (current && current.sessionId === sessionId && position && inReach(spot, position)) current.heal();
    else {
      out.heal = false;
      out.text = 'Đã rời suối hoặc gián đoạn phiên chơi, chưa hồi HP/MP';
    }
  }
  res.json(out);
});
// Only the ninth bridge grants the final layer.
extrasRouter.post('/cultivation/bridge', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const crossed = c.state.bridge || 0, next = crossed + 1;
    const lack = bridgeLack(c.realm, crossed, c.cultivation);
    if (lack) throw new GameError(lack);
    c.cultivation -= bridgeNeed(next);
    c.state.bridge = next;
    const layer = bridgeLayer(next);
    const reward = next * 100 + (layer > c.layer ? layerReward(layer) : 0);
    c.layer = layer;
    c.spirit_stones += reward;
    if (next === 9) c.state.title = 'Đạp Thiên Giả';
    return { bridge: next, reward, realm: c.realm };
  }));
});

async function characterIdByName(name: string): Promise<string> {
  const found = await first(pool, qb.selectFrom('characters').select('id').where('name', '=', name));
  if (!found) throw new GameError(`Không có nhân vật tên ${name}`, 404);
  return found.id;
}

// Friends
extrasRouter.get('/friends', async (req, res) => {
  const id = await myCharacterId((req as any).userId);
  // Read saved names and relationships in the same snapshot, including an empty list.
  const list = await first(pool, sql<{ saved: string[] | null; relations: { id: string; name: string; accepted: boolean; sent: boolean }[] }>`select state->'friends' as saved, array(
    select json_build_object('id', c.id, 'name', c.name, 'accepted', f.accepted, 'sent', f.sender_id=${id})
    from friendships f join characters c on c.id=case when f.sender_id=${id} then f.receiver_id else f.sender_id end
    where f.sender_id=${id} or f.receiver_id=${id} order by c.name
  ) as relations from characters where id=${id}`);
  const friends: { name: string; online: boolean }[] = [];
  const incoming: string[] = [], outgoing: string[] = [];
  for (const other of list!.relations) {
    if (other.accepted) friends.push({ name: other.name, online: onlineCharacters.has(other.id) });
    else (other.sent ? outgoing : incoming).push(other.name);
  }
  friends.sort((a, b) => Number(b.online) - Number(a.online));
  res.json({ friends, incoming, outgoing, saved: list!.saved ?? [] });
});

function forgetName(c: Character, name: string) {
  if (!c.state.friends.includes(name)) return false;
  c.state.friends = c.state.friends.filter((saved: string) => saved !== name);
  return true;
}

extrasRouter.post('/friends/forget', async (req, res) => {
  const name = text(req.body?.name, 'Tên', 24);
  res.json(await withMyCharacter(req, (c) => {
    forgetName(c, name);
    return {};
  }));
});

for (const action of ['add', 'accept', 'decline', 'cancel', 'remove']) {
  extrasRouter.post(`/friends/${action}`, async (req, res) => {
    const name = text(req.body?.name, 'Tên', 24);
    const me = await myCharacterId((req as any).userId);
    const other = await characterIdByName(name);
    if (me === other) throw new GameError('Không thể tự kết bạn');

    // Both character locks serialize changes to the pair and to either player's count.
    const refresh = new Set(action === 'accept' || action === 'remove' ? [me, other] : []);
    const result = await withCharacters([me, other], async (chars, client) => {
      const pair = await first(client, qb.selectFrom('friendships').select(['sender_id', 'receiver_id', 'accepted'])
        .where(eb => eb.or([eb.and({ sender_id: me, receiver_id: other }), eb.and({ sender_id: other, receiver_id: me })])));
      if (action === 'add' || action === 'accept') await assertCanContact(me, other, client);
      if (action === 'add') {
        if (pair?.accepted) throw new GameError('Hai người đã là bạn', 409);
        if (pair?.sender_id === me) throw new GameError('Đã gửi lời mời kết bạn', 409);
        if (pair) return { incoming: true };
      } else if (action === 'remove') {
        if (!pair?.accepted) throw new GameError('Hai người chưa là bạn', 409);
      } else if (!pair || pair.accepted || pair.sender_id !== (action === 'cancel' ? me : other)) {
        throw new GameError('Không có lời mời phù hợp', 409);
      }

      if (action === 'add' || action === 'accept') {
        for (const id of [me, other]) {
          const friends = await first(client, qb.selectFrom('friendships').select(eb => eb.fn.countAll<number>().as('count'))
            .where('accepted', '=', true).where(eb => eb.or([eb('sender_id', '=', id), eb('receiver_id', '=', id)])));
          if (friends!.count >= 50) throw new GameError(`Danh sách bạn của ${chars.get(id)!.name} đã đầy (50)`, 409);
        }
        if (action === 'add') {
          await run(client, qb.insertInto('friendships').values({ sender_id: me, receiver_id: other }));
        } else {
          await run(client, qb.updateTable('friendships').set({ accepted: true }).where('sender_id', '=', other).where('receiver_id', '=', me));
          // withCharacters already reloads players whose legacy list changed.
          if (forgetName(chars.get(me)!, name)) refresh.delete(me);
          if (forgetName(chars.get(other)!, chars.get(me)!.name)) refresh.delete(other);
        }
      } else {
        await run(client, qb.deleteFrom('friendships').where('sender_id', '=', pair!.sender_id).where('receiver_id', '=', pair!.receiver_id));
      }
      return {};
    });
    await Promise.all([...refresh].map(async id => onlineCharacters.get(id)?.reload()));
    res.json(result);
  });
}

// Mail, leaderboard
extrasRouter.post('/mail/send', async (req, res) => {
  const stones = amount(req.body?.stones ?? 0, 0);
  const to = text(req.body?.to, 'Tên người nhận', 24);
  const body = maskBannedWords(text(req.body?.body ?? '', 'Nội dung', 200, stones ? 0 : 1));
  const receiver = await characterIdByName(to);
  const muted = await first(pool, qb.selectFrom('users').select('muted_until').where('id', '=', (req as any).userId).where('muted_until', '>', now));
  if (muted) throw new GameError(muteText(muted.muted_until!.getTime()), 403);
  const me = await myCharacterId((req as any).userId);
  // Locking the receiver too: stones cannot be sent to a character being deleted.
  res.status(201).json(await withCharacters([me, receiver], async (chars, client) => {
    const c = chars.get(me)!;
    if (to === c.name) throw new GameError('Không thể tự gửi thư cho mình');
    await assertCanContact(c.id, receiver, client);
    // The locked character row makes both limits safe against parallel sends.
    const recent = await run(client, qb.selectFrom('mails').select('created_at').where('from_name', '=', c.name)
      .where('created_at', '>', sql<Date>`now() - make_interval(mins => ${MAIL_BURST_MINUTES})`).orderBy('created_at', 'desc').limit(MAIL_BURST));
    if (recent.length >= MAIL_BURST) {
      const wait = Math.ceil(MAIL_BURST_MINUTES - (Date.now() - recent.at(-1)!.created_at.getTime()) / 60_000);
      throw new GameError(`Mỗi ${MAIL_BURST_MINUTES} phút gửi tối đa ${MAIL_BURST} thư, hãy thử lại sau ${Math.max(1, wait)} phút`, 429);
    }
    const dayStart = new Date(`${periodStamps().daily}T00:00:00+07:00`);
    const today = await first(client, qb.selectFrom('mails').select(eb => eb.fn.sum('spirit_stones').as('sent'))
      .where('from_name', '=', c.name).where('created_at', '>=', dayStart));
    const sent = Number(today?.sent ?? 0);
    if (stones > 0 && sent + stones > MAIL_DAILY_STONE_CAP) {
      throw new GameError(`Mỗi ngày gửi tối đa ${MAIL_DAILY_STONE_CAP} Linh Thạch, hôm nay còn ${MAIL_DAILY_STONE_CAP - sent}`);
    }
    await sendStones(c, chars.get(receiver)!, stones, stones, client);
    const mail = await first(client, qb.insertInto('mails').values({ from_name: c.name, to_name: to, body, spirit_stones: stones }).returningAll());
    return { mail, dailySent: sent + stones, dailyCap: MAIL_DAILY_STONE_CAP, dailyRemaining: MAIL_DAILY_STONE_CAP - sent - stones };
  }));
});
extrasRouter.get('/mail', async (req, res) => {
  const page = Math.min(1e6, Math.max(0, Math.trunc(Number(req.query.page)) || 0));
  const mails = qb.selectFrom('mails as m').innerJoin('characters as c', 'c.name', 'm.to_name')
    .leftJoin('characters as s', 's.name', 'm.from_name')
    .leftJoin('blocks as b', join => join.onRef('b.blocker_id', '=', 'c.id').onRef('b.blocked_id', '=', 's.id'))
    .selectAll('m').select(eb => eb('b.blocked_id', 'is not', null).as('hidden'))
    .where('c.user_id', '=', (req as any).userId).orderBy('m.created_at', 'desc').orderBy('m.id');
  // Unclaimed Linh Thạch lead the first page whatever their age, so no amount of newer mail can bury them.
  const unclaimed = sql<boolean>`(m.spirit_stones > 0 and m.claimed_at is null)`;
  const waiting = page ? [] : await run(pool, mails.where(unclaimed));
  // Mail from a blocked sender is hidden. One that still carries Linh Thạch stays, without its words, so they can be claimed.
  const rest = await run(pool, mails.where(sql<boolean>`not ${unclaimed}`).where('b.blocked_id', 'is', null).limit(MAIL_PAGE + 1).offset(page * MAIL_PAGE));
  res.json({ mails: [...waiting, ...rest.slice(0, MAIL_PAGE)].map(({ hidden, ...mail }) => (hidden ? { ...mail, body: '' } : mail)), more: rest.length > MAIL_PAGE });
});
extrasRouter.post('/mail/claim', async (req, res) => {
  const id = uuid(req.body?.id);
  res.json(await withMyCharacter(req, async (c, client) => {
    const mail = await first(client, qb.updateTable('mails').set({ claimed_at: now }).where('id', '=', id)
      .where('to_name', '=', c.name).where('claimed_at', 'is', null).returning('spirit_stones'));
    if (!mail) throw new GameError('Thư không tồn tại hoặc đã nhận');
    c.spirit_stones += mail.spirit_stones;
    return { claimed: mail.spirit_stones };
  }));
});
type Rank = { name: string; realm: string; layer: number; cultivation: number; spirit_stones: number; bridge: number; honor: number };
extrasRouter.get('/leaderboard', async (_req, res) => {
  // Bridges used to be open to every realm: those crossed too early are kept, but count only in the final stage.
  const leaderboard = await run(pool, sql<Rank>`select name, realm, layer, cultivation, spirit_stones,
      case when realm = any(${REALMS.slice(-1)}::text[]) then coalesce((state->>'bridge')::int, 0) else 0 end as bridge, coalesce((state->>'honor')::int, 0) as honor
    from characters left join realm_backup_402 b on b.character_id=characters.id
    order by bridge desc, array_position(${REALMS}::text[], realm) desc nulls last, layer desc,
      case when realm=${REALMS[0]} and layer=b.new_layer and realm=b.new_realm and cultivation=b.old_cultivation then b.old_layer else 0 end desc,
      cultivation desc
    limit 10`);
  res.json({ leaderboard });
});
