// Issue #202: gear attack stays outside the +120 cap that the other sources share.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DROP_GEAR, GEAR, pieceOf } from '../dist-server/shop-rules.js';
import { BONUS_CAP, PIECE_ATK_CAP, PIECE_HP_CAP, TITLE_BONUSES, computeBonus } from '../dist-server/stats.js';

const SLOTS = ['weapon', 'armor', 'boots', 'ring'];
const gearOf = (id: string, plus = 0) => Object.fromEntries(SLOTS.map((slot) => [slot, pieceOf(GEAR[`${slot}-${id}`], plus)]));
const starter = { weapon: { atk: 5, plus: 0 }, armor: { plus: 0 }, ring: { atk: 2, plus: 0 } };
const title = Object.keys(TITLE_BONUSES).reduce((a, b) => ((TITLE_BONUSES[b].atk ?? 0) > (TITLE_BONUSES[a].atk ?? 0) ? b : a));
/** Everything except gear at its best. */
const maxed = { yiJing: 'Sinh Tử', origins: ['Kim', 'Hỏa', 'Lôi'], bodyStar: 9, title, activeBeast: 'x', beasts: [{ name: 'x', level: 99, stage: 'Tiến hóa' }] };

test('gear adds its full attack on top of maxed other sources', () => {
  const others = computeBonus(maxed);
  assert.equal(computeBonus({ ...maxed, equipment: starter }), others + 7);
  assert.equal(computeBonus({ ...maxed, equipment: gearOf('dia') }), others + 54);
  assert.equal(computeBonus({ ...maxed, equipment: gearOf('dia', 10) }), others + 94);
});

test('every enhancement level of every slot adds 1 attack, up to +10', () => {
  for (const slot of SLOTS) for (let plus = 0; plus < 10; plus++) {
    const at = (n: number) => computeBonus({ ...maxed, equipment: { ...gearOf('dia'), [slot]: pieceOf(GEAR[`${slot}-dia`], n) } });
    assert.equal(at(plus + 1) - at(plus), 1, `${slot} +${plus}`);
  }
});

test('no piece on sale or dropped is cut by the limit for bad data', () => {
  for (const [id, x] of Object.entries({ ...GEAR, ...DROP_GEAR })) assert.ok((x.atk ?? 0) <= PIECE_ATK_CAP && (x.hp ?? 0) <= PIECE_HP_CAP, id);
  assert.equal(computeBonus({ equipment: { weapon: { atk: 999, plus: 99 } } }), PIECE_ATK_CAP + 10);
});

test('the other sources cannot pass their cap, so nothing a player pays for is wasted', () => {
  const uncapped = 8 + 3 * 5 + 9 * 4 + TITLE_BONUSES[title].atk! + 20 * 2 + 8;
  assert.ok(uncapped <= BONUS_CAP, 'a source was added or raised: warn players before they pay for attack above the cap');
  assert.equal(computeBonus(maxed), uncapped, 'the sum above misses a source');
});
