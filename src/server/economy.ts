import { Router } from 'express';
import type { PoolClient } from 'pg';
import { auctionSold, auctionWon, withNotices } from './economy-notices.js';
import { pool } from './db.js';
import { marketCategory } from './market-rules.js';
import { authMiddleware } from './auth.js';
import { assertCanContact } from './moderation.js';
import { RECEIVE_DAILY_STONE_CAP, assertCanTransfer, sendStones } from './transfer.js';
import { GameError, afterTax, amount, giveItem, myCharacterId, spendStones, takeItem, text, uuid, withCharacters, withMyCharacter } from './character.js';

// Lock order in every handler: character rows first (sorted by id), then the listing/auction/trade row.
export const economyRouter: Router = Router();
economyRouter.use(authMiddleware);

const AUCTION_HOURS = 24;
export const MAX_OPEN_LISTINGS = 20;
export const MAX_OPEN_AUCTIONS = 20;

async function row(sql: string, id: string, missing: string, client: Pick<PoolClient, 'query'> = pool as any) {
  const r = await client.query(sql, [id]);
  if (!r.rows[0]) throw new GameError(missing, 404);
  return r.rows[0];
}

// Market
const LISTING = 'select * from market_listings where id=$1 and sold_at is null and cancelled_at is null';
const searchKey = (name: string) => name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
economyRouter.get('/market', async (req, res) => {
  const search = searchKey(text(req.query.search ?? '', 'Tên vật phẩm', 80, 0));
  const category = text(req.query.category ?? '', 'Loại vật phẩm', 40, 0);
  const order = req.query.sort === 'asc' ? 'price asc,' : req.query.sort === 'desc' ? 'price desc,' : '';
  let items: string[] | null = null;
  if (search || category) {
    // Fold Vietnamese accents on distinct item names only, without requiring a PostgreSQL extension.
    const names = await pool.query<{ item_name: string }>('select distinct item_name from market_listings where sold_at is null and cancelled_at is null');
    items = names.rows.map(r => r.item_name).filter(name => searchKey(name).includes(search) && (!category || marketCategory(name) === category));
  }
  // Apply filters and price order before the cutoff. The seller can always reach their own matching listings.
  const r = await pool.query(`with offers as (
      select id, item_name, price, quantity, seller_character_id, row_number() over (order by ${order} created_at desc, id) as position
      from market_listings where sold_at is null and cancelled_at is null and ($2::text[] is null or item_name=any($2)))
    select l.id, l.item_name, l.price, l.quantity, l.seller_character_id, c.name as seller_name
    from offers l join characters c on c.id = l.seller_character_id
    where c.user_id = $1 or l.position <= 100 order by l.position`, [(req as any).userId, items]);
  const history = await pool.query('select item_name, prices from market_prices');
  res.json({ listings: r.rows, prices: Object.fromEntries(history.rows.map(r => [r.item_name, r.prices])) });
});
economyRouter.post('/market/list', async (req, res) => {
  const price = amount(req.body?.price);
  const quantity = amount(req.body?.quantity === undefined ? 1 : req.body.quantity);
  if (price * quantity > 1_000_000_000) throw new GameError('Tổng giá trị tin rao không được vượt 1 tỷ Linh Thạch');
  const listing = await withMyCharacter(req, async (c, client) => {
    const open = (await client.query<{ n: number }>('select count(*)::int as n from market_listings where seller_character_id=$1 and sold_at is null and cancelled_at is null', [c.id])).rows[0].n;
    if (open >= MAX_OPEN_LISTINGS) throw new GameError(`Tối đa ${MAX_OPEN_LISTINGS} món đang bán cùng lúc`);
    const item = takeItem(c, req.body?.item, quantity);
    return (await client.query('insert into market_listings(seller_character_id,item_name,price,quantity) values($1,$2,$3,$4) returning *', [c.id, item, price, quantity])).rows[0];
  });
  res.status(201).json({ listing });
});
economyRouter.post('/market/buy', async (req, res) => {
  const id = uuid(req.body?.id);
  const quantity = amount(req.body?.quantity === undefined ? 1 : req.body.quantity);
  const me = await myCharacterId((req as any).userId);
  const { seller_character_id: sellerId } = await row(LISTING, id, 'Món hàng không còn trên chợ');
  if (sellerId === me) throw new GameError('Không thể tự mua hàng của mình');
  const bought = await withNotices([me, sellerId], async (chars, client, notify) => {
    const listing = await row(`${LISTING} for update`, id, 'Món hàng không còn trên chợ', client);
    if (quantity > listing.quantity) throw new GameError(`Chỉ còn ${listing.quantity} ${listing.item_name}`, 409);
    const total = amount(listing.price * quantity);
    const buyer = chars.get(me)!, seller = chars.get(sellerId)!;
    await assertCanTransfer(buyer, client);
    spendStones(buyer, total);
    giveItem(buyer, listing.item_name, quantity);
    const received = afterTax(total);
    if (!Number.isSafeInteger(seller.spirit_stones + received)) throw new GameError('Người bán không thể nhận thêm Linh Thạch');
    seller.spirit_stones += received;
    notify(seller, `Đã bán ${quantity} ${listing.item_name} ở chợ, nhận ${received} Linh Thạch sau thuế.`);
    await client.query(`update market_listings set quantity=quantity-$2,
      sold_at=case when quantity=$2 then now() end where id=$1`, [id, quantity]);
    await client.query(`insert into market_prices(item_name, prices) values ($1, array[$2::int])
      on conflict (item_name) do update set prices=(excluded.prices || market_prices.prices)[1:5]`, [listing.item_name, listing.price]);
    return `${quantity} ${listing.item_name} với ${total} Linh Thạch`;
  });
  res.json({ ok: true, bought });
});
economyRouter.post('/market/cancel', async (req, res) => {
  const id = uuid(req.body?.id);
  await withMyCharacter(req, async (c, client) => {
    const listing = await row(`${LISTING} for update`, id, 'Món hàng không còn trên chợ', client);
    if (listing.seller_character_id !== c.id) throw new GameError('Đây không phải hàng của bạn', 403);
    giveItem(c, listing.item_name, listing.quantity);
    await client.query('update market_listings set cancelled_at=now() where id=$1', [id]);
  });
  res.json({ ok: true });
});

