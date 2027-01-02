import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { after, test } from 'node:test';
import { promisify } from 'node:util';
import { boot } from './helpers.ts';

const { pool, player, close } = await boot();
after(close);
const { qb, run } = await import('../dist-server/query.js'); // after boot(), which names the database
const { tx } = await import('../dist-server/character.js');

const priced = (item_name: string) => qb.selectFrom('market_prices').selectAll().where('item_name', '=', item_name);

test('a query runs inside the open transaction: unseen from outside, and gone after a rollback', async () => {
  const add = qb.insertInto('market_prices').values({ item_name: 'rolled back', prices: [1, 2] });
  await assert.rejects(tx(async (client) => {
    await run(client, add);
    assert.equal((await run(client, priced('rolled back'))).length, 1);
    assert.equal((await run(pool, priced('rolled back'))).length, 0);
    throw new Error('stop');
  }), /stop/);
  assert.deepEqual(await run(pool, priced('rolled back')), []);
  await tx((client) => run(client, add));
  assert.deepEqual(await run(pool, priced('rolled back')), [{ item_name: 'rolled back', prices: [1, 2] }]);
});

test('a query cannot be sent without naming its connection', async () => {
  // Kysely's own dummy driver would answer with no rows, which looks like an empty table.
  await assert.rejects(priced('x').execute(), /run\(client, query\)/);
  await assert.rejects(qb.transaction().execute(async () => {}), /run\(client, query\)/);
});

test('bigint columns and counts are numbers, in the types and in the rows', async () => {
  const { name } = await player({ spirit_stones: 1234 });
  const [row] = await run(pool, qb.selectFrom('characters').select('spirit_stones').where('name', '=', name));
  const stones: number = row.spirit_stones;
  assert.equal(stones, 1234);
  const [{ count }] = await run(pool, qb.selectFrom('characters').select(eb => eb.fn.countAll<number>().as('count')));
  assert.equal(count, 1);
});

test('a misspelled table or column does not compile', () => {
  // Checked by `pnpm run typecheck`, which fails when one of these lines stops being an error.
  // @ts-expect-error no such table
  qb.selectFrom('market_price');
  // @ts-expect-error no such column
  qb.selectFrom('market_prices').select('price');
});

test('src/server/db-types.ts matches db/schema.sql', async () => {
  await promisify(execFile)(process.execPath, ['scripts/db-types.ts', '--verify'])
    .catch((e) => assert.fail(`Run pnpm run db:types and commit the result.\n${e.stdout}${e.stderr}`));
});

test('new rows of the trading and mail tables get time-ordered ids, accounts and groups keep random ones', async () => {
  const { rows } = await pool.query(`select table_name, column_default from information_schema.columns
    where table_schema = 'public' and column_name = 'id' and data_type = 'uuid' order by table_name`);
  const made = (fn: string) => (rows as { table_name: string; column_default: string }[]).filter((r) => r.column_default === fn).map((r) => r.table_name);
  assert.deepEqual(made('uuidv7()'), ['auctions', 'mails', 'market_listings', 'reports', 'trades']);
  // A time-ordered id would tell everyone when the account or the group was created.
  assert.deepEqual(made('gen_random_uuid()'), ['characters', 'guilds', 'parties', 'users']);
  const mail = () => run(pool, qb.insertInto('mails').values({ from_name: 'a', to_name: 'b', body: '' }).returning('id'));
  const ids = [(await mail())[0].id, (await mail())[0].id];
  assert.deepEqual(ids, [...ids].sort());
});
