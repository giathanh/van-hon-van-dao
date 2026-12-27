import type { Character } from './character.js';
import { REALMS } from './stats.js';
import { MAPS } from './world.js';

export type DailyId = 'hunt' | 'fish' | 'plant' | 'craft' | 'dungeon';
export type DailyQuest = {
  id: DailyId; title: string; goal: number; done: number; reward: number; claimed: boolean;
  map?: string;
};

export function dailyQuests(stamp: string, realm: string, claimed = false): DailyQuest[] {
  const rank = REALMS.indexOf(realm);
  const map = rank >= 3 ? 'battlefield' : rank >= 1 ? 'sect' : 'village';
  const pool: Pick<DailyQuest, 'id' | 'title' | 'goal' | 'map'>[] = [
    { id: 'hunt', title: `Hạ quái ở ${MAPS[map].name}`, goal: 5, map },
    { id: 'fish', title: 'Câu 3 Linh Ngư', goal: 3 },
    { id: 'plant', title: 'Gieo 2 ô ở nông trại hoặc dược viên', goal: 2 },
    { id: 'craft', title: 'Luyện 1 viên đan bất kỳ', goal: 1 },
    { id: 'dungeon', title: 'Vào bí cảnh 1 lần', goal: 1 },
  ];
  // Rotate by the Vietnam calendar date, including across year boundaries.
  const start = Date.parse(stamp) / 86400_000 % pool.length;
  return [40, 30, 30].map((reward, i) => ({
    ...pool[(start + i) % pool.length], reward, claimed, done: 0,
  }));
}

export function advanceDaily(c: Character, id: DailyId, count = 1, map?: string) {
  const tasks: DailyQuest[] = c.state.quests.daily.tasks;
  const task = tasks.find(t => t.id === id && t.map === map);
  if (task && !task.claimed) task.done = Math.min(task.goal, task.done + count);
}
