import { skillTitle } from './keys';
import { resolveDamage } from '../server/damage-rules';
import { SKILLS, healAmount, type Cast } from '../server/rules';
import { areaText } from '../server/skill-area';
import { branchName, breakthroughTier, grownCast, levelCap, MUTATION_LEVELS, skillChanges, skillDef, STAGES, type Learned, type Stage } from '../server/skill-growth-rules';
import type { skillSheet } from '../server/skill-training';
import { viNumber as vi, viSeconds } from '../server/vi-format';

type Sheet = ReturnType<typeof skillSheet>;

export function skillRows(sheet: Sheet) {
  const { weapon, stage, skills, power, bonus, maxHp, stones, herbs } = sheet;
  const rows = Object.keys(SKILLS[weapon]).map(slot => {
    const own = skills[slot] ?? { level: 1 }, def = skillDef(weapon, slot);
    const cap = levelCap(def, { ...stage, ...own });
    const preview = (learned: Learned) => grownCast({ weapon }, slot, { ...stage, skills: { [slot]: learned } });
    const current = preview(own);
    const stats = (cast: Cast) => {
      const value = cast.healPct ? `hồi ${healAmount(maxHp, cast.healPct)} HP (${vi(cast.healPct)}%)`
        : `${resolveDamage({ weapon, skill: slot, power, bonus, multiplier: cast.multiplier }).finalDamage} sát thương (×${vi(cast.multiplier)})`;
      return `${value} · ${viSeconds(cast.cooldown)} giây`;
    };
    const branch = (x: Learned) => branchName(!!def.healPct, x.mutation);
    const title = slot === 'normal' ? 'Đánh thường · ' + def.name : skillTitle(slot, def.name);
    const extra = areaText(weapon, slot);
    const text = `${stats(current)} · ${current.mp} linh lực · ${own.level < MUTATION_LEVELS[0] ? 'Mở nhánh ở cấp ' + MUTATION_LEVELS[0] : branch(own)}${extra ? ' · ' + extra : ''}`;
    const header = { title, text, tag: `Cấp ${own.level}/${cap}` };
    const changes = skillChanges(def, stage, own).map(({ action, branch: choice, next, stones: cost, herbs: need }) => {
      const label = action === 'raise' ? 'Nâng cấp' : own.mutation ? 'Đổi nhánh' : 'Chọn nhánh';
      const price = cost ? `${vi(cost)} Linh Thạch và ${need} Linh Thảo` : 'Miễn phí';
      const target = choice ? branch(next) : 'Cấp ' + next.level;
      const why = stones < cost ? `Thiếu ${vi(cost - stones)} Linh Thạch` : herbs < need ? `Thiếu ${need - herbs} Linh Thảo` : '';
      const confirm = `${def.name} · ${target}\n${stats(current)} → ${stats(preview(next))}\n${price}`;
      const body = { slot, revision: own.revision ?? 0, action, branch: choice };
      return { title: target, text: `${stats(preview(next))} · ${price}`, actions: [{ label, path: '/progression/skills', body, confirm, off: !!why, why }] };
    });
    return [header, ...changes];
  });
  return [
    { title: `${STAGES[stage.realm - 1]} tầng ${stage.layer} · Bậc ${breakthroughTier(stage.realm)}`, tag: `${vi(stones)} Linh Thạch · ${vi(herbs)} Linh Thảo`,
      text: `Chiêu tự lên bậc theo đại cảnh. Chọn nhánh ở cấp ${MUTATION_LEVELS[0]}, nhánh mạnh thêm ở cấp ${MUTATION_LEVELS.slice(1).join(' và ')}. Số liệu bên dưới tính khi đánh quái ngoài Lĩnh Vực.` },
    ...rows.flat(),
  ];
}

/** Announce only real changes, once the breakthrough scene has revealed the new realm. */
export function tierNotice(weapon: string, from: Stage, to: Stage, skills: Record<string, Learned>) {
  const tier = breakthroughTier(to.realm);
  if (tier <= breakthroughTier(from.realm)) return '';
  const notices: string[] = [];
  for (const [slot, name] of Object.entries(SKILLS[weapon])) {
    const old = grownCast({ weapon }, slot, { ...from, skills });
    const next = grownCast({ weapon }, slot, { ...to, skills });
    const changes: string[] = [];
    const show = (label: string, a: number, b: number) => { if (a !== b) changes.push(`${label} ${vi(a)} → ${vi(b)}`); };
    if (!old.healPct) show('hệ số', old.multiplier, next.multiplier);
    show('hồi máu (%)', old.healPct, next.healPct);
    show('hồi chiêu (giây)', old.cooldown / 1000, next.cooldown / 1000);
    show('linh lực', old.mp, next.mp);
    show('tầm', old.range, next.range);
    show('hút máu (%)', old.drainPct, next.drainPct);
    if (changes.length) notices.push(name + ' ' + changes.join(', '));
  }
  return `Các chiêu lên bậc ${tier} · ${notices.join(' · ')}`;
}