// Auction
const AUCTION = 'select * from auctions where id=$1 and closed_at is null';
async function settleAuction(id: string, onlyIfExpired: boolean, requesterId?: string) {
  const a = await row(AUCTION, id, 'Phiên đấu giá không còn mở');
  const parties = [a.seller_character_id, a.highest_bidder_id].filter(Boolean);
  await withNotices(parties, async (chars, client, notify) => {
    const locked = await row(`${AUCTION} for update`, id, 'Phiên đấu giá không còn mở', client);
    const winnerId = locked.highest_bidder_id;
    if (winnerId && !chars.has(winnerId)) throw new GameError('Vừa có người trả giá mới, hãy thử lại', 409);
    const expired = new Date(locked.ends_at).getTime() <= Date.now();
    if (!expired && (onlyIfExpired || locked.seller_character_id !== requesterId)) throw new GameError('Chỉ người bán được chốt phiên trước giờ kết thúc', 403);
    const seller = chars.get(locked.seller_character_id)!;
    if (winnerId) {
      giveItem(chars.get(winnerId)!, locked.item_name);
      seller.spirit_stones += afterTax(locked.current_bid);
      notify(seller, auctionSold(locked.item_name, locked.current_bid));
      notify(chars.get(winnerId)!, auctionWon(locked.item_name, locked.current_bid));
    } else giveItem(seller, locked.item_name);
    await client.query('update auctions set closed_at=now() where id=$1', [id]);
  });
}
async function settleExpiredAuctions() {
  const expired = await pool.query('select id from auctions where closed_at is null and ends_at <= now() order by ends_at limit 20');
  for (const { id } of expired.rows) {
    await settleAuction(id, true).catch((e) => { if (!(e instanceof GameError)) console.error('[auction] settle failed:', id, e); });
  }
}

