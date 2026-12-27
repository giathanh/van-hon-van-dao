import { GameError, onlineCharacters, withCharacters } from './character.js';
import { pool } from './db.js';

export const inParty = 'select party_id from party_members where character_id=$1';

/** Lock potential successors before the party. Retry if a new successor joined in the meantime. */
export async function leaveParty(me: string, expected?: string) {
  const id = expected ?? (await pool.query(inParty, [me])).rows[0]?.party_id;
  if (!id) throw new GameError('Bạn không ở trong tổ đội');
  for (;;) {
    const { rows } = await pool.query('select character_id from party_members where party_id=$1', [id]);
    if (!rows.some(row => row.character_id === me)) return;
    const done = await withCharacters(rows.map(row => row.character_id), async (chars, client) => {
      if (expected && onlineCharacters.has(me)) return true;
      const party = (await client.query('select leader_character_id from parties where id=$1 for update', [id])).rows[0];
      if (!party) return true;
      if (party.leader_character_id === me) {
        const next = (await client.query('select character_id from party_members where party_id=$1 and character_id<>$2 order by character_id limit 1', [id, me])).rows[0];
        if (!next) {
          await client.query('delete from parties where id=$1', [id]);
          return true;
        }
        if (!chars.has(next.character_id)) return false;
        await client.query('delete from party_invites where party_id=$1', [id]);
        await client.query('update parties set leader_character_id=$2 where id=$1', [id, next.character_id]);
      }
      await client.query('delete from party_members where party_id=$1 and character_id=$2', [id, me]);
      return true;
    });
    if (done) break;
  }
  await onlineCharacters.get(me)?.reload();
}
