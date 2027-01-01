import type { SoulSkill } from '../server/soul-skill-rules';
import { MAX_UNUSED_RINGS, SOUL_DROP, type SoulRing } from '../server/soul-ring-rules';
import { viNumber as vi } from '../server/vi-format';

type SheetRing = SoulRing & { slotText: string; line: string };
type Sheet = {
  equipped: number[]; souls: SoulSkill[];
  cap: number; unused: SheetRing[]; hold: SheetRing[]; nextNeed: string; nextSlot: number;
  pity: { hunt: number; dungeon: number };
};

const sourceText = (ring: SoulRing) =>
  ring.source === 'grant' ? 'Cấp lại cho vòng đã qua'
    : ring.source === 'offer' ? 'Hiến Hoàn'
      : ring.source === 'dungeon' ? 'Cổ Hoàn trong bí cảnh'
        : `Săn từ ${ring.species}`;

export function soulRingRows(sheet: Sheet) {
  const rows: Array<{ title: string; text?: string; tag?: string; actions?: { label: string; path: string; body?: Record<string, unknown>; quiet?: boolean; confirm?: string }[] }> = [
    { title: 'Hồn hoàn chưa dùng', tag: `${sheet.unused.length}/${sheet.cap}`,
      text: `${sheet.nextNeed}. Tối đa ${MAX_UNUSED_RINGS} vòng chưa dùng. Không mua bán. Săn hồn thú: chắc chắn rơi sau ${SOUL_DROP.huntPity} lần không rơi. Bí cảnh vòng 6–8: chắc chắn sau ${SOUL_DROP.dungeonPity} rương không rơi.` },
  ];
  for (const skill of sheet.souls) {
    const index = sheet.equipped.indexOf(skill.slot);
    rows.push({
      title: 'Vòng ' + skill.slot + ' · ' + skill.name,
      tag: skill.passivePct ? 'Bị động' : index < 0 ? 'Chưa dùng' : 'Ô ' + (index + 1),
      text: skill.text + (skill.cooldown ? ' Hồi chiêu ' + String(skill.cooldown / 1000).replace('.', ',') + ' giây. Vấn Kiếm Đài bỏ phẩm và hiệu ứng phụ. Huyết Sa khóa hồn kỹ.' : ''),
      actions: skill.passivePct ? [] : [0, 1].filter(i => i !== index).map(i => ({
        label: 'Đặt vào ô ' + (i + 1), path: '/progression/soul-rings/equip', body: { index: i, slot: skill.slot },
      })),
    });
  }
  if (sheet.hold.length) {
    rows.push({ title: 'Đang chờ chỗ trống', tag: String(sheet.hold.length),
      text: 'Túi đã đầy nên vòng mới chưa vào túi. Bỏ một vòng chưa dùng bên dưới, máy chủ sẽ nhận vòng đang chờ.',
      actions: [{ label: 'Nhận vòng đang chờ', path: '/progression/soul-rings/claim' }] });
    for (const ring of sheet.hold) rows.push(card(ring, false));
  }
  if (!sheet.unused.length) rows.push({ title: 'Chưa có hồn hoàn', text: 'Săn Phong Điêu, Huyễn Điệp, Tuyết Lang, Sương Ưng, Hỏa Tích Dịch, Sa Hạt… Vòng 6 trở lên lấy ở rương bí cảnh (Hiến Hoàn hoặc Cổ Hoàn).' });
  for (const ring of sheet.unused) rows.push(card(ring, true));
  return rows;
}

function card(ring: SheetRing, discard: boolean) {
  return {
    title: `${ring.quality} hoàn · ${vi(ring.years)} năm`,
    tag: ring.species,
    text: `Phẩm ${ring.quality}. Niên hạn ${vi(ring.years)} năm. Thuộc tính ${ring.element}. Thú tính: ${ring.trait}. ${sourceText(ring)}. Dùng được cho ${ring.slotText}.`,
    actions: discard ? [{ label: 'Bỏ vòng này', path: '/progression/soul-rings/discard', body: { id: ring.id }, quiet: true,
      confirm: `Bỏ ${ring.quality} hoàn ${vi(ring.years)} năm? Không lấy lại được.` }] : [],
  };
}
