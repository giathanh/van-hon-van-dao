// New code is written in TypeScript. The JavaScript files that already existed are in legacy-js.txt, and that list may only shrink.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';

const LIST = 'test/legacy-js.txt';
const legacy = fs.readFileSync(LIST, 'utf8').split('\n').filter(Boolean);

/** JavaScript files in the working tree, new uncommitted ones included. .claude/ holds third-party templates. */
function javascriptFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' });
  return [...new Set(out.split('\0'))].filter((f) => /\.[cm]?jsx?$/.test(f) && !f.startsWith('.claude/') && fs.existsSync(f));
}

test('new code is TypeScript', () => {
  const added = javascriptFiles().filter((f) => !legacy.includes(f));
  assert.deepEqual(added, [], 'write these files in TypeScript (.ts) instead');
});

test('the list of old JavaScript files has no converted or deleted file', () => {
  const gone = legacy.filter((f) => !fs.existsSync(f));
  assert.deepEqual(gone, [], `remove these lines from ${LIST}`);
});
