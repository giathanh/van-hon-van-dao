import type { PoolClient } from 'pg';
import { GameError, periodStamps, spendStones, type Character } from './character.js';
import { mailReady } from './mail.js';
import { first, qb } from './query.js';
import { REALMS } from './stats.js';

/** Linh Thạch one character may receive per day (Vietnam time) by mail and private trade together. Market and auction sales do not count. */
export const RECEIVE_DAILY_STONE_CAP = 10_000;

/** Keeps throwaway accounts from handing over their starting Linh Thạch. Call it on every path where a player's stones go to another one. */
export async function assertCanTransfer(c: Character, client: PoolClient) {
  if (REALMS.indexOf(c.realm) > 0) return;
  // Nobody can confirm an email then, so the realm is the only way for everyone alike.
  if (!mailReady()) throw new GameError('Cần đạt Ngưng Hồn mới chuyển được Linh Thạch cho người khác (máy chủ chưa bật gửi email nên chưa xác nhận email được)', 403);
  const user = await first(client, qb.selectFrom('users').select(['email', 'email_verified_at']).where('id', '=', c.user_id));
  if (!user?.email) throw new GameError('Cần đạt Ngưng Hồn hoặc gắn và xác nhận email (mục Tài khoản) mới chuyển được Linh Thạch cho người khác', 403);
  if (!user.email_verified_at) throw new GameError('Cần đạt Ngưng Hồn hoặc xác nhận email mới chuyển được Linh Thạch cho người khác. Mở liên kết trong thư xác nhận, hoặc gửi lại thư ở mục Tài khoản', 403);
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
