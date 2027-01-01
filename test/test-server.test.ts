// test-server/patch.ts lifts the limits by replacing exact lines of src/server. This fails when one of them changes,
// or when the patched copy no longer compiles.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('the patches of the test server still match the game and the patched server compiles', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vhk-test-server-'));
  try {
    // Laid out like the image the Dockerfile builds: dev.ts joins the server, then the patches go in.
    const dir = path.join(root, 'src/server');
    fs.cpSync('src/server', dir, { recursive: true });
    fs.copyFileSync('test-server/dev.ts', path.join(dir, 'dev.ts'));
    fs.mkdirSync(path.join(root, 'src/client')); fs.copyFileSync('src/client/main.ts', path.join(root, 'src/client/main.ts')); // patched as well
    execFileSync(process.execPath, ['test-server/patch.ts', dir], { stdio: 'pipe' });
    assert.match(fs.readFileSync(path.join(dir, 'index.ts'), 'utf8'), /app\.use\(gate\)/);
    // A patch can match and still insert code that no longer compiles.
    for (const file of ['package.json', 'tsconfig.server.json']) fs.copyFileSync(file, path.join(root, file));
    fs.symlinkSync(path.resolve('node_modules'), path.join(root, 'node_modules'), 'junction');
    const tsc = spawnSync(process.execPath, [path.resolve('node_modules/typescript/bin/tsc'), '-p', 'tsconfig.server.json', '--noEmit'], { cwd: root, encoding: 'utf8' });
    assert.equal(tsc.status, 0, tsc.stdout + tsc.stderr);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('the game itself has no trace of the test server', () => {
  assert.doesNotMatch(fs.readFileSync('src/server/index.ts', 'utf8'), /dev\.js|TEST_KEY/);
});
