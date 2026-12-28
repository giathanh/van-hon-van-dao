// Records of the trial tower: one row per character and season, holding the highest floor cleared in it.
import { Router } from 'express';
import { authMiddleware } from './auth.js';
import { GameError, lockCharacters, myCharacterId, periodStamps, tx, withMyCharacter } from './character.js';
import { pool } from './db.js';
import { FASHION } from './fashion-rules.js';
import { TOWER_PRIZE_ITEM, TOWER_PRIZE_RANKS, seasonName, seasonOf, towerTitle } from './tower-rules.js';

const currentSeason = () => seasonOf(periodStamps().daily);
const floorRewards = (best: number) => Object.entries(FASHION).filter(([, item]) => item.floor && item.floor <= best);

export async function towerBest(characterId: string): Promise<number> {
  const { rows } = await pool.query('select coalesce(max(floor),0) best from tower_records where character_id=$1', [characterId]);
  return Number(rows[0].best);
}

/** Writes a cleared floor and hands out what it unlocks. Call under the character lock. */
export function recordFloor(characterId: string, floor: number): Promise<{ record: boolean; rewards: string[] }> {
  return tx(async (client) => {
    const c = (await lockCharacters(client, [characterId])).get(characterId)!;
    const before = Number((await client.query('select coalesce(max(floor),0) best from tower_records where character_id=$1', [characterId])).rows[0].best);
    await client.query(
      `insert into tower_records(character_id,season,floor) values ($1,$2,$3)
       on conflict (character_id,season) do update set floor=excluded.floor, reached_at=now() where tower_records.floor < excluded.floor`,
      [characterId, currentSeason(), floor]);
    const rewards = floorRewards(Math.max(before, floor)).filter(([id]) => !c.state.fashion.owned.includes(id));
    if (rewards.length) {
      c.state.fashion.owned.push(...rewards.map(([id]) => id));
      await client.query('update characters set state=$2,updated_at=now() where id=$1', [characterId, JSON.stringify(c.state)]);
    }
    return { record: floor > before, rewards: rewards.map(([, item]) => item.name) };
  });
}

/** Highest floor first; on the same floor whoever got there first. */
const PLACES = `select season, character_id, floor, rank() over (partition by season order by floor desc, reached_at) as place from tower_records`;

/** Seasons that are over and in which this character finished among the prize places. */
async function prizeSeasons(characterId: string): Promise<string[]> {
  const { rows } = await pool.query<{ season: string }>(
    `select season from (${PLACES}) p where character_id=$1 and season < $2 and place <= $3 order by season`,
    [characterId, currentSeason(), TOWER_PRIZE_RANKS]);
  return rows.map(r => r.season);
}

async function board(season?: string) {
  const { rows } = await pool.query<{ name: string; floor: number; best: number }>(
    `with best as (select distinct on (character_id) character_id, floor, reached_at from tower_records
        where $1::text is null or season=$1 order by character_id, floor desc, reached_at)
     select c.name, b.floor, (select max(floor) from tower_records t where t.character_id=b.character_id) as best
     from best b join characters c on c.id=b.character_id order by b.floor desc, b.reached_at limit 10`, [season ?? null]);
  return rows.map(r => ({ name: r.name, floor: r.floor, title: towerTitle(Number(r.best)) }));
}

export const towerRouter: Router = Router();
towerRouter.use(authMiddleware);
// Read only: no flush and no reload, see withCharacters().
towerRouter.get('/', async (req, res) => {
  const id = await myCharacterId((req as any).userId), season = currentSeason();
  const [best, mine, won, all, monthly] = await Promise.all([
    towerBest(id),
    pool.query('select floor from tower_records where character_id=$1 and season=$2', [id, season]),
    prizeSeasons(id),
    board(),
    board(season),
  ]);
  res.json({
    best, title: towerTitle(best), season, seasonName: seasonName(season), seasonBest: mine.rows[0]?.floor ?? 0,
    won: won.map(seasonName), boards: { all, season: monthly },
  });
});
towerRouter.post('/claim', async (req, res) => {
  const id = await myCharacterId((req as any).userId), won = await prizeSeasons(id);
  if (!won.length) throw new GameError(`Chưa lọt ${TOWER_PRIZE_RANKS} hạng đầu của mùa nào đã kết thúc`);
  res.json(await withMyCharacter(req, (c) => {
    if (c.state.fashion.owned.includes(TOWER_PRIZE_ITEM)) throw new GameError('Đã nhận thưởng mùa');
    c.state.fashion.owned.push(TOWER_PRIZE_ITEM);
    return { received: FASHION[TOWER_PRIZE_ITEM].name };
  }));
});
