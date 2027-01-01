import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// v0.1.8-assets (#430). Remove delivered paths from v4-pending.md when updating
// the asset pin. Never replace the list automatically during a test run.
function pending(report: string) {
  const sections = report.trim().split(/^### /m).slice(1);
  return Object.fromEntries(sections.map(section => {
    const [header, ...lines] = section.trim().split(/\r?\n/);
    const match = /^(.+) \((\d+)\/(\d+) còn thiếu\)$/.exec(header);
    assert.ok(match, header);
    const files = lines.filter(Boolean).map(line => {
      assert.match(line, /^- .+\.webp$/);
      return line.slice(2);
    });
    assert.equal(files.length, Number(match[2]), header);
    return [match[1], files] as const;
  }));
}

test('the first two maps and default characters have no new missing V4 pictures', () => {
  const known = pending(readFileSync(new URL('v4-pending.md', import.meta.url), 'utf8'));
  const current = pending(execFileSync(process.execPath, ['design/v4-missing.ts'], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8',
  }));
  assert.deepEqual(Object.keys(current), ['village', 'sect', 'Nhân vật mặc định']);
  for (const [group, files] of Object.entries(current)) {
    const added = files.filter(f => !known[group].includes(f));
    assert.deepEqual(added, [], group + ' — thiếu hình V4 mới: ' + added.join(', '));
  }
});
