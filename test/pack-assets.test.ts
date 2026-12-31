// The next asset pack: the pinned release plus the named paths, and nothing else from this computer. Runs the real script on a small release served over file://.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-')), repo = path.join(dir, 'repo');
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (file: string, text: string) => { const f = path.join(repo, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  write('public/assets/v4/a.webp', 'old a'); write('public/assets/v4/b.webp', 'b'); write('public/assets/icon.png', 'icon');
  const archive = path.join(dir, 'assets-v0.0.1-assets.tar.gz'); execFileSync('tar', ['-czf', archive, '-C', repo, 'public']);
  const sha = createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  write('scripts/assets.lock', `ASSET_REPO=o/r\nASSET_TAG=v0.0.1-assets\nASSET_SHA256=${sha}\n`);
  fs.copyFileSync(path.join(root, 'scripts/fetch-assets.sh'), path.join(repo, 'scripts/fetch-assets.sh'));
  const run = (...args: string[]) => spawnSync('node', [path.join(root, 'scripts/pack-assets.ts'), ...args, '--out', path.join(dir, 'out')], { cwd: repo, encoding: 'utf8', env: { ...process.env, ASSET_BASE_URL: `file://${dir}` } });
  return { dir, repo, write, run };
}

test('only the named path is taken, and the notes say what was added, changed and removed', () => {
  const { dir, repo, write, run } = project();
  write('public/assets/v4/a.webp', 'new a'); write('public/assets/v4/c.webp', 'c'); write('public/assets/v4/.DS_Store', 'x'); fs.rmSync(path.join(repo, 'public/assets/v4/b.webp'));
  write('public/assets/draft.png', 'never approved');
  const r = run('v0.0.2-assets', 'public/assets/v4'); assert.equal(r.status, 0, r.stderr);
  const files = execFileSync('tar', ['-tzf', path.join(dir, 'out/assets-v0.0.2-assets.tar.gz')], { encoding: 'utf8' }).split('\n').filter((f) => f && !f.endsWith('/')).sort();
  assert.deepEqual(files, ['public/assets/icon.png', 'public/assets/v4/a.webp', 'public/assets/v4/c.webp']);
  const notes = fs.readFileSync(path.join(dir, 'out/notes.md'), 'utf8');
  for (const line of [/Added: 1\*\*\n\n.*c\.webp/, /Changed: 1\*\*\n\n.*a\.webp/, /Removed: 1\*\*\n\n.*b\.webp/, /NOT CHECKED YET/, /NOT ASSESSED: the pack has no public\/assets\/v4\/files\.json/]) assert.match(notes, line);
  const sha = createHash('sha256').update(fs.readFileSync(path.join(dir, 'out/assets-v0.0.2-assets.tar.gz'))).digest('hex');
  assert.match(notes, new RegExp(`ASSET_TAG=v0\\.0\\.2-assets\nASSET_SHA256=${sha}`));
});

test('it refuses a pack that must not be published', () => {
  const { write, run } = project();
  const refused = (why: RegExp, ...args: string[]) => { const r = run(...args); assert.notEqual(r.status, 0); assert.match(r.stderr, why); };
  refused(/nothing differs/, 'v0.0.2-assets', 'public/assets/v4');
  refused(/not newer/, 'v0.0.1-assets', 'public/assets/v4');
  refused(/is not under/, 'v0.0.2-assets', 'scripts');
  write('public/assets/v4/files.json', '["a.webp","gone.webp"]');
  refused(/not in the pack: gone\.webp/, 'v0.0.2-assets', 'public/assets/v4');
  write('public/assets/v4/a.webp', 'made in /Users/someone/drafts');
  refused(/metadata or a local path inside: public\/assets\/v4\/a\.webp/, 'v0.0.2-assets', 'public/assets/v4');
});
