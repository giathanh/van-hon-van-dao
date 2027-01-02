// Type-checked SQL: `qb` only builds a query, `run` sends it through the connection it is given.
import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler, type Compilable, type DatabaseConnection } from 'kysely';
import type { PoolClient } from 'pg';
import type { DB } from './db-types.js';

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

/** Runs the query and returns its rows. Inside tx() or withCharacters() pass their client, never the pool. */
export async function run<Row>(db: Queryable, query: Compilable<Row>): Promise<Row[]> {
  const { sql, parameters } = query.compile();
  return (await db.query(sql, [...parameters])).rows;
}
