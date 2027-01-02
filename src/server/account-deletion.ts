import { sql } from 'kysely';
import type { PoolClient } from 'pg';
import { auctionSold, auctionWon, withNotices, type Notify } from './economy-notices.js';
import { pool } from './db.js';
import { partyMembers, partyOf } from './party.js';
import { first, guildIdOf, now, qb, run } from './query.js';
import { GameError, afterTax, giveItem, onlineCharacters, tx, withCharacterLock, type Character } from './character.js';

/** How long a player may still change their mind. */
export const DELETION_GRACE_DAYS = 7;
/** Replaces the sender name on mail that outlives its author. No character can be named this. */
export const DELETED_NAME = '(đã rời tiên giới)';
const SWEEP_MS = 10 * 60_000;

const due = (userId: string) => qb.selectFrom('users').select('id').where('id', '=', userId).where('delete_after', '<=', now).forUpdate();

/** Who a guild passes to when a member goes: the longest standing one, those about to delete their account last. */
export const guildHeir = (guildId: string, memberId: string) => qb.selectFrom('characters as m').innerJoin('users as u', 'u.id', 'm.user_id')
  .select('m.id').where(guildIdOf('m'), '=', guildId).where('m.id', '<>', memberId)
  .orderBy(eb => eb('u.delete_after', 'is not', null)).orderBy('m.created_at').orderBy('m.id').limit(1);

/** Everyone whose row has to change, or has to stand still, while the character goes away. */
async function involved(id: string, name: string): Promise<string[]> {
  const rows = await run(pool, sql<{ id: string }>`
    select highest_bidder_id as id from auctions where seller_character_id = ${id} and closed_at is null
    union select seller_character_id from auctions where highest_bidder_id = ${id} and closed_at is null
    union select seller_character_id from trades where buyer_name = ${name} and status = 'pending'
    union select s.id from mails m join characters s on s.name = m.from_name where m.to_name = ${name} and m.claimed_at is null and m.spirit_stones > 0
    union select c.id from characters c join guilds g on c.state->>'guildId' = g.id::text where g.leader_character_id = ${id}
    union select m.character_id from parties p join party_members m on m.party_id=p.id where p.leader_character_id=${id}
    union select id from characters where state->'friends' ? ${name}`);
  return [id, ...rows.map(r => r.id).filter(Boolean)];
}

/** Gives back what other players have tied up with this character, then removes every trace of it. */
async function settle(c: Character, chars: Map<string, Character>, client: PoolClient, notify: Notify) {
  const other = (id: string) => {
    const found = chars.get(id);
    // Someone joined in after the rows were collected: give up, the next sweep sees them.
    if (!found) throw new GameError('Vừa có giao dịch mới, hãy thử lại', 409);
    return found;
  };

  // Auctions. One that already ended is finished as sold, only nobody is left to receive one side of it.
  const auctions = await run(client, qb.selectFrom('auctions').selectAll()
    .where(eb => eb.or([eb('seller_character_id', '=', c.id), eb('highest_bidder_id', '=', c.id)])).where('closed_at', 'is', null).orderBy('id').forUpdate());
  for (const a of auctions) {
    const ended = Number(a.ends_at) <= Date.now();
    if (a.seller_character_id === c.id) {
      if (!a.highest_bidder_id) continue;
      const bidder = other(a.highest_bidder_id);
      if (ended) {
        giveItem(bidder, a.item_name);
        notify(bidder, auctionWon(a.item_name, a.current_bid));
      } else bidder.spirit_stones += a.current_bid;
    } else if (ended) {
      const seller = other(a.seller_character_id!);
      seller.spirit_stones += afterTax(a.current_bid);
      notify(seller, auctionSold(a.item_name, a.current_bid));
      await run(client, qb.updateTable('auctions').set({ closed_at: now }).where('id', '=', a.id));
    } else {
      // The bid is withdrawn; the item stays up and returns to the seller if nobody outbids the old price.
      await run(client, qb.updateTable('auctions').set({ highest_bidder_id: null }).where('id', '=', a.id));
    }
  }
  await run(client, qb.updateTable('auctions').set({ highest_bidder_id: null }).where('highest_bidder_id', '=', c.id).where('seller_character_id', '<>', c.id));
  await run(client, qb.deleteFrom('auctions').where('seller_character_id', '=', c.id));

  // Offers made to this character hold the seller's item.
  const offers = await run(client, qb.selectFrom('trades').selectAll().where('buyer_name', '=', c.name).where('status', '=', 'pending').orderBy('id').forUpdate());
  for (const t of offers) if (t.seller_character_id !== c.id) giveItem(other(t.seller_character_id!), t.item_name);
  await run(client, qb.deleteFrom('trades').where(eb => eb.or([eb('seller_character_id', '=', c.id), eb('buyer_name', '=', c.name)])));
  await run(client, qb.deleteFrom('market_listings').where('seller_character_id', '=', c.id));

  // Stones nobody claimed go back to the sender. Mail this character sent stays claimable, unsigned.
  const unclaimed = await run(client, qb.selectFrom('mails').select(['from_name', 'spirit_stones'])
    .where('to_name', '=', c.name).where('claimed_at', 'is', null).where('spirit_stones', '>', 0).forUpdate());
  for (const m of unclaimed) {
    const sender = await first(client, qb.selectFrom('characters').select('id').where('name', '=', m.from_name));
    if (sender) other(sender.id).spirit_stones += m.spirit_stones;
  }
  await run(client, qb.deleteFrom('mails').where('to_name', '=', c.name));
  // Mail from a blocked sender is hidden by their name, which is about to go: take the words out instead.
  const blockers = qb.selectFrom('blocks as b').innerJoin('characters as r', 'r.id', 'b.blocker_id').select('r.name').where('b.blocked_id', '=', c.id);
  await run(client, qb.deleteFrom('mails').where('from_name', '=', c.name).where('to_name', 'in', blockers)
    .where(eb => eb.or([eb('spirit_stones', '=', 0), eb('claimed_at', 'is not', null)])));
  await run(client, qb.updateTable('mails').set({ body: '' }).where('from_name', '=', c.name).where('to_name', 'in', blockers));
  await run(client, qb.updateTable('mails').set({ from_name: DELETED_NAME }).where('from_name', '=', c.name));

  // Reports and the admin log keep names to stay readable, and admins sanction by name. The name is free
  // again after this, so mark the copies: no character can be named that, and nobody new gets punished.
  const marked = (column: 'target_name' | 'reporter_name') => sql<string>`${sql.ref(column)} || ' (đã xóa)'`;
  await run(client, qb.updateTable('reports').set({ target_name: marked('target_name') }).where('target_id', '=', c.id));
  await run(client, qb.updateTable('reports').set({ reporter_name: marked('reporter_name') }).where('reporter_id', '=', c.id));
  await run(client, qb.updateTable('moderation_log').set({ target_name: marked('target_name') }).where('target_character_id', '=', c.id));

  // A guild passes to its longest standing member, and closes when there is none.
  const guilds = await run(client, qb.selectFrom('guilds').select('id').where('leader_character_id', '=', c.id).orderBy('id').forUpdate());
  for (const { id } of guilds) {
    const heir = await first(client, guildHeir(id, c.id));
    // other(): one who joined after the rows were locked could be halfway out of the guild again.
    if (heir) await run(client, qb.updateTable('guilds').set({ leader_character_id: other(heir.id).id }).where('id', '=', id));
    else await run(client, qb.deleteFrom('guilds').where('id', '=', id));
  }

  // Applications and invitations for the deleted character cascade. A successor starts with no outgoing invitations.
  const parties = await run(client, qb.selectFrom('parties').select(['id', 'leader_character_id'])
    .where(eb => eb.or([eb('leader_character_id', '=', c.id), eb('id', 'in', partyOf(c.id))])).orderBy('id').forUpdate());
  await run(client, qb.deleteFrom('party_members').where('character_id', '=', c.id));
  for (const { id, leader_character_id } of parties) {
    if (leader_character_id !== c.id) continue;
    await run(client, qb.deleteFrom('party_invites').where('party_id', '=', id));
    const next = await first(client, partyMembers(id).orderBy('character_id').limit(1));
    if (next) await run(client, qb.updateTable('parties').set({ leader_character_id: other(next.character_id).id }).where('id', '=', id));
    else await run(client, qb.deleteFrom('parties').where('id', '=', id));
  }

  for (const friend of chars.values()) friend.state.friends = friend.state.friends.filter((saved: string) => saved !== c.name);
}

