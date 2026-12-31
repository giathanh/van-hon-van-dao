// What scripts/cleanup.ts may delete: only merged, clean and idle worktrees, and old temp folders of this project.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findTemp, findWorktrees } from '../scripts/cleanup.ts';

const DAY = 86_400_000;
const scratch = (t: test.TestContext) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cleanup-test-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('only a merged, clean and idle worktree may go', async (t) => {
  const dir = scratch(t), repo = path.join(dir, 'repo');
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { stdio: 'pipe' });
  const put = (file: string, text = 'x') => { const f = path.join(dir, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  put('repo/.gitignore', 'node_modules/\n.env\npublic/assets/\n');
  git(repo, 'init', '-q', '-b', 'main'); git(repo, 'add', '.'); git(repo, 'commit', '-qm', 'first');
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  for (const name of ['done', 'dirty', 'untracked', 'secret', 'art', 'unmerged', 'locked', 'busy']) git(repo, 'worktree', 'add', '-q', '-b', name, path.join(dir, name));
  put('done/node_modules/a/index.js'); put('dirty/.gitignore', 'changed'); put('untracked/note.txt'); put('secret/.env'); put('art/public/assets/draft.png');
  put('unmerged/new.txt'); git(path.join(dir, 'unmerged'), 'add', '.'); git(path.join(dir, 'unmerged'), 'commit', '-qm', 'work');
  git(repo, 'worktree', 'lock', path.join(dir, 'locked'));
  const program = spawn('sleep', ['60'], { cwd: path.join(dir, 'busy') }); t.after(() => program.kill());
  await new Promise((r) => program.once('spawn', r));

  const later = Object.fromEntries(findWorktrees(repo, 24, Date.now() + 2 * DAY).map((w) => [path.basename(w.path), w.keep]));
  assert.ok(!('repo' in later), 'the main checkout is never listed');
  if (!/lsof/.test(later.done ?? '')) { // a computer without lsof keeps everything
    assert.equal(later.done, undefined);
    assert.match(later.busy!, /đang chạy/);
    assert.match(later.dirty!, /chưa commit/); assert.match(later.untracked!, /chưa commit/);
    assert.match(later.secret!, /\.env/); assert.match(later.art!, /public/);
    assert.match(later.unmerged!, /chưa merge/);
    assert.match(findWorktrees(repo, 24).find((w) => w.path.endsWith('/done'))!.keep!, /mới dùng/);
  }
  assert.match(later.locked!, /khóa/);
});

test('only old temp folders of this project may go', (t) => {
  const dir = scratch(t);
  for (const d of ['assets-Ab12Cd', 'shot-Ab12Cd', 'vhvd-346', 'vhvd-clone/.git', 'com.apple.thing', 'assets-of-mine', 'other']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.symlinkSync(os.homedir(), path.join(dir, 'vhvd-link'));
  const names = (now: number) => findTemp([dir, dir], 24, now).filter((f) => !f.keep).map((f) => path.basename(f.path)).sort();
  assert.deepEqual(names(Date.now() + 2 * DAY), ['assets-Ab12Cd', 'shot-Ab12Cd', 'vhvd-346']);
  assert.deepEqual(names(Date.now()), []);
});
