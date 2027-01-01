// pnpm run build:server && node test/cluster-ops.ts
// Docker-only drill. Never connect to the developer's databases or read deployment env files.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { backup, config, restore } from '../scripts/backup.ts';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vhvd-cluster-'));
const password = randomUUID();
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8', timeout: 60000 }).trim();
const servers = new Set<ReturnType<typeof spawn>>();
const container = docker('run', '--rm', '-d', '-p', '127.0.0.1::5432', '-e', 'POSTGRES_PASSWORD=' + password,
  '-v', temp + ':' + temp, 'postgres:17-alpine');
const sql = (database: string, query: string) => docker('exec', container, 'psql', '-U', 'postgres', '-d', database, '-Atqc', query);

async function start(id: string, url: string, failure?: RegExp) {
  const port = await new Promise<number>(resolve => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
  const child = spawn(process.execPath, ['dist-server/index.js'], { env: {
    DATABASE_URL: url, CLUSTER_ID: id, APP_URL: 'https://' + id + '.example.test', AUTH_SECRET: randomUUID(),
    PORT: String(port), DEMO_ENABLED: 'false', NODE_ENV: 'production',
  } });
  servers.add(child);
  let output = '';
  child.stderr.on('data', chunk => output += chunk);
  child.stdout.on('data', chunk => output += chunk);
  const stopped = new Promise<number | null>(resolve => child.once('close', code => { servers.delete(child); resolve(code); }));
  for (let i = 0; i < 300 && servers.has(child) && !output.includes('Colyseus server:'); i++) await sleep(50);
  if (failure) {
    assert.equal(child.exitCode, 1, output);
    assert.match(output, failure);
  } else assert.match(output, /Colyseus server:/);
  return {
    stopped, output: () => output,
    guest: async () => {
      const response = await fetch('http://127.0.0.1:' + port + '/api/auth/guest', { method: 'POST', signal: AbortSignal.timeout(5000) });
      assert.ok(response.ok, output);
    },
  };
}

try {
  const host = docker('port', container, '5432/tcp');
  assert.match(host, /^127\.0\.0\.1:\d+$/);
  for (let i = 0; i < 60; i++) {
    if (docker('exec', container, 'sh', '-c', 'pg_isready -q -h 127.0.0.1 && echo ready || true')) break;
    await sleep(500);
  }
  fs.copyFileSync('db/cluster-init.sql', path.join(temp, 'init.sql'));
  fs.copyFileSync('docker-compose.cluster.yml', path.join(temp, 'compose.yml'));
  const env = (id: string, address: string) => ({
    CLUSTER_ID: id, DATABASE_URL: 'postgres://cuutieu_' + id + ':' + password + '@' + address + '/cuutieu_' + id,
    BACKUP_DIR: temp, BACKUP_REMOTE: path.join(temp, 'remote'),
  });
  for (const id of ['s1', 's2']) {
    fs.writeFileSync(path.join(temp, '.env.backup.' + id), '');
    const compose = JSON.parse(execFileSync('docker', ['compose', '--profile', 'backup', 'config', '--format', 'json'], {
      cwd: temp, encoding: 'utf8', env: {
        PATH: process.env.PATH, HOME: process.env.HOME, CLUSTER_ID: id, GAME_PORT: id === 's1' ? '2567' : '2569',
        POSTGRES_PASSWORD: randomUUID(), GAME_DB_PASSWORD: password, AUTH_SECRET: randomUUID(),
        METRICS_TOKEN: randomUUID(), APP_URL: 'https://' + id + '.example.test',
      },
    }));
    assert.equal(compose.name, 'van-hon-' + id);
    assert.equal(compose.services.postgres.ports, undefined);
    for (const volume of ['pgdata', 'backups']) assert.equal(compose.volumes[volume].name, compose.name + '_' + volume);
    for (const service of ['server', 'backup']) {
      assert.equal(compose.services[service].environment.DATABASE_URL, env(id, 'postgres:5432').DATABASE_URL);
      assert.equal(compose.services[service].environment.CLUSTER_ID, id);
    }
    docker('exec', '-e', 'CLUSTER_ID=' + id, '-e', 'GAME_DB_PASSWORD=' + password, container, 'psql', '-U', 'postgres', '-f', path.join(temp, 'init.sql'));
    fs.mkdirSync(path.join(temp, 'remote', id), { recursive: true });
  }
  const first = env('s1', host).DATABASE_URL, second = env('s2', host).DATABASE_URL;
  const mismatch = /identity mismatch/;
  await start('s1', second, mismatch);
  await start('s1', first.replace('cuutieu_s1:', 'postgres:'), mismatch);
  sql('cuutieu_s1', "update cluster_identity set cluster_id='s2'");
  await start('s1', first, mismatch);
  assert.equal(sql('cuutieu_s1', "select to_regclass('public.users')"), '');
  sql('cuutieu_s1', "update cluster_identity set cluster_id='s1'");
  const s1 = await start('s1', first);
  const s2 = await start('s2', second);
  await start('s2', second, /Cluster already running/);
  await s2.guest();
  console.log('PASS compose, initialization, identity, pre-schema rejection and exclusive lock');

  // Use the matching client tools inside the container and a local stand-in for remote storage.
  for (const tool of ['psql', 'pg_dump', 'pg_restore']) {
    fs.writeFileSync(path.join(temp, tool), '#!/bin/sh\nexec docker exec ' + container + ' ' + tool + ' "$@"\n', { mode: 0o755 });
  }
  fs.writeFileSync(path.join(temp, 'rclone'), '#!/bin/sh\ncase "$1" in copyto) cp "$2" "$3";; lsf) ls "$3";; esac\n', { mode: 0o755 });
  process.env.PATH = temp + path.delimiter + process.env.PATH;
  const a = config(env('s1', 'localhost')), b = config(env('s2', 'localhost'));
  await assert.rejects(backup({ ...a, databaseUrl: b.databaseUrl }), /identity mismatch/);
  const now = new Date();
  const name = await backup(a, now);
  assert.equal(await backup(b, now), name);
  for (const cfg of [a, b]) {
    assert.ok(fs.existsSync(path.join(cfg.dir, name)));
    assert.ok(fs.existsSync(path.join(cfg.remote, name)));
  }
  fs.unlinkSync(path.join(b.dir, name));
  sql('postgres', 'alter role cuutieu_s2 createdb');
  try {
    const [counts] = await Promise.all([restore(b, name, 'cuutieu_s2_trial'), s1.guest()]);
    assert.equal(counts, 'users=1 characters=0 spirit_stones=0');
    assert.equal(sql('cuutieu_s2_trial', 'select cluster_id from cluster_identity'), 's2');
    assert.equal(sql('cuutieu_s1', 'select count(*) from users'), '1');
    await assert.rejects(restore(b, name, 'cuutieu_s2_trial'), /already exists/);
  } finally { sql('postgres', 'alter role cuutieu_s2 nocreatedb'); }
  console.log('PASS separate local and remote paths, S2 remote restore and concurrent S1 write');
  assert.equal(sql('cuutieu_s2', "select pg_terminate_backend(pid) from pg_locks where locktype='advisory' and database=(select oid from pg_database where datname=current_database())"), 't');
  for (let i = 0; i < 100 && !s2.output().includes('lost database lock'); i++) await sleep(50);
  assert.match(s2.output(), /lost database lock/);
  assert.equal(await s2.stopped, 1);
  await s1.guest();
  console.log('PASS S2 exits on lock loss and S1 still accepts writes');
} finally {
  for (const server of servers) server.kill('SIGKILL');
  docker('stop', '-t', '2', container);
  fs.rmSync(temp, { recursive: true, force: true });
}
