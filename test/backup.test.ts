// scripts/backup.ts: schedule, pruning, alerts, and a real dump and restore. rclone is replaced by a small stand-in
// that treats the remote as a folder; the PostgreSQL round trip needs client tools at least as new as the server.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import pg from 'pg';
import { alert, attempt, backup, config, due, expired, restore } from '../scripts/backup.ts';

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
