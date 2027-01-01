// Daily PostgreSQL backup (issue #239). Runs in the `backup` compose service; see DEPLOY.md.
//   node backup.ts                 wait and back up every day
//   node backup.ts once            back up now
//   node backup.ts list            dumps kept locally and on the remote
//   node backup.ts restore <dump> <new database>   restore into a database that does not exist yet
//   node backup.ts health          exit 1 when the last good backup is older than 26 hours
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DUMP = /^cuutieu-\d{8}T\d{6}Z\.dump$/;

export interface Config {
  cluster?: string;
  databaseUrl: string;
  dir: string;
  /** rclone destination such as `r2:my-bucket/cuutieu`. A backup that stays on the game server is not one. */
  remote: string;
  webhook: string;
  /** Dumps kept, locally and on the remote. Counted, not aged: when backups stop, the old ones stay. */
  keep: number;
  /** Hour of the day in Vietnam time. */
  hour: number;
  /** Milliseconds a tool may run before it is killed and the backup counts as failed. */
  timeout: number;
}

export function config(env: NodeJS.ProcessEnv = process.env): Config {
  const whole = (v: string | undefined, fallback: number, min: number, max: number) => {
    const n = v ? Number(v) : fallback;
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`expected a whole number from ${min} to ${max}, got "${v}"`);
    return n;
  };
  const cluster = env.CLUSTER_ID;
  if (cluster && !/^s[12]$/.test(cluster)) throw new Error('Invalid CLUSTER_ID');
  const remote = env.BACKUP_REMOTE || '';
  return {
    ...(cluster ? { cluster } : {}),
    databaseUrl: env.DATABASE_URL || '',
    dir: path.join(env.BACKUP_DIR || '/backups', cluster || ''),
    remote: cluster && remote ? remotePath(remote, cluster) : remote,
    webhook: env.BACKUP_ALERT_WEBHOOK || '',
    keep: whole(env.BACKUP_KEEP, 14, 1, 1000),
    hour: whole(env.BACKUP_HOUR, 3, 0, 23),
    timeout: whole(env.BACKUP_TIMEOUT_MINUTES, 30, 1, 1440) * MINUTE,
  };
}

/** Runs a tool with a time limit: a hung command has to end as a failed backup, not as silence. */
async function tool(cfg: Config, command: string, args: string[]) {
  try {
    return await run(command, args, { timeout: cfg.timeout, killSignal: 'SIGKILL' });
  } catch (e) {
    if ((e as { killed?: boolean }).killed) throw new Error(`${command} did not finish within ${Math.ceil(cfg.timeout / 1000)} seconds`);
    throw e;
  }
}

/** Error text without the password of a connection string: it goes to the log and to the webhook. */
const redact = (s: string) => s.replace(/(postgres(?:ql)?:\/\/[^:/@\s]*):[^@\s]*@/g, '$1:***@');

export async function alert(cfg: Config, message: string) {
  console.error('[backup]', message);
  if (!cfg.webhook) return;
  try {
    // Discord reads `content`, Slack reads `text`.
    const body = `[Vạn Hồn Vấn Đạo] ${message}`.slice(0, 1900);
    const r = await fetch(cfg.webhook, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: body, text: body }), signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) console.error('[backup] alert webhook answered', r.status);
  } catch (e) { console.error('[backup] alert webhook failed:', (e as Error).message); }
}

/** Names of the dumps beyond the newest `keep`. Other files are never touched. */
export const expired = (names: string[], keep: number) => names.filter((n) => DUMP.test(n)).sort().reverse().slice(keep);

