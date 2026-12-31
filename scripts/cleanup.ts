// Frees the disk space this project leaves behind. Lists only, until --yes is given.
// Run: pnpm run cleanup [--yes] [--only worktrees,temp,cache] [--hours 24]
//   worktrees   finished ones: merged, nothing uncommitted, no program inside. Branches stay.
//   temp        folders that tests, screenshots and agents of this project left in the temp folders
//   cache       Docker build cache older than --hours, and images that a newer build left without a name
// It never touches the database, running containers, tagged images or the main checkout.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const HOUR = 3_600_000;
// Git ignores these, and a command brings them back. Any other ignored file (.env, draft pictures) keeps the worktree.
const REBUILT = /(^|\/)(node_modules|dist|dist-server|__pycache__)\/$|(^|\/)\.DS_Store$|\.pyc$/;
const TEMP = /^(assets|pack|backup-test|vhvd-demo|vhk-test-server|game-chrome|measure-chrome|rec-chrome|shots?-chrome|shots?)-[A-Za-z0-9]{6}$|^vhvd[-\d]|^ui-shots$/;

export type Found = { path: string; keep?: string }; // keep: why it must stay
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['--no-optional-locks', '-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const lines = (text: string) => text.split('\n').filter(Boolean);
const inside = (child: string, parent: string) => child === parent || child.startsWith(parent + path.sep);
const real = (p: string) => { try { return fs.realpathSync(p); } catch { return p; } };
const modified = (p: string) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };

