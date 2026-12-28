import type { PoolClient } from 'pg';
import { GameError, periodStamps, spendStones, type Character } from './character.js';
import { REALMS } from './stats.js';

/** Linh Thạch one character may receive per day (Vietnam time) by mail and private trade together. Market and auction sales do not count. */
export const RECEIVE_DAILY_STONE_CAP = 10_000;

/** Keeps throwaway accounts from handing over their starting Linh Thạch. Call it on every path where a player's stones go to another one. */
export async function assertCanTransfer(c: Character, client: PoolClient) {
  if (REALMS.indexOf(c.realm) > 0) return;
  const { rows } = await client.query('select 1 from users where id=$1 and email is not null', [c.user_id]);
  if (!rows.length) throw new GameError('Cần đạt Trúc Cơ hoặc gắn email (mục Tài khoản) mới chuyển được Linh Thạch cho người khác', 403);
}

/** Takes `price` from the giver and books `received` on the receiver's daily allowance. Both rows must be locked; the caller delivers the stones. */
export async function sendStones(from: Character, to: Character, price: number, received: number, client: PoolClient) {
  if (!price) return;
  await assertCanTransfer(from, client);
  const day = periodStamps().daily;
  const already = to.state.received?.day === day ? to.state.received.stones : 0;
  if (already + received > RECEIVE_DAILY_STONE_CAP) {
    throw new GameError(`Mỗi người nhận tối đa ${RECEIVE_DAILY_STONE_CAP} Linh Thạch mỗi ngày qua thư và giao dịch, hôm nay ${to.name} còn nhận được ${Math.max(0, RECEIVE_DAILY_STONE_CAP - already)}`);
  }
  spendStones(from, price);
  to.state.received = { day, stones: already + received };
}
