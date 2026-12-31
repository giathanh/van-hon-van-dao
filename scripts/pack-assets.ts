// Builds the next asset pack: the pinned release with some of its paths replaced by the local ones. Publishes nothing.
// Run: node scripts/pack-assets.ts v0.1.9-assets public/assets/v4 [more paths ...]      (all steps: .claude/skills/release-assets/SKILL.md)
//   --out DIR   where the archive and notes.md go (default: asset-release in the temp folder of the computer)
// Only the named paths are taken from this computer, because public/assets may also hold files that were never approved.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { altText, filesOf, mapFile, setOf } from '../src/client/v4-preview.ts';

const FOLDERS = ['public/assets', 'src/client/assets-raw']; // what fetch-assets.sh restores
const { values: opt, positionals: [tag, ...paths] } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
const out = path.resolve(opt.out ?? path.join(os.tmpdir(), 'asset-release'));
const lock = Object.fromEntries(fs.readFileSync('scripts/assets.lock', 'utf8').split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => l.split('=')));
const base = process.env.ASSET_TAG || lock.ASSET_TAG, repo = process.env.ASSET_REPO || lock.ASSET_REPO; // the same overrides as fetch-assets.sh
const number = (t: string) => { const m = /^v(\d+)\.(\d+)\.(\d+)-assets$/.exec(t); assert.ok(m, `the tag must look like v0.1.9-assets, not ${t}`); return +m[1] * 1e6 + +m[2] * 1e3 + +m[3]; };
assert.ok(tag && paths.length, 'usage: node scripts/pack-assets.ts <new tag> <path under public/assets or src/client/assets-raw> ...');
assert.ok(number(tag) > number(base), `${tag} is not newer than ${base}`);
const taken = paths.map((p) => path.relative('.', p).split(path.sep).join('/'));
for (const p of taken) {
  assert.ok(FOLDERS.some((f) => p === f || p.startsWith(f + '/')), `${p} is not under ${FOLDERS.join(' or ')}`);
  assert.ok(fs.existsSync(p), `${p} does not exist`);
}

