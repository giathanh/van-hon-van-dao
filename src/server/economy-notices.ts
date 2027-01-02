import type { Client } from '@colyseus/core';
import { sql } from 'kysely';
import type { PoolClient } from 'pg';
import { afterTax, onlineCharacters, withCharacters, type Character } from './character.js';
import { pool } from './db.js';
import { qb, run } from './query.js';

export type Notify = (recipient: Character, text: string) => void;
export const auctionWon = (item: string, price: number) => `Bạn đã thắng đấu giá ${item} với giá ${price} Linh Thạch.`;
export const auctionSold = (item: string, price: number) => `Đã bán ${item} qua đấu giá, nhận ${afterTax(price)} Linh Thạch sau thuế.`;

/** Keep each notice in the same transaction as the transfer. Wake live recipients only after commit. */
export async function withNotices<T>(ids: string[], fn: (chars: Map<string, Character>, client: PoolClient, notify: Notify) => Promise<T>) {
  const notices: { id: string; text: string }[] = [];
  const result = await withCharacters(ids, async (chars, client) => {
    const out = await fn(chars, client, (recipient, text) => notices.push({ id: recipient.id, text }));
    for (const { id, text } of notices) {
      await run(client, qb.insertInto('economy_notices').values({ character_id: id, text }));
    }
    return out;
  });
  for (const id of new Set(notices.map(n => n.id))) {
    const client = onlineCharacters.get(id)?.chatClient();
    if (client) inboxes.get(client)?.send();
  }
  return result;
}

// Each connection has at most one outstanding batch. A new connection replays anything not yet acknowledged.
const inboxes = new WeakMap<Client, { send(): void; ack(ids: unknown): void }>();

export function openInbox(client: Client, characterId: string) {
  let pending: string[] | undefined;
  let busy = false, dirty = false;
  const current = () => onlineCharacters.get(characterId)?.chatClient() === client && inboxes.get(client) === inbox;

  async function send() {
    if (!current() || pending) return;
    if (busy) { dirty = true; return; }
    busy = true;
    try {
      do {
        dirty = false;
        // db.ts parses bigint as Number. Cast to text for the wire, but order by the numeric column.
        const rows = await run(pool, qb.selectFrom('economy_notices as n').select(eb => [eb.cast<string>('n.id', 'text').as('id'), 'n.text'])
          .where('n.character_id', '=', characterId).orderBy('n.id').limit(20));
        if (!current()) return;
        if (rows.length) {
          client.send('economyNotices', rows);
          pending = rows.map(row => row.id);
          return;
        }
      } while (dirty);
    } catch (error) {
      console.error('[economy] notice delivery failed:', error);
      setTimeout(send, 2000).unref();
    } finally { busy = false; }
  }

  async function ack(ids: unknown) {
    if (!pending || busy || !current() || !Array.isArray(ids) || ids.length !== pending.length || pending.some((id, i) => id !== ids[i])) return;
    busy = true;
    try {
      // The ids stay text: a bigint beyond JavaScript's precision would not survive Number().
      await run(pool, qb.deleteFrom('economy_notices').where('character_id', '=', characterId).where(sql<boolean>`id = any(${pending}::bigint[])`));
      pending = undefined;
    } catch (error) {
      console.error('[economy] notice acknowledgement failed:', error);
      setTimeout(() => ack(ids), 2000).unref();
      return;
    } finally { busy = false; }
    void send();
  }

  const inbox = { send, ack };
  inboxes.set(client, inbox);
  void send();
}

export function ackEconomyNotices(client: Client, ids: unknown) {
  inboxes.get(client)?.ack(ids);
}
