import type { Character } from './character.js';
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
  { name: 'Phế Hồn', giver: 'npc-truong', map: 'village', kills: 1, realm: 'Ngưng Khí', reward: 50 },
  { name: 'Tiền Triệu', giver: 'npc-tudo', map: 'village', kills: 2, realm: 'Ngưng Khí', reward: 80, unlock: 'Nam Cung Liệt',
    extra: c => c.state.sect ? '' : 'Bái nhập một tông môn ở Cộng đồng > Tông & bang' },
  { name: 'Cổ Thành Huyết Sa', giver: 'npc-liumi', map: 'battlefield', kills: 5, realm: 'Anh Biến', reward: 120, unlock: 'Thanh Lôi' },
  { name: 'Chiêu Kinh Phong Vân', giver: 'npc-thienvan', map: 'sea', kills: 3, realm: 'Âm Hư', reward: 180, unlock: 'Thiên Cơ Tử' },
  { name: 'Vạn Linh Chi Ước', giver: 'npc-hongdiep', map: 'chutuoc', kills: 3, realm: 'Khuy Niết', reward: 250, unlock: 'Điệp Vũ',
    extra: c => c.state.stats.herbs >= 6 ? '' : `Hái Linh Thảo (${c.state.stats.herbs}/6)` },
  { name: 'Kiếm Đao Cựu Hận', giver: 'npc-langthienhau', map: 'tuyetvuc', kills: 4, realm: 'Tịnh Niết', reward: 400,
    extra: c => c.state.honor >= 100 ? '' : `Hạ boss để tích lũy chiến công (${c.state.honor || 0}/100)` },
  { name: 'Thiên Cơ Đoạn Tuyến', giver: 'npc-tontai', map: 'thienvan', kills: 5, realm: 'Không Niết', reward: 400 },
  { name: 'Thập Nhị Tề Tụ', giver: 'npc-dieutichtuyet', map: 'lathien', kills: 6, realm: 'Không Huyền', reward: 400 },
  { name: 'Diêu Quang Chi Mộng', giver: 'npc-thanhlam', map: 'dongphugioi', kills: 5, realm: 'Đại Thiên Tôn', reward: 400 },
  { name: 'Tân Ước', giver: 'npc-vuonglam-end', map: 'dapthien', kills: 6, realm: 'Đạp Thiên', reward: 400 },
];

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
