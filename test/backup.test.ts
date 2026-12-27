// scripts/backup.ts: schedule, pruning, alerts, and a real dump and restore. rclone is replaced by a small stand-in
// that treats the remote as a folder; the PostgreSQL round trip needs client tools at least as new as the server.
import assert from 'node:assert';
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import pg from 'pg';
import { alert, attempt, backup, config, due, expired, remotePath, restore } from '../scripts/backup.ts';

const ADMIN_URL = process.env.TEST_DATABASE_URL || 'postgres://cuutieu:cuutieu_dev@127.0.0.1:5432/cuutieu';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-test-'));
const bin = path.join(tmp, 'bin');
const remote = path.join(tmp, 'remote');
fs.mkdirSync(bin); fs.mkdirSync(remote);
fs.writeFileSync(path.join(bin, 'rclone'), `#!/bin/sh
case "$1" in copyto) cp "$2" "$3";; lsf) ls "$3";; deletefile) rm "$2";; esac
`, { mode: 0o755 });
const PATH = process.env.PATH;
process.env.PATH = bin + path.delimiter + PATH;

const sent: any[] = [];
const hook = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => body += d);
  req.on('end', () => { sent.push(JSON.parse(body)); res.end(); });
});
await new Promise<void>((r) => hook.listen(0, '127.0.0.1', r));
const webhook = `http://127.0.0.1:${(hook.address() as { port: number }).port}/`;

const admin = new pg.Client({ connectionString: ADMIN_URL });
await admin.connect();
const serverMajor = Math.floor(Number((await admin.query('show server_version_num')).rows[0].server_version_num) / 10000);
const clientMajor = () => { try { return Number(/(\d+)/.exec(execFileSync('pg_dump', ['--version'], { encoding: 'utf8' }))![1]); } catch { return 0; } };

