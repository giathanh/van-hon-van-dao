import { GameError, onlineCharacters, withCharacters } from './character.js';
import { pool } from './db.js';
import { first, qb, run } from './query.js';

/** The party of a character, as a query of its own or inside another one. */
export const partyOf = (characterId: string) => qb.selectFrom('party_members').select('party_id').where('character_id', '=', characterId);
export const partyMembers = (partyId: string) => qb.selectFrom('party_members').select('character_id').where('party_id', '=', partyId);
/** With .forUpdate() it locks the party, after the characters. */
export const partyLeader = (partyId: string) => qb.selectFrom('parties').select('leader_character_id').where('id', '=', partyId);

/** Lock potential successors before the party. Retry if a new successor joined in the meantime. */
export async function leaveParty(me: string, expected?: string) {
  const id = expected ?? (await first(pool, partyOf(me)))?.party_id;
  if (!id) throw new GameError('Bạn không ở trong tổ đội');
  for (;;) {
    const rows = await run(pool, partyMembers(id));
    if (!rows.some(row => row.character_id === me)) return;
    const done = await withCharacters(rows.map(row => row.character_id), async (chars, client) => {
      if (expected && onlineCharacters.has(me)) return true;
      const party = await first(client, partyLeader(id).forUpdate());
      if (!party) return true;
      if (party.leader_character_id === me) {
        const next = await first(client, partyMembers(id).where('character_id', '<>', me).orderBy('character_id').limit(1));
        if (!next) {
          await run(client, qb.deleteFrom('parties').where('id', '=', id));
          return true;
        }
        if (!chars.has(next.character_id)) return false;
        await run(client, qb.deleteFrom('party_invites').where('party_id', '=', id));
        await run(client, qb.updateTable('parties').set({ leader_character_id: next.character_id }).where('id', '=', id));
      }
      await run(client, qb.deleteFrom('party_members').where('party_id', '=', id).where('character_id', '=', me));
      return true;
    });
    if (done) break;
  }
  await onlineCharacters.get(me)?.reload();
}