export function startAuctionSweep() {
  let stopped = false, timer: NodeJS.Timeout | undefined;
  async function sweep() {
    try { await settleExpiredAuctions(); }
    catch (error) { console.error('[auction] sweep failed:', error); }
    if (!stopped) timer = setTimeout(() => { running = sweep(); }, 2000).unref();
  }
  let running = sweep();
  return async () => { stopped = true; clearTimeout(timer); await running; };
}

economyRouter.get('/auctions', async (req, res) => {
  await settleExpiredAuctions();
  const r = await pool.query(`select a.id, a.item_name, a.current_bid, a.seller_character_id, a.highest_bidder_id, a.ends_at, c.name as seller_name
    from auctions a join characters c on c.id = a.seller_character_id
    where a.closed_at is null and (c.user_id = $1 or a.highest_bidder_id in (select id from characters where user_id = $1)
      or a.id in (select id from auctions where closed_at is null order by ends_at limit 100))
    order by a.ends_at`, [(req as any).userId]);
  res.json({ auctions: r.rows });
});
economyRouter.post('/auction/create', async (req, res) => {
  const startPrice = amount(req.body?.startPrice ?? 50);
  const auction = await withMyCharacter(req, async (c, client) => {
    const open = (await client.query<{ n: number }>('select count(*)::int as n from auctions where seller_character_id=$1 and closed_at is null', [c.id])).rows[0].n;
    if (open >= MAX_OPEN_AUCTIONS) throw new GameError(`Tối đa ${MAX_OPEN_AUCTIONS} phiên đấu giá đang mở cùng lúc`);
    const item = takeItem(c, req.body?.item);
    return (await client.query('insert into auctions(seller_character_id,item_name,current_bid,ends_at) values($1,$2,$3,$4) returning *',
      [c.id, item, startPrice, new Date(Date.now() + AUCTION_HOURS * 3600_000)])).rows[0];
  });
  res.status(201).json({ auction });
});
economyRouter.post('/auction/bid', async (req, res) => {
  const id = uuid(req.body?.id);
  const bid = amount(req.body?.amount);
  const me = await myCharacterId((req as any).userId);
  const seen = await row(AUCTION, id, 'Phiên đấu giá không còn mở');
  if (seen.seller_character_id === me) throw new GameError('Không thể tự trả giá hàng của mình');
  await withNotices([me, seen.highest_bidder_id].filter(Boolean), async (chars, client, notify) => {
    const a = await row(`${AUCTION} for update`, id, 'Phiên đấu giá không còn mở', client);
    if (new Date(a.ends_at).getTime() <= Date.now()) throw new GameError('Phiên đấu giá đã kết thúc');
    if (bid <= a.current_bid) throw new GameError(`Phải trả cao hơn ${a.current_bid} linh thạch`);
    if (a.highest_bidder_id && !chars.has(a.highest_bidder_id)) throw new GameError('Vừa có người trả giá mới, hãy thử lại', 409);
    await assertCanTransfer(chars.get(me)!, client);
    // Refund first: when raising your own bid, only the difference is needed.
    if (a.highest_bidder_id) {
      const previous = chars.get(a.highest_bidder_id)!;
      previous.spirit_stones += a.current_bid;
      if (previous.id !== me) notify(previous, `Có người trả giá cao hơn cho ${a.item_name}. Đã hoàn ${a.current_bid} Linh Thạch.`);
    }
    spendStones(chars.get(me)!, bid);
    await client.query('update auctions set current_bid=$1,highest_bidder_id=$2 where id=$3', [bid, me, id]);
  });
  res.json({ ok: true });
});
economyRouter.post('/auction/close', async (req, res) => {
  await settleAuction(uuid(req.body?.id), false, await myCharacterId((req as any).userId));
  res.json({ ok: true });
});

