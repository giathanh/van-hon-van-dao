import { Router } from 'express';
import { sql, type NotNull } from 'kysely';
import { auctionSold, auctionWon, withNotices } from './economy-notices.js';
import { pool } from './db.js';
import { first, now, qb, run, type Query, type Queryable } from './query.js';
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

async function found<Row>(query: Query<Row>, missing: string, client: Queryable = pool): Promise<Row> {
  const row = await first(client, query);
  if (!row) throw new GameError(missing, 404);
  return row;
}

// Market
const openListings = qb.selectFrom('market_listings').where('sold_at', 'is', null).where('cancelled_at', 'is', null);
const openListing = (id: string) => openListings.selectAll().where('id', '=', id).$narrowType<{ seller_character_id: NotNull }>();
const searchKey = (name: string) => name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
type Offer = { id: string; item_name: string; price: number; quantity: number; seller_character_id: string; seller_name: string };
economyRouter.get('/market', async (req, res) => {
  const search = searchKey(text(req.query.search ?? '', 'Tên vật phẩm', 80, 0));
  const category = text(req.query.category ?? '', 'Loại vật phẩm', 40, 0);
  const order = req.query.sort === 'asc' ? sql`price asc,` : req.query.sort === 'desc' ? sql`price desc,` : sql``;
  let items: string[] | null = null;
  if (search || category) {
    // Fold Vietnamese accents on distinct item names only, without requiring a PostgreSQL extension.
    const names = await run(pool, openListings.select('item_name').distinct());
    items = names.map(r => r.item_name).filter(name => searchKey(name).includes(search) && (!category || marketCategory(name) === category));
  }
  // Apply filters and price order before the cutoff. The seller can always reach their own matching listings.
  const listings = await run(pool, sql<Offer>`with offers as (
      select id, item_name, price, quantity, seller_character_id, row_number() over (order by ${order} created_at desc, id) as position
      from market_listings where sold_at is null and cancelled_at is null and (${items}::text[] is null or item_name=any(${items}::text[])))
    select l.id, l.item_name, l.price, l.quantity, l.seller_character_id, c.name as seller_name
    from offers l join characters c on c.id = l.seller_character_id
    where c.user_id = ${(req as any).userId} or l.position <= 100 order by l.position`);
  const history = await run(pool, qb.selectFrom('market_prices').select(['item_name', 'prices']));
  res.json({ listings, prices: Object.fromEntries(history.map(r => [r.item_name, r.prices])) });
});
economyRouter.post('/market/list', async (req, res) => {
  const price = amount(req.body?.price);
  const quantity = amount(req.body?.quantity === undefined ? 1 : req.body.quantity);
  if (price * quantity > 1_000_000_000) throw new GameError('Tổng giá trị tin rao không được vượt 1 tỷ Linh Thạch');
  const listing = await withMyCharacter(req, async (c, client) => {
    const open = (await first(client, openListings.select(eb => eb.fn.countAll<number>().as('n')).where('seller_character_id', '=', c.id)))!.n;
    if (open >= MAX_OPEN_LISTINGS) throw new GameError(`Tối đa ${MAX_OPEN_LISTINGS} món đang bán cùng lúc`);
    const item = takeItem(c, req.body?.item, quantity);
    return first(client, qb.insertInto('market_listings').values({ seller_character_id: c.id, item_name: item, price, quantity }).returningAll());
  });
  res.status(201).json({ listing });
});
economyRouter.post('/market/buy', async (req, res) => {
  const id = uuid(req.body?.id);
  const quantity = amount(req.body?.quantity === undefined ? 1 : req.body.quantity);
  const me = await myCharacterId((req as any).userId);
  const { seller_character_id: sellerId } = await found(openListing(id), 'Món hàng không còn trên chợ');
  if (sellerId === me) throw new GameError('Không thể tự mua hàng của mình');
  const bought = await withNotices([me, sellerId], async (chars, client, notify) => {
    const listing = await found(openListing(id).forUpdate(), 'Món hàng không còn trên chợ', client);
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
    await run(client, qb.updateTable('market_listings').set(eb => ({
      quantity: eb('quantity', '-', quantity), sold_at: eb.case().when('quantity', '=', quantity).then(now).end(),
    })).where('id', '=', id));
    await run(client, qb.insertInto('market_prices').values({ item_name: listing.item_name, prices: sql`array[${listing.price}::int]` })
      .onConflict(oc => oc.column('item_name').doUpdateSet({ prices: sql`(excluded.prices || market_prices.prices)[1:5]` })));
    return `${quantity} ${listing.item_name} với ${total} Linh Thạch`;
  });
  res.json({ ok: true, bought });
});
economyRouter.post('/market/cancel', async (req, res) => {
  const id = uuid(req.body?.id);
  await withMyCharacter(req, async (c, client) => {
    const listing = await found(openListing(id).forUpdate(), 'Món hàng không còn trên chợ', client);
    if (listing.seller_character_id !== c.id) throw new GameError('Đây không phải hàng của bạn', 403);
    giveItem(c, listing.item_name, listing.quantity);
    await run(client, qb.updateTable('market_listings').set({ cancelled_at: now }).where('id', '=', id));
  });
  res.json({ ok: true });
});

