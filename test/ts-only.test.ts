// All code is TypeScript, tests, scripts and tools included.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';

test('every source file is TypeScript', () => {
  // New files that are not committed yet count too. .claude/ holds third-party templates and the scripts of its skills.
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\0');
  const javascript = files.filter((f) => /\.[cm]?jsx?$/.test(f) && !f.startsWith('.claude/') && fs.existsSync(f));
  assert.deepEqual(javascript, [], 'write these files in TypeScript (.ts) instead');
});
