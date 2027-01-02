// Type-checked SQL: `qb` only builds a query, `run` sends it through the connection it is given.
import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler, sql, type ColumnType, type CompiledQuery, type DatabaseConnection, type QueryExecutorProvider } from 'kysely';
import type { PoolClient } from 'pg';
import type { Characters, DB as Tables } from './db-types.js';

/** The generated tables, except that a character's state is free-form (see withDefaults) and has to be written as JSON text. */
export type DB = Omit<Tables, 'characters'> & {
  characters: Omit<Characters, 'state'> & { state: ColumnType<any, string | undefined, string> };
};

/** The pool, or the client of an open transaction. */
export type Queryable = Pick<PoolClient, 'query'>;

/** Kysely must never pick a connection itself: it would work outside tx() and its row locks. */
class NoConnection extends DummyDriver {
  override acquireConnection(): Promise<DatabaseConnection> {
    return Promise.reject(new Error('Send the query with run(client, query), not with execute() or transaction()'));
  }
}

export const qb = new Kysely<DB>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new NoConnection(),
    createIntrospector: (db) => new PostgresIntrospector(db),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

/** A query of `qb`, or sql`...` with the type of its rows for what the builder cannot say clearly. */
export type Query<Row> = { compile(executor: QueryExecutorProvider): CompiledQuery<Row> };
const send = <Row>(db: Queryable, query: Query<Row>) => {
  const { sql: text, parameters } = query.compile(qb);
  return db.query(text, [...parameters]);
};

/** Runs the query and returns its rows. Inside tx() or withCharacters() pass their client, never the pool. */
export const run = async <Row>(db: Queryable, query: Query<Row>): Promise<Row[]> => (await send(db, query)).rows;
/** The first row, if there is one. */
export const first = async <Row>(db: Queryable, query: Query<Row>): Promise<Row | undefined> => (await send(db, query)).rows[0];
/** How many rows an insert, update or delete touched. */
export const changed = async (db: Queryable, query: Query<unknown>): Promise<number> => (await send(db, query)).rowCount ?? 0;

/** The database's own clock, the same for every statement of a transaction. */
export const now = sql<Date>`now()`;
/** The guild in the state of the character row called `alias`. Written like this so that idx_characters_guild serves it. */
export const guildIdOf = (alias: string) => sql<string | null>`${sql.ref(alias + '.state')}->>'guildId'`;