/** Files by path, with their hash. Names that start with a dot are stamps of fetch-assets.sh or of macOS. */
function list(root: string) {
  const found = new Map<string, string>();
  for (const folder of FOLDERS) for (const f of fs.existsSync(path.join(root, folder)) ? fs.readdirSync(path.join(root, folder), { recursive: true, encoding: 'utf8' }) : []) {
    const name = `${folder}/${f.split(path.sep).join('/')}`, file = path.join(root, name);
    if (!/(^|\/)\./.test(name) && fs.statSync(file).isFile()) found.set(name, createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
  }
  return found;
}

fs.rmSync(path.join(out, 'pack'), { recursive: true, force: true });
const pack = path.join(out, 'pack'); fs.mkdirSync(path.join(pack, 'scripts'), { recursive: true });
for (const f of ['fetch-assets.sh', 'assets.lock']) fs.copyFileSync(`scripts/${f}`, path.join(pack, 'scripts', f));
execFileSync('sh', ['scripts/fetch-assets.sh'], { cwd: pack, stdio: ['ignore', 'ignore', 'inherit'] }); // downloads and checks the pinned release
const old = list(pack);
for (const p of taken) {
  fs.rmSync(path.join(pack, p), { recursive: true, force: true });
  fs.cpSync(p, path.join(pack, p), { recursive: true, filter: (f) => !path.basename(f).startsWith('.') });
}
const now = list(pack);
const added = [...now.keys()].filter((f) => !old.has(f)), removed = [...old.keys()].filter((f) => !now.has(f)), changed = [...now.keys()].filter((f) => old.has(f) && old.get(f) !== now.get(f));
assert.ok(added.length + removed.length + changed.length, `nothing differs from ${base}: no new release is needed`);

// The release is public: a picture may carry the camera, the prompt or a folder of this computer.
const leaks = [...added, ...changed].filter((f) => { const b = fs.readFileSync(path.join(pack, f)); return ['EXIF', 'eXIf', 'Exif\0', 'XMP ', 'ns.adobe.com/xap', '/Users/', '/home/'].some((mark) => b.includes(mark)); });
assert.ok(!leaks.length, `metadata or a local path inside: ${leaks.slice(0, 10).join(', ')}${leaks.length > 10 ? ` and ${leaks.length - 10} more` : ''}`);

const archive = path.join(out, `assets-${tag}.tar.gz`);
execFileSync('tar', ['-czf', archive, '--exclude', '.*', ...FOLDERS.map((f) => f.split('/')[0]).filter((d) => fs.existsSync(path.join(pack, d)))], { cwd: pack, env: { ...process.env, COPYFILE_DISABLE: '1' } });
const packed = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').filter((f) => f && !f.endsWith('/')).sort();
assert.deepEqual(packed, [...now.keys()].sort(), 'the archive does not hold the files that were compared');
const sha = createHash('sha256').update(fs.readFileSync(archive)).digest('hex');

const byFolder = (files: string[]) => { const count = new Map<string, string[]>(); for (const f of files) { const d = path.posix.dirname(f); count.set(d, [...count.get(d) ?? [], path.posix.basename(f)]); }
  return [...count].map(([d, names]) => `- \`${d}/\`: ${names.length} (${names.slice(0, 6).join(', ')}${names.length > 6 ? ', ...' : ''})`); };
const part = (title: string, files: string[]) => files.length ? ['', `**${title}: ${files.length}**`, '', ...byFolder(files)] : [];

/** V4 pictures in the pack against every sprite the maps can show. A figure counts when it has at least one picture. */
function coverage() {
  const listed: string[] | undefined = fs.existsSync(path.join(pack, 'public/assets/v4/files.json')) ? JSON.parse(fs.readFileSync(path.join(pack, 'public/assets/v4/files.json'), 'utf8')) : undefined;
  if (!listed) return ['NOT ASSESSED: the pack has no public/assets/v4/files.json.'];
  const gone = listed.filter((f) => !now.has(`public/assets/v4/${f}`)); assert.ok(!gone.length, `files.json lists pictures that are not in the pack: ${gone.slice(0, 10).join(', ')}`);
  const has = new Set(listed.map((f) => f.replace(/\.webp$/, ''))), groups = new Map<string, Map<string, boolean>>();
  const atlas: Record<string, { frames: object }> = JSON.parse(fs.readFileSync('src/client/atlas/atlas.json', 'utf8'));
  // Atlases of skills and effects are left out: they keep their own art.
  for (const key of Object.entries(atlas).flatMap(([name, a]) => /^(chieu|no$)/.test(name) ? [] : Object.keys(a.frames))) {
    const set = setOf(key), file = mapFile(key); if (!set && !file) continue; // the interface keeps its own art too
    const one = key.replace(/^(anim|cast)-/, '').replace(/-(life|meditate)-\d+$|-(attack|cast|run|hurt|walk)(-\d+)?$/, '').replace(/-(down|left|right|up)-\d$/, '').replace(/^(donghua-nu)-\d+$/, '$1'); // the frames of one figure
    const label = altText(key), group = set === 'char' ? 'Nhân vật nam' : label === key.replace(/^.*\//, '') ? 'Khác' : label, names = groups.get(group) ?? new Map<string, boolean>(); groups.set(group, names);
    names.set(one, !!names.get(one) || (set ? filesOf(set).some((f) => has.has(f)) : has.has(file!)));
  }
  const grounds = new Map(['village', 'cave', ...Object.keys(JSON.parse(fs.readFileSync('src/client/nen/nen.json', 'utf8')))].map((map) => [map, has.has(map === 'village' ? 'map/ground' : `map/nen/${map}`)]));
  groups.set('Nền bản đồ', grounds);
  return [...groups].map(([group, names]) => { const missing = [...names].filter(([, ok]) => !ok).map(([n]) => n);
    return `- ${group}: ${names.size - missing.length}/${names.size}${missing.length ? `, missing: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ', ...' : ''}` : ''}`; });
}

const notes = [`Complete asset pack for the game. It replaces ${base}.`, ...part('Added', added), ...part('Changed', changed), ...part('Removed', removed), '', 'No other file is different.',
  '', '**V4 pictures in this pack / sprites in the map atlases** (what is missing shows as a labelled frame):', '', ...coverage(),
  '', '**Checked:** contents compared with the previous pack. NOT CHECKED YET: the game with this pack.',
  '', 'Set these lines in `scripts/assets.lock`:', '', '```', `ASSET_REPO=${repo}`, `ASSET_TAG=${tag}`, `ASSET_SHA256=${sha}`, '```'].join('\n');
fs.writeFileSync(path.join(out, 'notes.md'), notes + '\n');
fs.rmSync(pack, { recursive: true, force: true });
console.log(`${notes}\n\nArchive: ${archive} (${Math.round(fs.statSync(archive).size / 1e6)} MB)\nNotes: ${path.join(out, 'notes.md')}`);
