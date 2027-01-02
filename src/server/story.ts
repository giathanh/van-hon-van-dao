import type { Character } from './character.js';
import { REALMS } from './realms.js';
import { tribulationReady, tribulationText } from './rules.js';
import { MAX_UNUSED_RINGS, readBag, RING_YEARS } from './soul-ring-rules.js';
import { pickRing } from './tribulation-rules.js';
import { viNumber } from './vi-format.js';
import { MAPS, NPCS } from './world.js';

interface Chapter {
  name: string;
  giver: string;
  map: keyof typeof MAPS;
  kills: number;
  realm: string;
  reward: number;
  unlock?: string;
  extra?: (c: Character) => string;
}

export const CHAPTERS: Chapter[] = [
  { name: 'Phế Hồn', giver: 'npc-truong', map: 'village', kills: 1, realm: 'Khai Hồn', reward: 50 },
  { name: 'Tiền Triệu', giver: 'npc-tudo', map: 'village', kills: 2, realm: 'Khai Hồn', reward: 80, unlock: 'Nam Cung Liệt',
    extra: c => c.state.sect ? '' : 'Bái nhập một tông môn ở Tông bang > Tông môn' },
  { name: 'Cổ Thành Huyết Sa', giver: 'npc-liumi', map: 'battlefield', kills: 5, realm: 'Thông Mạch', reward: 120, unlock: 'Thanh Lôi' },
  { name: 'Chiêu Kinh Phong Vân', giver: 'npc-thienvan', map: 'sea', kills: 3, realm: 'Hóa Linh', reward: 180, unlock: 'Thiên Cơ Tử' },
  { name: 'Vạn Linh Chi Ước', giver: 'npc-hongdiep', map: 'chutuoc', kills: 3, realm: 'Hóa Linh', reward: 250, unlock: 'Điệp Vũ',
    extra: c => c.state.stats.herbs >= 6 ? '' : `Hái Linh Thảo (${c.state.stats.herbs}/6)` },
  { name: 'Kiếm Đao Cựu Hận', giver: 'npc-langthienhau', map: 'tuyetvuc', kills: 4, realm: 'Quy Nguyên', reward: 400,
    extra: c => c.state.honor >= 100 ? '' : `Hạ boss để tích lũy chiến công (${c.state.honor || 0}/100)` },
  { name: 'Thiên Cơ Đoạn Tuyến', giver: 'npc-tontai', map: 'thienvan', kills: 5, realm: 'Quy Nguyên', reward: 400 },
  { name: 'Thập Nhị Tề Tụ', giver: 'npc-dieutichtuyet', map: 'lathien', kills: 6, realm: 'Thiên Tượng', reward: 400 },
  { name: 'Diêu Quang Chi Mộng', giver: 'npc-thanhlam', map: 'dongphugioi', kills: 5, realm: 'Chí Tôn', reward: 400 },
  { name: 'Tân Ước', giver: 'npc-vuonglam-end', map: 'dapthien', kills: 6, realm: 'Chí Tôn', reward: 400 },
];

// These lessons follow existing milestones. They neither gate chapter 3 nor create a second reward claim.
export function mountainLesson(c: Character) {
  const rank = REALMS.indexOf(c.realm);
  const name = ['Nửa tín vật', 'Gió trên đỉnh núi', 'Tiếng chuông trong cát'][rank];
  if (!name) return;
  const goal = REALMS[rank + 1], years = RING_YEARS[rank];
  const { rings, hold } = readBag(c.state);
  const ready = tribulationReady(c.realm, c.layer, c.cultivation);
  const hasRing = pickRing(rings, c.realm);
  const hunt = rank === 0 ? 'Hạ Linh Thỏ ở Sương Khẩu' : rank === 1 ? 'Hạ Thủ Sơn Khôi Lỗi ở Thiên Phong Sơn' : 'Hạ Huyễn Điệp ở Thiên Phong Sơn';
  let objective = hunt + ' để tích tu vi';
  if (hasRing && ready) objective = 'Nhân vật → Tu luyện → Độ thiên kiếp';
  else if (!hasRing && (ready || rank === 2)) {
    if (rings.length >= MAX_UNUSED_RINGS) objective = 'Dọn túi ở Nhân vật → Hồn hoàn';
    else if (pickRing(hold, c.realm)) objective = 'Nhận vòng chờ ở Nhân vật → Hồn hoàn';
    else objective = `Cùng đội săn ${rank ? 'Huyễn Điệp' : 'Phong Điêu'} ở Thiên Phong Sơn`;
  }
  const ring = hasRing ? 'Đã có hồn hoàn phù hợp' : `Cần hồn hoàn ${viNumber(years.standard[0])}–${viNumber(years.safeMax)} năm`;
  return { rank, name, goal, objective, detail: `${ring}. Để lên ${goal}, đạt ${tribulationText(c.realm)} rồi độ thiên kiếp.` };
}

// Count only server-confirmed contributions in the active chapter. A reset at claim also
// separates the two village hunts. Old saves already store the next chapter to play.
export function countStoryKill(c: Character, map?: string) {
  const story = c.state.story;
  const ch = CHAPTERS[story.chapter - 1];
  if (ch && ch.map === map) story.kills = Math.min(ch.kills, (story.kills ?? 0) + 1);
}

export function storyLack(c: Character, ch: Chapter): string {
  if (!c.state.npcTalked?.includes(ch.giver)) {
    const npc = NPCS.find(n => n.id === ch.giver)!;
    return `Gặp ${npc.name} ở ${MAPS[npc.map as keyof typeof MAPS].name}`;
  }
  const kills = c.state.story.kills ?? 0;
  if (kills < ch.kills) return `Hạ quái ở ${MAPS[ch.map].name} (${kills}/${ch.kills})`;
  return ch.extra?.(c) ?? '';
}