const localDumps = (cfg: Config) => fs.readdirSync(cfg.dir).filter((n) => DUMP.test(n)).sort();
const remoteDumps = async (cfg: Config) => (await tool(cfg, 'rclone', ['lsf', '--files-only', cfg.remote])).stdout.split('\n').filter((n) => DUMP.test(n)).sort();
/** `box:` is the home folder of the remote and `box:/` its root, so no slash is added after a colon. */
export const remotePath = (remote: string, name: string) => remote + (/[:/]$/.test(remote) ? '' : '/') + name;
const stamp = (cfg: Config) => path.join(cfg.dir, 'last-success');
/** Names the newest dump that has not reached the remote yet. */
const marker = (cfg: Config) => path.join(cfg.dir, 'pending');
const takenAt = (name: string) => Date.parse(name.replace(/^cuutieu-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\.dump$/, '$1-$2-$3T$4:$5:$6Z'));

export function lastSuccess(cfg: Config): number {
  try { return Date.parse(fs.readFileSync(stamp(cfg), 'utf8')) || 0; } catch { return 0; }
}

function pending(cfg: Config) {
  try {
    const name = fs.readFileSync(marker(cfg), 'utf8');
    return DUMP.test(name) && fs.existsSync(path.join(cfg.dir, name)) ? name : '';
  } catch { return ''; }
}

/** The latest scheduled time at or before `now`. */
function slot(now: number, hour: number) {
  const offset = 7 * HOUR; // Vietnam has no daylight saving
  const day = 24 * HOUR;
  const today = Math.floor((now + offset) / day) * day + hour * HOUR - offset;
  return today > now ? today - day : today;
}

/** Due when there is no good backup since today's (or yesterday's) scheduled hour. */
export const due = (last: number, now: number, hour: number) => last < slot(now, hour);

let partial = ''; // the file pg_dump is writing, removed if the process is stopped

async function verifyCluster(cfg: Config, url: string, database: string) {
  if (!cfg.cluster) return;
  const result = await tool(cfg, 'psql', ['-X', '--dbname', url, '--tuples-only', '--no-align', '--set=ON_ERROR_STOP=1', '--command',
    'select current_database(), current_user, cluster_id from public.cluster_identity']);
  if (result.stdout.trim() !== [database, 'cuutieu_' + cfg.cluster, cfg.cluster].join('|')) throw new Error('Cluster identity mismatch');
}

/** Left by a dump cut off without a chance to clean up. Younger ones may belong to a run that is still going. */
function dropStaleParts(cfg: Config) {
  for (const name of fs.readdirSync(cfg.dir)) {
    if (!name.endsWith('.dump.part')) continue;
    const file = path.join(cfg.dir, name);
    const info = fs.statSync(file, { throwIfNoEntry: false });
    if (info && Date.now() - info.mtimeMs > 2 * cfg.timeout) fs.rmSync(file, { force: true });
  }
}

async function dump(cfg: Config, now: Date) {
  const name = `cuutieu-${now.toISOString().replace(/[-:]|\.\d+/g, '')}.dump`;
  const file = path.join(cfg.dir, name);
  partial = file + '.part';
  try {
    await tool(cfg, 'pg_dump', ['--format=custom', '--file', partial, cfg.databaseUrl]);
    await tool(cfg, 'pg_restore', ['--list', partial]); // a truncated dump fails here
    fs.renameSync(partial, file);
  } finally {
    fs.rmSync(partial, { force: true });
    partial = '';
  }
  fs.writeFileSync(marker(cfg), name);
  return name;
}

/**
 * A retry sends the dump that is still waiting instead of making another one: a new dump every hour would push
 * the older days out of the kept ones while the remote is down.
 */
export async function backup(cfg: Config, now = new Date(), retry = false) {
  if (!cfg.databaseUrl) throw new Error('DATABASE_URL is not set');
  fs.mkdirSync(cfg.dir, { recursive: true });
  await verifyCluster(cfg, cfg.databaseUrl, 'cuutieu_' + cfg.cluster);
  dropStaleParts(cfg);
  const waiting = retry ? pending(cfg) : '';
  const name = waiting && takenAt(waiting) >= slot(now.getTime(), cfg.hour) ? waiting : await dump(cfg, now);
  for (const old of expired(localDumps(cfg), cfg.keep)) fs.rmSync(path.join(cfg.dir, old));
  if (!cfg.remote) throw new Error(`${name} is only on this server: BACKUP_REMOTE is not set`);
  await tool(cfg, 'rclone', ['copyto', path.join(cfg.dir, name), remotePath(cfg.remote, name)]);
  for (const old of expired(await remoteDumps(cfg), cfg.keep)) await tool(cfg, 'rclone', ['deletefile', remotePath(cfg.remote, old)]);
  fs.writeFileSync(stamp(cfg), new Date(takenAt(name)).toISOString());
  fs.rmSync(marker(cfg), { force: true });
  return name;
}

