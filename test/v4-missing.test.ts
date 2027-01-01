import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { requiredFrames } from '../design/v4-frames.ts';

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

test('a monster needs the single pose until its own numbered clip is listed', () => {
  const pose = 'mob-rabbit/idle';
  const listed = new Set([pose + '.webp', 'mob-rabbit/run-2.webp']);
  assert.deepEqual(requiredFrames(pose, listed, 0), [pose]);
  listed.add(pose + '-0.webp');
  listed.add(pose + '-2.webp');
  assert.deepEqual(requiredFrames(pose, listed, 0), [pose + '-0', pose + '-1', pose + '-2']);
});

test('a mount needs two movement frames even with a still, and every slot through the last listed frame', () => {
  const pose = 'map/mount-crane-fly';
  const listed = new Set(['map/mount-crane.webp']);
  const first = [pose + '-0', pose + '-1'];
  assert.deepEqual(requiredFrames(pose, listed, 2), first);
  listed.add(pose + '-0.webp');
  assert.deepEqual(requiredFrames(pose, listed, 2), first);
  listed.add(pose + '-3.webp');
  assert.deepEqual(requiredFrames(pose, listed, 2), [...first, pose + '-2', pose + '-3']);
});