test('backup', async (t) => {
  t.after(async () => { hook.close(); await admin.end(); process.env.PATH = PATH; fs.rmSync(tmp, { recursive: true, force: true }); });

  await t.test('runs once per day at the chosen Vietnam hour, and catches up after a gap', () => {
    const at = (s: string) => Date.parse(s + '+07:00');
    assert.ok(due(0, at('2026-12-27T01:00:00'), 3), 'never backed up');
    assert.ok(!due(at('2026-12-26T03:01:00'), at('2026-12-27T02:59:00'), 3));
    assert.ok(due(at('2026-12-26T03:01:00'), at('2026-12-27T03:00:00'), 3));
    assert.ok(!due(at('2026-12-27T03:00:30'), at('2026-12-27T23:00:00'), 3));
    assert.ok(due(at('2026-12-24T03:00:00'), at('2026-12-27T01:00:00'), 3), 'missed days');
  });

  await t.test('keeps the newest dumps and leaves other files alone', () => {
    const names = ['cuutieu-20261225T200000Z.dump', 'notes.txt', 'cuutieu-20261227T200000Z.dump', 'cuutieu-20261226T200000Z.dump'];
    assert.deepEqual(expired(names, 2), ['cuutieu-20261225T200000Z.dump']);
  });

  await t.test('a failed backup is reported without the database password and leaves no partial file', async () => {
    const dir = path.join(tmp, 'failed');
    const cfg = config({ DATABASE_URL: 'postgres://cuutieu:s3cret-pass@127.0.0.1:1/cuutieu', BACKUP_DIR: dir, BACKUP_REMOTE: remote, BACKUP_ALERT_WEBHOOK: webhook });
    assert.equal(await attempt(cfg), false);
    assert.equal(sent.length, 1);
    assert.match(sent[0].content, /Sao lưu thất bại/);
    assert.equal(sent[0].text, sent[0].content);
    assert.ok(!sent[0].content.includes('s3cret-pass'));
    assert.deepEqual(fs.readdirSync(dir), []);
    await alert({ ...cfg, webhook: 'http://127.0.0.1:1/' }, 'unreachable webhook does not throw');
  });

  // Stand-ins that hang or fail on demand, for what real tools cannot be made to do.
  const fake = path.join(tmp, 'fake');
  fs.mkdirSync(fake);
  const script = (name: string, body: string) => fs.writeFileSync(path.join(fake, name), '#!/bin/sh\n' + body, { mode: 0o755 });
  script('pg_dump', 'echo data > "$3"\nif [ -n "$FAKE_HANG_DUMP" ]; then echo $$ > "$FAKE_HANG_DUMP"; exec sleep 60; fi\n');
  script('pg_restore', 'exit 0\n');
  script('rclone', '[ -n "$FAKE_HANG_UPLOAD" ] && exec sleep 60\n[ -n "$FAKE_FAIL" ] && { echo remote is down >&2; exit 1; }\nexit 0\n');
  const withFakes = async (env: Record<string, string>, body: () => Promise<void>) => {
    const before = process.env.PATH;
    Object.assign(process.env, env, { PATH: fake + path.delimiter + before });
    try { await body(); } finally {
      process.env.PATH = before;
      for (const key of Object.keys(env)) delete process.env[key];
    }
  };
  const fakeConfig = (name: string) => config({ DATABASE_URL: 'postgres://u@localhost/d', BACKUP_DIR: path.join(tmp, name), BACKUP_REMOTE: 'box:', BACKUP_ALERT_WEBHOOK: webhook });
  const dumpsIn = (dir: string) => fs.readdirSync(dir).filter((n) => n.endsWith('.dump')).sort();

  await t.test('a hung dump or upload ends as a failed backup with an alert', async () => {
    for (const [name, env] of [['hung-dump', { FAKE_HANG_DUMP: path.join(tmp, 'hung.pid') }], ['hung-upload', { FAKE_HANG_UPLOAD: '1' }]] as const) {
      await withFakes(env, async () => {
        const before = sent.length;
        assert.equal(await attempt({ ...fakeConfig(name), timeout: 1000 }), false);
        assert.equal(sent.length, before + 1);
        assert.match(sent.at(-1).content, /did not finish within 1 seconds/);
      });
    }
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'hung-dump')), []);
    assert.equal(config({}).timeout, 30 * 60_000);
  });

  await t.test('retries while the remote is down keep one dump a day, so older days survive', async () => {
    const cfg = { ...fakeConfig('outage'), keep: 3 };
    const at = (day: number, hour: number) => new Date(Date.UTC(2026, 11, day, 20 + hour)); // 03:00 in Vietnam, plus `hour`
    await withFakes({}, async () => { for (const day of [20, 21]) await backup(cfg, at(day, 0), true); });
    await withFakes({ FAKE_FAIL: '1' }, async () => {
      for (let hour = 0; hour < 20; hour++) await assert.rejects(backup(cfg, at(22, hour), true), /remote is down/);
    });
    assert.deepEqual(dumpsIn(cfg.dir).map((n) => n.slice(8, 19)), ['20261220T20', '20261221T20', '20261222T20']);

    // The next day gets its own dump; once the remote is back, the retry sends that one.
    await withFakes({ FAKE_FAIL: '1' }, async () => { await assert.rejects(backup(cfg, at(23, 0), true), /remote is down/); });
    await withFakes({}, async () => { assert.equal(await backup(cfg, at(23, 5), true), 'cuutieu-20261223T200000Z.dump'); });
    assert.equal(fs.readFileSync(path.join(cfg.dir, 'last-success'), 'utf8'), '2026-12-23T20:00:00.000Z');
    assert.ok(!fs.existsSync(path.join(cfg.dir, 'pending')));

    // Asking for a backup now always makes a new one.
    await withFakes({ FAKE_FAIL: '1' }, async () => { await assert.rejects(backup(cfg, at(24, 0))); });
    await withFakes({}, async () => { assert.equal(await backup(cfg, at(24, 1)), 'cuutieu-20261224T210000Z.dump'); });
  });

  await t.test('a remote that ends in a colon or slash gets no extra slash', () => {
    assert.equal(remotePath('box:', 'a.dump'), 'box:a.dump');
    assert.equal(remotePath('box:/', 'a.dump'), 'box:/a.dump');
    assert.equal(remotePath('r2:bucket/dir', 'a.dump'), 'r2:bucket/dir/a.dump');
    assert.equal(remotePath('/mnt/backups/', 'a.dump'), '/mnt/backups/a.dump');
  });

  await t.test('a stopped dump leaves no partial file, and an old leftover is removed', async () => {
    const dir = path.join(tmp, 'stopped');
    const pidFile = path.join(tmp, 'stopped.pid');
    const child = spawn(process.execPath, ['scripts/backup.ts', 'once'], {
      stdio: 'ignore',
      env: { ...process.env, PATH: fake + path.delimiter + PATH, DATABASE_URL: 'postgres://u@localhost/d', BACKUP_DIR: dir, FAKE_HANG_DUMP: pidFile },
    });
    const exited = new Promise((r) => child.on('exit', r));
    for (let i = 0; i < 200 && !(fs.existsSync(pidFile) && fs.statSync(pidFile).size); i++) await new Promise((r) => setTimeout(r, 25));
    assert.equal(fs.readdirSync(dir).filter((n) => n.endsWith('.part')).length, 1);
    child.kill('SIGTERM');
    assert.equal(await exited, 1);
    process.kill(Number(fs.readFileSync(pidFile, 'utf8')), 'SIGKILL'); // the container would take it down
    assert.deepEqual(fs.readdirSync(dir), []);

    // Cut off without a signal (power loss, SIGKILL): the next run removes it, but not one still being written.
    const [stale, fresh] = ['cuutieu-20261201T200000Z.dump.part', 'cuutieu-20261202T200000Z.dump.part'];
    for (const name of [stale, fresh]) fs.writeFileSync(path.join(dir, name), 'x');
    fs.utimesSync(path.join(dir, stale), new Date(0), new Date(0));
    await withFakes({}, async () => { await backup({ ...fakeConfig('stopped'), webhook: '' }); });
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.part')), [fresh]);
  });

  const old = clientMajor() < serverMajor;
  await t.test('dump, upload, prune and restore into a new database', { skip: old && `needs pg_dump ${serverMajor} or newer` }, async () => {
    const id = crypto.randomBytes(6).toString('hex');
    const source = `cttc_test_${id}`, target = `cttc_test_${id}_restore`;
    await admin.query(`create database ${source}`);
    try {
      const url = new URL(ADMIN_URL); url.pathname = '/' + source;
      const db = new pg.Client({ connectionString: url.href });
      await db.connect();
      await db.query(fs.readFileSync('db/schema.sql', 'utf8').replace(/create extension[^;]+;/i, ''));
      const user = (await db.query("insert into users(email) values('a@example.invalid') returning id")).rows[0].id;
      await db.query("insert into characters(user_id,name,gender,weapon,spirit_stones) values($1,'Hero','nam','Kiếm',123)", [user]);
      await db.end();

      const cfg = config({ DATABASE_URL: url.href, BACKUP_DIR: path.join(tmp, 'ok'), BACKUP_REMOTE: remote, BACKUP_KEEP: '2' });
      const names = [];
      for (const day of ['25', '26', '27']) names.push(await backup(cfg, new Date(`2026-12-${day}T20:00:00Z`)));
      assert.deepEqual(fs.readdirSync(remote).sort(), names.slice(1));
      assert.deepEqual(fs.readdirSync(cfg.dir).sort(), [...names.slice(1), 'last-success']);

      // The server lost its disk: the dump comes back from the remote.
      fs.rmSync(path.join(cfg.dir, names[2]));
      assert.equal(await restore(cfg, names[2], target), 'users=1 characters=1 spirit_stones=123');
      await assert.rejects(restore(cfg, names[2], target), /already exists/);

      await assert.rejects(backup({ ...cfg, remote: '' }), /BACKUP_REMOTE is not set/);
    } finally {
      await admin.query(`drop database if exists ${target} with (force)`);
      await admin.query(`drop database if exists ${source} with (force)`);
    }
  });
});