// Auction
/** Auctions from before there was an end have no ends_at and count as over. */
const hasEnded = (auction: { ends_at: Date | null }) => Number(auction.ends_at) <= Date.now();
const openAuction = (id: string) => qb.selectFrom('auctions').selectAll().where('id', '=', id).where('closed_at', 'is', null)
  .$narrowType<{ seller_character_id: NotNull }>();
async function settleAuction(id: string, onlyIfExpired: boolean, requesterId?: string) {
  const a = await found(openAuction(id), 'Phiên đấu giá không còn mở');
  const parties = [a.seller_character_id, ...(a.highest_bidder_id ? [a.highest_bidder_id] : [])];
  await withNotices(parties, async (chars, client, notify) => {
    const locked = await found(openAuction(id).forUpdate(), 'Phiên đấu giá không còn mở', client);
    const winnerId = locked.highest_bidder_id;
    if (winnerId && !chars.has(winnerId)) throw new GameError('Vừa có người trả giá mới, hãy thử lại', 409);
    const expired = hasEnded(locked);
    if (!expired && (onlyIfExpired || locked.seller_character_id !== requesterId)) throw new GameError('Chỉ người bán được chốt phiên trước giờ kết thúc', 403);
    const seller = chars.get(locked.seller_character_id)!;
    if (winnerId) {
      giveItem(chars.get(winnerId)!, locked.item_name);
      seller.spirit_stones += afterTax(locked.current_bid);
      notify(seller, auctionSold(locked.item_name, locked.current_bid));
      notify(chars.get(winnerId)!, auctionWon(locked.item_name, locked.current_bid));
    } else giveItem(seller, locked.item_name);
    await run(client, qb.updateTable('auctions').set({ closed_at: now }).where('id', '=', id));
  });
}
async function settleExpiredAuctions() {
  const expired = await run(pool, qb.selectFrom('auctions').select('id').where('closed_at', 'is', null).where('ends_at', '<=', now).orderBy('ends_at').limit(20));
  for (const { id } of expired) {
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
  const userId = (req as any).userId;
  const auctions = await run(pool, qb.selectFrom('auctions as a').innerJoin('characters as c', 'c.id', 'a.seller_character_id')
    .select(['a.id', 'a.item_name', 'a.current_bid', 'a.seller_character_id', 'a.highest_bidder_id', 'a.ends_at', 'c.name as seller_name'])
    .where('a.closed_at', 'is', null).where(eb => eb.or([
      eb('c.user_id', '=', userId),
      eb('a.highest_bidder_id', 'in', eb.selectFrom('characters').select('id').where('user_id', '=', userId)),
      eb('a.id', 'in', eb.selectFrom('auctions').select('id').where('closed_at', 'is', null).orderBy('ends_at').limit(100)),
    ])).orderBy('a.ends_at'));
  res.json({ auctions });
});
economyRouter.post('/auction/create', async (req, res) => {
  const startPrice = amount(req.body?.startPrice ?? 50);
  const auction = await withMyCharacter(req, async (c, client) => {
    const open = (await first(client, qb.selectFrom('auctions').select(eb => eb.fn.countAll<number>().as('n'))
      .where('seller_character_id', '=', c.id).where('closed_at', 'is', null)))!.n;
    if (open >= MAX_OPEN_AUCTIONS) throw new GameError(`Tối đa ${MAX_OPEN_AUCTIONS} phiên đấu giá đang mở cùng lúc`);
    const item = takeItem(c, req.body?.item);
    return first(client, qb.insertInto('auctions').values({
      seller_character_id: c.id, item_name: item, current_bid: startPrice, ends_at: new Date(Date.now() + AUCTION_HOURS * 3600_000),
    }).returningAll());
  });
  res.status(201).json({ auction });
});
economyRouter.post('/auction/bid', async (req, res) => {
  const id = uuid(req.body?.id);
  const bid = amount(req.body?.amount);
  const me = await myCharacterId((req as any).userId);
  const seen = await found(openAuction(id), 'Phiên đấu giá không còn mở');
  if (seen.seller_character_id === me) throw new GameError('Không thể tự trả giá hàng của mình');
  await withNotices([me, ...(seen.highest_bidder_id ? [seen.highest_bidder_id] : [])], async (chars, client, notify) => {
    const a = await found(openAuction(id).forUpdate(), 'Phiên đấu giá không còn mở', client);
    if (hasEnded(a)) throw new GameError('Phiên đấu giá đã kết thúc');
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
    await run(client, qb.updateTable('auctions').set({ current_bid: bid, highest_bidder_id: me }).where('id', '=', id));
  });
  res.json({ ok: true });
});
economyRouter.post('/auction/close', async (req, res) => {
  await settleAuction(uuid(req.body?.id), false, await myCharacterId((req as any).userId));
  res.json({ ok: true });
});