/** One backup that never throws: a failure is reported to the webhook. */
export async function attempt(cfg: Config, retry = false) {
  try {
    console.log('[backup] saved', await backup(cfg, new Date(), retry));
    return true;
  } catch (e) {
    await alert(cfg, redact(`Sao lưu thất bại: ${(e as { stderr?: string }).stderr?.trim() || (e as Error).message}`));
    return false;
  }
}

/** Restores into a new database next to the one in DATABASE_URL. It refuses an existing name, so live data is never overwritten. */
export async function restore(cfg: Config, name: string, database: string) {
  if (!DUMP.test(name)) throw new Error(`not a dump name: ${name}`);
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(database)) throw new Error('the database name may use a-z, 0-9 and _ only');
  if (cfg.cluster && !database.startsWith('cuutieu_' + cfg.cluster + '_')) throw new Error('Expected restore target within this cluster');
  await verifyCluster(cfg, cfg.databaseUrl, 'cuutieu_' + cfg.cluster);
  fs.mkdirSync(cfg.dir, { recursive: true });
  const file = path.join(cfg.dir, name);
  if (!fs.existsSync(file)) await tool(cfg, 'rclone', ['copyto', remotePath(cfg.remote, name), file]);
  await tool(cfg, 'psql', ['--dbname', cfg.databaseUrl, '--set=ON_ERROR_STOP=1', '--command', `create database ${database}`]);
  const target = new URL(cfg.databaseUrl);
  target.pathname = '/' + database;
  await tool(cfg, 'pg_restore', ['--exit-on-error', '--no-owner', '--dbname', target.href, file]);
  await verifyCluster(cfg, target.href, database);
  const counts = await tool(cfg, 'psql', ['--dbname', target.href, '--tuples-only', '--no-align', '--command',
    "select 'users=' || (select count(*) from users) || ' characters=' || (select count(*) from characters) || ' spirit_stones=' || (select coalesce(sum(spirit_stones), 0) from characters)"]);
  return counts.stdout.trim();
}

async function main([command = 'daemon', ...args]: string[]) {
  const cfg = config();
  // Node as PID 1 of a container ignores these signals unless it handles them.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      if (partial) fs.rmSync(partial, { force: true });
      process.exit(command === 'daemon' ? 0 : 1);
    });
  }
  if (command === 'health') {
    process.exitCode = Date.now() - lastSuccess(cfg) < 26 * HOUR ? 0 : 1;
  } else if (command === 'once') {
    process.exitCode = await attempt(cfg) ? 0 : 1;
  } else if (command === 'list') {
    console.log('local:', localDumps(cfg));
    if (cfg.remote) console.log('remote:', await remoteDumps(cfg));
  } else if (command === 'restore' && args.length === 2) {
    console.log('[backup] restored:', await restore(cfg, args[0], args[1]));
  } else if (command === 'daemon') {
    console.log(`[backup] every day at ${cfg.hour}:00 (Vietnam), keeping ${cfg.keep}`);
    let retryAt = 0;
    const tick = async () => {
      if (Date.now() >= retryAt && due(lastSuccess(cfg), Date.now(), cfg.hour) && !await attempt(cfg, true)) retryAt = Date.now() + HOUR;
      setTimeout(tick, 60_000);
    };
    await tick();
  } else {
    console.error('usage: node backup.ts [once|list|health|restore <dump> <new database>]');
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2)).catch((e) => { console.error('[backup]', redact(e.stderr || e.message)); process.exitCode = 1; });
}