// Direct trade: the item is taken from the seller while the offer is open.
const TRADE = "select * from trades where id=$1 and status='pending'";
economyRouter.get('/trades', async (req, res) => {
  const me = await myCharacterId((req as any).userId);
  const r = await pool.query(`select t.id, t.item_name, t.price, t.buyer_name, t.seller_character_id, s.name as seller_name
    from trades t join characters s on s.id = t.seller_character_id join characters m on m.id = $1
    where t.status='pending' and (t.seller_character_id = $1 or t.id in (select o.id from trades o where o.status='pending' and o.buyer_name = m.name
      and not exists(select 1 from blocks b where b.blocker_id = m.id and b.blocked_id = o.seller_character_id) order by o.created_at desc limit 50))
    order by t.created_at desc`, [me]);
  res.json({ trades: r.rows });
});
economyRouter.post('/trade/offer', async (req, res) => {
  const price = amount(req.body?.price, 0);
  // Nobody could ever accept it.
  if (afterTax(price) > RECEIVE_DAILY_STONE_CAP) throw new GameError(`Mỗi người nhận tối đa ${RECEIVE_DAILY_STONE_CAP} Linh Thạch mỗi ngày qua giao dịch riêng, giá cao hơn hãy bán ở chợ`);
  const to = text(req.body?.to, 'Tên người nhận', 24);
  const me = await myCharacterId((req as any).userId);
  const buyer = (await pool.query('select id from characters where name=$1', [to])).rows[0];
  if (!buyer) throw new GameError(`Không có nhân vật tên ${to}`, 404);
  if (buyer.id === me) throw new GameError('Không thể giao dịch với chính mình');
  // Locking the receiver too: they cannot be deleted while the item is being set aside for them.
  const trade = await withCharacters([me, buyer.id], async (chars, client) => {
    const c = chars.get(me)!;
    await assertCanContact(c.id, buyer.id, client);
    const item = takeItem(c, req.body?.item);
    return (await client.query('insert into trades(seller_character_id,buyer_name,item_name,price) values($1,$2,$3,$4) returning *', [c.id, to, item, price])).rows[0];
  });
  res.status(201).json({ trade });
});
economyRouter.post('/trade/accept', async (req, res) => {
  const id = uuid(req.body?.id);
  const me = await myCharacterId((req as any).userId);
  const { seller_character_id: sellerId } = await row(TRADE, id, 'Giao dịch không còn hiệu lực');
  if (sellerId === me) throw new GameError('Không thể giao dịch với chính mình');
  const out = await withNotices([me, sellerId], async (chars, client, notify) => {
    const t = await row(`${TRADE} for update`, id, 'Giao dịch không còn hiệu lực', client);
    const buyer = chars.get(me)!;
    if (buyer.name !== t.buyer_name) throw new GameError('Giao dịch này dành cho người khác', 403);
    const sellerReceived = afterTax(t.price);
    await sendStones(buyer, chars.get(sellerId)!, t.price, sellerReceived, client);
    giveItem(buyer, t.item_name);
    const seller = chars.get(sellerId)!;
    seller.spirit_stones += sellerReceived;
    notify(seller, `Đã giao dịch riêng ${t.item_name}, nhận ${sellerReceived} Linh Thạch sau thuế.`);
    await client.query("update trades set status='done' where id=$1", [id]);
    return { price: t.price, tax: t.price - sellerReceived, sellerReceived };
  });
  res.json({ ok: true, ...out });
});
/** The seller withdraws or the buyer declines; either way the item returns to the seller. */
economyRouter.post('/trade/cancel', async (req, res) => {
  const id = uuid(req.body?.id);
  const me = await myCharacterId((req as any).userId);
  const { seller_character_id: sellerId } = await row(TRADE, id, 'Giao dịch không còn hiệu lực');
  await withCharacters([me, sellerId], async (chars, client) => {
    const t = await row(`${TRADE} for update`, id, 'Giao dịch không còn hiệu lực', client);
    if (me !== sellerId && chars.get(me)!.name !== t.buyer_name) throw new GameError('Giao dịch này không liên quan tới bạn', 403);
    giveItem(chars.get(sellerId)!, t.item_name);
    await client.query("update trades set status='cancelled' where id=$1", [id]);
  });
  res.json({ ok: true });
});