/** Deletes one account whose waiting time is over. Returns false when it is not due (or was cancelled). */
export async function purgeAccount(userId: string): Promise<boolean> {
  const c = await first(pool, qb.selectFrom('characters').select(['id', 'name']).where('user_id', '=', userId));
  if (!c) {
    return tx(async (client) => {
      if (!await first(client, due(userId))) return false;
      // A character made a moment ago needs the settling below, on the next call.
      if (await first(client, qb.selectFrom('characters').select('id').where('user_id', '=', userId))) return false;
      await run(client, qb.deleteFrom('users').where('id', '=', userId));
      return true;
    });
  }
  let listeners: string[] = [];
  const gone = await withNotices(await involved(c.id, c.name), async (chars, client, notify) => {
    if (!await first(client, due(userId))) return false;
    await settle(chars.get(c.id)!, chars, client, notify);
    listeners = (await run(client, qb.selectFrom('friendships')
      .select(eb => eb.case().when('sender_id', '=', c.id).then(eb.ref('receiver_id')).else(eb.ref('sender_id')).end().as('id'))
      .where('accepted', '=', true).where(eb => eb.or([eb('sender_id', '=', c.id), eb('receiver_id', '=', c.id)]))
      .union(qb.selectFrom('blocks').select('blocker_id as id').where('blocked_id', '=', c.id)))).map(r => r.id);
    await run(client, qb.deleteFrom('damage_checkpoints').where('character_id', '=', c.id));
    await run(client, qb.deleteFrom('users').where('id', '=', userId)); // takes the character and friendships with it
    return true;
  });
  if (!gone) return false;
  // Behind the same lock as joining, so a join that read the character before the commit has registered by now.
  await withCharacterLock(c.id, async () => onlineCharacters.get(c.id)?.remove());
  // A hit may have committed between the purge and removing the live session.
  await run(pool, qb.deleteFrom('damage_checkpoints').where('character_id', '=', c.id));
  for (const id of listeners) await onlineCharacters.get(id)?.reload(); // their friend or block list still has the name
  return true;
}

export async function purgeDueAccounts(): Promise<void> {
  const rows = await run(pool, qb.selectFrom('users').select('id').where('delete_after', '<=', now).orderBy('delete_after').limit(100));
  for (const { id } of rows) await purgeAccount(id).catch((e) => console.error('[account] deletion failed, will retry:', id, e));
}

export function startAccountSweep() {
  const sweep = () => purgeDueAccounts().catch((e) => console.error('[account] sweep failed:', e));
  void sweep();
  setInterval(sweep, SWEEP_MS).unref();
}
