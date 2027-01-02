// Records of the trial tower: one row per character and season, holding the highest floor cleared in it.
import { Router } from 'express';
import { authMiddleware } from './auth.js';
import { GameError, lockCharacters, myCharacterId, periodStamps, tx, withMyCharacter } from './character.js';
import { pool } from './db.js';
import { first, now, qb, run, type Queryable } from './query.js';
import { FASHION } from './fashion-rules.js';
import { TOWER_PRIZE_ITEM, TOWER_PRIZE_RANKS, seasonName, seasonOf, towerTitle } from './tower-rules.js';

const currentSeason = () => seasonOf(periodStamps().daily);
const floorRewards = (best: number) => Object.entries(FASHION).filter(([, item]) => item.floor && item.floor <= best);

export async function towerBest(characterId: string, db: Queryable = pool): Promise<number> {
  const row = await first(db, qb.selectFrom('tower_records').select(eb => eb.fn.max('floor').as('best')).where('character_id', '=', characterId));
  return row?.best ?? 0;
}

/** Writes a cleared floor and hands out what it unlocks. Call under the character lock. */
export function recordFloor(characterId: string, floor: number): Promise<{ record: boolean; rewards: string[] }> {
  return tx(async (client) => {
    const c = (await lockCharacters(client, [characterId])).get(characterId)!;
    const before = await towerBest(characterId, client);
    await run(client, qb.insertInto('tower_records').values({ character_id: characterId, season: currentSeason(), floor })
      .onConflict(oc => oc.columns(['character_id', 'season']).doUpdateSet({ floor, reached_at: now }).where('tower_records.floor', '<', floor)));
    const rewards = floorRewards(Math.max(before, floor)).filter(([id]) => !c.state.fashion.owned.includes(id));
    if (rewards.length) {
      c.state.fashion.owned.push(...rewards.map(([id]) => id));
      await run(client, qb.updateTable('characters').set({ state: JSON.stringify(c.state), updated_at: now }).where('id', '=', characterId));
    }
    return { record: floor > before, rewards: rewards.map(([, item]) => item.name) };
  });
}

/** Highest floor first; on the same floor whoever got there first. */
const places = qb.selectFrom('tower_records').select(eb => ['season', 'character_id',
  eb.fn.agg<number>('rank').over(ob => ob.partitionBy('season').orderBy('floor', 'desc').orderBy('reached_at')).as('place')]);

/** Seasons that are over and in which this character finished among the prize places. */
async function prizeSeasons(characterId: string): Promise<string[]> {
  const rows = await run(pool, qb.selectFrom(places.as('p')).select('season').where('character_id', '=', characterId)
    .where('season', '<', currentSeason()).where('place', '<=', TOWER_PRIZE_RANKS).orderBy('season'));
  return rows.map(r => r.season);
}

async function board(season?: string) {
  const rows = await run(pool, qb
    .with('best', db => db.selectFrom('tower_records').distinctOn('character_id').select(['character_id', 'floor', 'reached_at'])
      .$if(season !== undefined, q => q.where('season', '=', season!))
      .orderBy('character_id').orderBy('floor', 'desc').orderBy('reached_at'))
    .selectFrom('best as b').innerJoin('characters as c', 'c.id', 'b.character_id')
    .select(eb => ['c.name', 'b.floor', eb.selectFrom('tower_records as t').whereRef('t.character_id', '=', 'b.character_id')
      .select(t => t.fn.max('t.floor').as('floor')).as('best')])
    .orderBy('b.floor', 'desc').orderBy('b.reached_at').limit(10));
  return rows.map(r => ({ name: r.name, floor: r.floor, title: towerTitle(Number(r.best)) }));
}

export const towerRouter: Router = Router();
towerRouter.use(authMiddleware);
// Read only: no flush and no reload, see withCharacters().
towerRouter.get('/', async (req, res) => {
  const id = await myCharacterId((req as any).userId), season = currentSeason();
  const [best, mine, won, all, monthly] = await Promise.all([
    towerBest(id),
    first(pool, qb.selectFrom('tower_records').select('floor').where('character_id', '=', id).where('season', '=', season)),
    prizeSeasons(id),
    board(),
    board(season),
  ]);
  res.json({
    best, title: towerTitle(best), season, seasonName: seasonName(season), seasonBest: mine?.floor ?? 0,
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