/** Folders that running programs are working in. undefined: lsof could not tell. */
function busyFolders() {
  const r = spawnSync('lsof', ['-a', '-d', 'cwd', '-Fn'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return r.stdout ? lines(r.stdout).filter((l) => l.startsWith('n')).map((l) => l.slice(1)) : undefined;
}

function landed(dir: string, head: string, branch?: string) {
  if (spawnSync('git', ['-C', dir, 'merge-base', '--is-ancestor', head, 'origin/main']).status === 0) return true;
  if (!branch) return false;
  // A squash merge leaves no trace in git, so ask GitHub. Without gh the worktree stays.
  const r = spawnSync('gh', ['pr', 'list', '--head', branch, '--state', 'merged', '--json', 'headRefOid', '--jq', '.[].headRefOid'], { cwd: dir, encoding: 'utf8' });
  return r.status === 0 && lines(r.stdout).includes(head);
}

export function findWorktrees(repo: string, hours = 24, now = Date.now()): Found[] {
  const busy = busyFolders(), here = real(process.cwd());
  // The first entry is the main checkout.
  return git(repo, 'worktree', 'list', '--porcelain').split('\n\n').filter((b) => b.trim()).slice(1).map((block) => {
    const field = (name: string) => lines(block).find((l) => l.split(' ')[0] === name)?.slice(name.length + 1);
    const dir = field('worktree')!, head = field('HEAD')!, branch = field('branch')?.replace('refs/heads/', '');
    const why = (): string | undefined => {
      if (!fs.existsSync(dir)) return 'thư mục không còn, chạy `git worktree prune`';
      if (field('locked') !== undefined) return 'đang bị khóa';
      if (inside(here, real(dir))) return 'bạn đang đứng trong đó';
      if (!busy) return 'không kiểm tra được chương trình nào đang dùng (thiếu lsof)';
      if (busy.some((b) => inside(b, real(dir)))) return 'có chương trình đang chạy trong đó';
      const status = lines(git(dir, 'status', '--porcelain', '--ignored'));
      if (status.some((l) => !l.startsWith('!! '))) return 'có thay đổi chưa commit';
      const own = status.map((l) => l.slice(3)).find((f) => !REBUILT.test(f));
      if (own) return `có file riêng không nằm trong git: ${own}`;
      if (!landed(dir, head, branch)) return 'chưa merge vào main';
      const meta = path.resolve(dir, git(dir, 'rev-parse', '--git-dir').trim());
      if (now - Math.max(...['HEAD', 'logs/HEAD', 'gitdir'].map((f) => modified(path.join(meta, f)))) < hours * HOUR) return `mới dùng trong ${hours} giờ qua`;
      return undefined;
    };
    return { path: dir, keep: why() };
  });
}

export function findTemp(roots: string[], hours = 24, now = Date.now()): Found[] {
  return [...new Set(roots.map(real))].flatMap((root) => fs.readdirSync(root).filter((n) => TEMP.test(n)).map((n) => path.join(root, n))).flatMap((p): Found[] => {
    const s = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!s || s.isSymbolicLink() || (process.getuid && s.uid !== process.getuid())) return [];
    const names = s.isDirectory() ? fs.readdirSync(p) : [];
    if (names.includes('.git')) return [{ path: p, keep: 'là một bản git, có thể còn việc chưa đẩy lên' }];
    const last = Math.max(s.mtimeMs, ...names.map((n) => modified(path.join(p, n))));
    return [{ path: p, keep: now - last < hours * HOUR ? `mới dùng trong ${hours} giờ qua` : undefined }];
  });
}

const sizeKb = (p: string) => Number(spawnSync('du', ['-sk', p], { encoding: 'utf8' }).stdout.split('\t')[0]) || 0;
const human = (kb: number) => kb >= 1024 ** 2 ? `${(kb / 1024 ** 2).toFixed(1)} GB` : `${Math.round(kb / 1024)} MB`;

function main() {
  const { values: opt } = parseArgs({ options: { yes: { type: 'boolean', default: false }, only: { type: 'string', default: 'worktrees,temp,cache' }, hours: { type: 'string', default: '24' } } });
  const hours = Number(opt.hours), only = opt.only.split(','), unknown = only.find((o) => !['worktrees', 'temp', 'cache'].includes(o));
  if (unknown !== undefined || !(hours >= 0) || opt.hours.trim() === '') { console.error('Dùng: pnpm run cleanup [--yes] [--only worktrees,temp,cache] [--hours 24]'); process.exit(2); }
  const repo = path.resolve(import.meta.dirname, '..');
  let total = 0, failed = false;
  const act = (label: string, kb: number, run: () => void) => {
    if (opt.yes) try { run(); } catch (e) { failed = true; console.log(`  LỖI  ${label}: ${(e as Error).message.trim()}`); return; }
    total += kb; console.log(`  ${opt.yes ? 'đã xóa' : 'sẽ xóa'}  ${human(kb).padStart(8)}  ${label}`);
  };

  if (only.includes('worktrees')) {
    console.log('Worktree');
    if (spawnSync('git', ['-C', repo, 'fetch', '--quiet', 'origin', 'main']).status !== 0) console.log('  (không cập nhật được origin/main, dùng bản đang có)');
    for (const w of findWorktrees(repo, hours)) {
      if (w.keep) console.log(`  giữ              ${w.path}: ${w.keep}`);
      else act(w.path, sizeKb(w.path), () => git(repo, 'worktree', 'remove', w.path)); // no --force: git refuses again if something changed meanwhile
    }
  }
  if (only.includes('temp')) {
    console.log('File tạm');
    const all = findTemp([os.tmpdir(), '/tmp'], hours), old = all.filter((t) => !t.keep);
    if (old.length) act(`${old.length} mục trong thư mục tạm`, old.reduce((kb, t) => kb + sizeKb(t.path), 0), () => old.forEach((t) => fs.rmSync(t.path, { recursive: true, force: true })));
    if (all.length > old.length) console.log(`  giữ              ${all.length - old.length} mục còn mới hoặc là bản git`);
  }
  if (only.includes('cache')) {
    console.log('Bộ đệm build và image không còn tên');
    // Both are shared by every project on this computer. Without --all, image prune takes only images with no name and no container.
    const prunes = ['builder', 'image'].map((kind) => [kind, 'prune', '--force', '--filter', `until=${Math.ceil(hours)}h`]);
    if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) console.log('  bỏ qua           Docker chưa cài hoặc chưa mở');
    else for (const prune of prunes) {
      if (!opt.yes) { console.log(`  sẽ chạy          docker ${prune.join(' ')}`); continue; }
      const r = spawnSync('docker', prune, { encoding: 'utf8' }); if (r.status !== 0) failed = true;
      console.log(`  docker ${prune[0]}: ${lines(r.status === 0 ? r.stdout : r.stderr).pop() ?? 'không rõ kết quả'}`);
    }
  }
  console.log(opt.yes ? `\nĐã giải phóng khoảng ${human(total)}.` : `\nCó thể giải phóng khoảng ${human(total)}. Chưa xóa gì, chạy \`pnpm run cleanup --yes\` để xóa.`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && real(process.argv[1]) === real(import.meta.filename)) main();
