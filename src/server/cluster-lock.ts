import pg from 'pg';

/** A separate connection owns the lock until process exit, including the last shutdown writes. */
export async function lockCluster(env: NodeJS.ProcessEnv) {
  const id = env.CLUSTER_ID;
  if (!id) {
    // An omitted cluster setting must not let a second server skip the lock.
    const database = env.DATABASE_URL && new pg.Client(env.DATABASE_URL).database;
    if (database && /^cuutieu_s[12](_|$)/.test(database)) throw new Error('CLUSTER_ID required for cluster databases');
    return;
  }
  if (!/^s[12]$/.test(id) || !env.DATABASE_URL) throw new Error('Invalid CLUSTER_ID or missing DATABASE_URL');
  if (!env.APP_URL || new URL(env.APP_URL).origin !== env.APP_URL) throw new Error('APP_URL must be the cluster origin');
  if ((env.AUTH_SECRET?.length ?? 0) < 32 || env.AUTH_SECRET === env.METRICS_TOKEN) throw new Error('Set a separate cluster signing secret');
  const client = new pg.Client({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 10000, query_timeout: 10000 });
  const lost = () => {
    console.error('[cluster] lost database lock, stopping immediately');
    process.exit(1);
  };
  client.on('error', lost);
  await client.connect();
  try {
    const identity = await client.query(`select current_database() as db, current_user as role, cluster_id from public.cluster_identity`);
    const expected = 'cuutieu_' + id;
    const row = identity.rows[0];
    if (identity.rowCount !== 1 || row.db !== expected || row.role !== expected || row.cluster_id !== id) {
      throw new Error('Cluster database, role or identity mismatch');
    }
    if (!(await client.query('select pg_try_advisory_lock(21071, 500) as acquired')).rows[0].acquired) {
      throw new Error('Cluster already running');
    }
  } catch (error) {
    await client.end();
    throw error;
  }
  client.on('end', lost);
  // Detect a silent network failure without reconnecting and silently losing ownership.
  setInterval(() => { void client.query('select 1').catch(lost); }, 15000).unref();
}