// Direct trade: the item is taken from the seller while the offer is open.
const pendingTrade = (id: string) => qb.selectFrom('trades').selectAll().where('id', '=', id).where('status', '=', 'pending')
  .$narrowType<{ seller_character_id: NotNull }>();
const closeTrade = (id: string, status: 'done' | 'cancelled') => qb.updateTable('trades').set({ status }).where('id', '=', id);
type Trade = { id: string; item_name: string; price: number; buyer_name: string; seller_character_id: string; seller_name: string };
economyRouter.get('/trades', async (req, res) => {
  const me = await myCharacterId((req as any).userId);
  const trades = await run(pool, sql<Trade>`select t.id, t.item_name, t.price, t.buyer_name, t.seller_character_id, s.name as seller_name
    from trades t join characters s on s.id = t.seller_character_id join characters m on m.id = ${me}
    where t.status='pending' and (t.seller_character_id = ${me} or t.id in (select o.id from trades o where o.status='pending' and o.buyer_name = m.name
      and not exists(select 1 from blocks b where b.blocker_id = m.id and b.blocked_id = o.seller_character_id) order by o.created_at desc limit 50))
    order by t.created_at desc`);
  res.json({ trades });
});
economyRouter.post('/trade/offer', async (req, res) => {
  const price = amount(req.body?.price, 0);
  // Nobody could ever accept it.
  if (afterTax(price) > RECEIVE_DAILY_STONE_CAP) throw new GameError(`Mỗi người nhận tối đa ${RECEIVE_DAILY_STONE_CAP} Linh Thạch mỗi ngày qua giao dịch riêng, giá cao hơn hãy bán ở chợ`);
  const to = text(req.body?.to, 'Tên người nhận', 24);
  const me = await myCharacterId((req as any).userId);
  const buyer = await first(pool, qb.selectFrom('characters').select('id').where('name', '=', to));
  if (!buyer) throw new GameError(`Không có nhân vật tên ${to}`, 404);
  if (buyer.id === me) throw new GameError('Không thể giao dịch với chính mình');
  // Locking the receiver too: they cannot be deleted while the item is being set aside for them.
  const trade = await withCharacters([me, buyer.id], async (chars, client) => {
    const c = chars.get(me)!;
    await assertCanContact(c.id, buyer.id, client);
    const item = takeItem(c, req.body?.item);
    return first(client, qb.insertInto('trades').values({ seller_character_id: c.id, buyer_name: to, item_name: item, price }).returningAll());
  });
  res.status(201).json({ trade });
});
economyRouter.post('/trade/accept', async (req, res) => {
  const id = uuid(req.body?.id);
  const me = await myCharacterId((req as any).userId);
  const { seller_character_id: sellerId } = await found(pendingTrade(id), 'Giao dịch không còn hiệu lực');
  if (sellerId === me) throw new GameError('Không thể giao dịch với chính mình');
  const out = await withNotices([me, sellerId], async (chars, client, notify) => {
    const t = await found(pendingTrade(id).forUpdate(), 'Giao dịch không còn hiệu lực', client);
    const buyer = chars.get(me)!;
    if (buyer.name !== t.buyer_name) throw new GameError('Giao dịch này dành cho người khác', 403);
    const sellerReceived = afterTax(t.price);
    await sendStones(buyer, chars.get(sellerId)!, t.price, sellerReceived, client);
    giveItem(buyer, t.item_name);
    const seller = chars.get(sellerId)!;
    seller.spirit_stones += sellerReceived;
    notify(seller, `Đã giao dịch riêng ${t.item_name}, nhận ${sellerReceived} Linh Thạch sau thuế.`);
    await run(client, closeTrade(id, 'done'));
    return { price: t.price, tax: t.price - sellerReceived, sellerReceived };
  });
  res.json({ ok: true, ...out });
});
/** The seller withdraws or the buyer declines; either way the item returns to the seller. */
economyRouter.post('/trade/cancel', async (req, res) => {
  const id = uuid(req.body?.id);
  const me = await myCharacterId((req as any).userId);
  const { seller_character_id: sellerId } = await found(pendingTrade(id), 'Giao dịch không còn hiệu lực');
  await withCharacters([me, sellerId], async (chars, client) => {
    const t = await found(pendingTrade(id).forUpdate(), 'Giao dịch không còn hiệu lực', client);
    if (me !== sellerId && chars.get(me)!.name !== t.buyer_name) throw new GameError('Giao dịch này không liên quan tới bạn', 403);
    giveItem(chars.get(sellerId)!, t.item_name);
    await run(client, closeTrade(id, 'cancelled'));
  });
  res.json({ ok: true });
});
