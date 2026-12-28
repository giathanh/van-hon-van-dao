import type { PoolClient } from 'pg';
import { auctionSold, auctionWon, withNotices, type Notify } from './economy-notices.js';
import { pool } from './db.js';
import { GameError, afterTax, giveItem, onlineCharacters, tx, withCharacterLock, type Character } from './character.js';

/** How long a player may still change their mind. */
export const DELETION_GRACE_DAYS = 7;
/** Replaces the sender name on mail that outlives its author. No character can be named this. */
export const DELETED_NAME = '(đã rời tiên giới)';
const SWEEP_MS = 10 * 60_000;

const DUE = 'select id from users where id=$1 and delete_after <= now() for update';

/** Who a guild ($1) passes to when member $2 goes: the longest standing one, those about to delete their account last. */
export const GUILD_HEIR = `select m.id from characters m join users u on u.id = m.user_id where m.state->>'guildId' = $1 and m.id <> $2
  order by u.delete_after is not null, m.created_at, m.id limit 1`;

/** Everyone whose row has to change, or has to stand still, while the character goes away. */
async function involved(id: string, name: string): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>(`
    select highest_bidder_id as id from auctions where seller_character_id = $1 and closed_at is null
    union select seller_character_id from auctions where highest_bidder_id = $1 and closed_at is null
    union select seller_character_id from trades where buyer_name = $2 and status = 'pending'
    union select s.id from mails m join characters s on s.name = m.from_name where m.to_name = $2 and m.claimed_at is null and m.spirit_stones > 0
    union select c.id from characters c join guilds g on c.state->>'guildId' = g.id::text where g.leader_character_id = $1
    union select m.character_id from parties p join party_members m on m.party_id=p.id where p.leader_character_id=$1
    union select id from characters where state->'friends' ? $2`, [id, name]);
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
  const auctions = await client.query(
    'select * from auctions where (seller_character_id=$1 or highest_bidder_id=$1) and closed_at is null order by id for update', [c.id]);
  for (const a of auctions.rows) {
    const ended = new Date(a.ends_at).getTime() <= Date.now();
    if (a.seller_character_id === c.id) {
      if (!a.highest_bidder_id) continue;
      const bidder = other(a.highest_bidder_id);
      if (ended) {
        giveItem(bidder, a.item_name);
        notify(bidder, auctionWon(a.item_name, a.current_bid));
      } else bidder.spirit_stones += a.current_bid;
    } else if (ended) {
      const seller = other(a.seller_character_id);
      seller.spirit_stones += afterTax(a.current_bid);
      notify(seller, auctionSold(a.item_name, a.current_bid));
      await client.query('update auctions set closed_at=now() where id=$1', [a.id]);
    } else {
      // The bid is withdrawn; the item stays up and returns to the seller if nobody outbids the old price.
      await client.query('update auctions set highest_bidder_id=null where id=$1', [a.id]);
    }
  }
  await client.query('update auctions set highest_bidder_id=null where highest_bidder_id=$1 and seller_character_id<>$1', [c.id]);
  await client.query('delete from auctions where seller_character_id=$1', [c.id]);

  // Offers made to this character hold the seller's item.
  const offers = await client.query("select * from trades where buyer_name=$1 and status='pending' order by id for update", [c.name]);
  for (const t of offers.rows) if (t.seller_character_id !== c.id) giveItem(other(t.seller_character_id), t.item_name);
  await client.query('delete from trades where seller_character_id=$1 or buyer_name=$2', [c.id, c.name]);
  await client.query('delete from market_listings where seller_character_id=$1', [c.id]);

  // Stones nobody claimed go back to the sender. Mail this character sent stays claimable, unsigned.
  const unclaimed = await client.query<{ from_name: string; spirit_stones: number }>(
    'select from_name, spirit_stones::int from mails where to_name=$1 and claimed_at is null and spirit_stones > 0 for update', [c.name]);
  for (const m of unclaimed.rows) {
    const sender = (await client.query('select id from characters where name=$1', [m.from_name])).rows[0];
    if (sender) other(sender.id).spirit_stones += m.spirit_stones;
  }
  await client.query('delete from mails where to_name=$1', [c.name]);
  // Mail from a blocked sender is hidden by their name, which is about to go: take the words out instead.
  const toBlockers = 'from_name=$2 and to_name in (select r.name from blocks b join characters r on r.id=b.blocker_id where b.blocked_id=$1)';
  await client.query(`delete from mails where ${toBlockers} and (spirit_stones=0 or claimed_at is not null)`, [c.id, c.name]);
  await client.query(`update mails set body='' where ${toBlockers}`, [c.id, c.name]);
  await client.query('update mails set from_name=$2 where from_name=$1', [c.name, DELETED_NAME]);

  // Reports and the admin log keep names to stay readable, and admins sanction by name. The name is free
  // again after this, so mark the copies: no character can be named that, and nobody new gets punished.
  for (const [table, name, id] of [['reports', 'target_name', 'target_id'], ['reports', 'reporter_name', 'reporter_id'],
    ['moderation_log', 'target_name', 'target_character_id']]) {
    await client.query(`update ${table} set ${name} = ${name} || ' (đã xóa)' where ${id}=$1`, [c.id]);
  }

  // A guild passes to its longest standing member, and closes when there is none.
  const guilds = await client.query('select id from guilds where leader_character_id=$1 order by id for update', [c.id]);
  for (const { id } of guilds.rows) {
    const heir = (await client.query(GUILD_HEIR, [id, c.id])).rows[0];
    // other(): one who joined after the rows were locked could be halfway out of the guild again.
    if (heir) await client.query('update guilds set leader_character_id=$2 where id=$1', [id, other(heir.id).id]);
    else await client.query('delete from guilds where id=$1', [id]);
  }

  // Applications and invitations for the deleted character cascade. A successor starts with no outgoing invitations.
  const parties = await client.query(
    `select id,leader_character_id from parties where leader_character_id=$1 or id in (select party_id from party_members where character_id=$1)
     order by id for update`, [c.id]);
  await client.query('delete from party_members where character_id=$1', [c.id]);
  for (const { id, leader_character_id } of parties.rows) {
    if (leader_character_id !== c.id) continue;
    await client.query('delete from party_invites where party_id=$1', [id]);
    const next = (await client.query('select character_id from party_members where party_id=$1 order by character_id limit 1', [id])).rows[0];
    if (next) await client.query('update parties set leader_character_id=$2 where id=$1', [id, other(next.character_id).id]);
    else await client.query('delete from parties where id=$1', [id]);
  }

  for (const friend of chars.values()) friend.state.friends = friend.state.friends.filter((saved: string) => saved !== c.name);
}

