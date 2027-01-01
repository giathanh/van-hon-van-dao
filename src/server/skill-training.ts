import { GameError, onlineCharacters, pick, spendStones, takeItem, type Character } from './character.js';
import { SWITCH_CALM_MS } from './map-channels.js';
import { SKILL_STATS } from './rules.js';
import { arenaName } from './duel-rules.js';
import { branchName, readLearned, skillChanges, skillDef, stageOf } from './skill-growth-rules.js';
import { derivedStats } from './stats.js';

export function skillSheet(c: Character) {
  const { power, bonus, maxHp } = derivedStats(c.realm, c.layer, c.state);
  return {
    weapon: c.weapon, stage: stageOf({ ...c, bridge: c.state.bridge }),
    skills: Object.fromEntries(Object.entries((c.state.skills ?? {}) as Record<string, unknown>).map(([slot, row]) => [slot, readLearned(row)])),
    stones: c.spirit_stones, herbs: Number(c.state.inventory['Linh Thảo'] ?? 0), power, bonus, maxHp,
  };
}

/** Called only under the character row lock. A replay, even after a branch has changed back, has a stale revision. */
export function trainSkill(c: Character, request: any) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new GameError('Yêu cầu không hợp lệ');
  const { slot, action, branch, revision } = request;
  pick(SKILL_STATS, slot, 'Chiêu');
  if (Object.keys(request).some(k => !['slot', 'action', 'branch', 'revision'].includes(k))) throw new GameError('Yêu cầu không hợp lệ');
  if (action !== 'raise' && action !== 'choose') throw new GameError('Yêu cầu không hợp lệ');
  if (action === 'raise' && branch !== undefined) throw new GameError('Yêu cầu không hợp lệ');
  if (action === 'choose' && branch !== 'A' && branch !== 'B') throw new GameError('Nhánh không hợp lệ');
  if (!Number.isInteger(revision) || revision < 0) throw new GameError('Yêu cầu không hợp lệ');
  const { weapon, stage, skills } = skillSheet(c), def = skillDef(weapon, slot);
  const own = skills[slot] ?? { level: 1 };
  if (revision !== (own.revision ?? 0)) throw new GameError('Chiêu đã thay đổi, hãy mở lại bảng kỹ năng', 409);
  const offer = skillChanges(def, stage, own).find(x => x.action === action && x.branch === branch);
  if (!offer) throw new GameError(action === 'raise' ? 'Không thể nâng thêm ở tầng này' : 'Chưa đủ cấp hoặc nhánh không hợp lệ');
  if (action === 'choose') {
    const live = onlineCharacters.get(c.id);
    if (live?.skillLocked?.() || arenaName(c.map) || Date.now() - (c.state.vitals?.lastCombatAt ?? 0) < SWITCH_CALM_MS)
      throw new GameError(`Không thể chọn nhánh khi đang giao tranh, thi đấu hoặc trong ${SWITCH_CALM_MS / 1000} giây sau giao chiến`);
  }
  if (offer.stones) spendStones(c, offer.stones);
  if (offer.herbs) takeItem(c, 'Linh Thảo', offer.herbs);
  (c.state.skills ??= {})[slot] = offer.next;
  return { message: def.name + ' · ' + (branch ? branchName(!!def.healPct, branch) : 'cấp ' + offer.next.level) };
}