/** Deletes one account whose waiting time is over. Returns false when it is not due (or was cancelled). */
export async function purgeAccount(userId: string): Promise<boolean> {
  const c = (await pool.query('select id,name from characters where user_id=$1', [userId])).rows[0];
  if (!c) {
    return tx(async (client) => {
      if (!(await client.query(DUE, [userId])).rows[0]) return false;
      // A character made a moment ago needs the settling below, on the next call.
      if ((await client.query('select 1 from characters where user_id=$1', [userId])).rows[0]) return false;
      await client.query('delete from users where id=$1', [userId]);
      return true;
    });
  }
  let listeners: string[] = [];
  const gone = await withNotices(await involved(c.id, c.name), async (chars, client, notify) => {
    if (!(await client.query(DUE, [userId])).rows[0]) return false;
    await settle(chars.get(c.id)!, chars, client, notify);
    listeners = (await client.query<{ id: string }>(
      `select case when sender_id=$1 then receiver_id else sender_id end as id from friendships
       where accepted and $1 in (sender_id, receiver_id)
       union select blocker_id from blocks where blocked_id=$1`, [c.id])).rows.map(r => r.id);
    await client.query('delete from damage_checkpoints where character_id=$1', [c.id]);
    await client.query('delete from users where id=$1', [userId]); // takes the character and friendships with it
    return true;
  });
  if (!gone) return false;
  // Behind the same lock as joining, so a join that read the character before the commit has registered by now.
  await withCharacterLock(c.id, async () => onlineCharacters.get(c.id)?.remove());
  // A hit may have committed between the purge and removing the live session.
  await pool.query('delete from damage_checkpoints where character_id=$1', [c.id]);
  for (const id of listeners) await onlineCharacters.get(id)?.reload(); // their friend or block list still has the name
  return true;
}

export async function purgeDueAccounts(): Promise<void> {
  const { rows } = await pool.query<{ id: string }>('select id from users where delete_after <= now() order by delete_after limit 100');
  for (const { id } of rows) await purgeAccount(id).catch((e) => console.error('[account] deletion failed, will retry:', id, e));
}

export function startAccountSweep() {
  const sweep = () => purgeDueAccounts().catch((e) => console.error('[account] sweep failed:', e));
  void sweep();
  setInterval(sweep, SWEEP_MS).unref();
}
