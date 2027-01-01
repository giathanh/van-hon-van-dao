// test-server/patch.ts lifts the limits by replacing exact lines of src/server. This fails when one of them changes,
// or when the patched copy no longer compiles.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('the patches of the test server still match the game and the patched server compiles', async () => {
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
    const tsc = spawnSync(process.execPath, [path.resolve('node_modules/typescript/bin/tsc'), '-p', 'tsconfig.server.json'], { cwd: root, encoding: 'utf8' });
    assert.equal(tsc.status, 0, tsc.stdout + tsc.stderr);
    // Exercise the actual patched modules, including the monkey-patched skill handler.
    const { WorldRoom } = await import(path.join(root, 'dist-server/WorldRoom.js'));
    const { COMMANDS, trainingReport, prepareTraining } = await import(path.join(root, 'dist-server/training.js'));
    const { testLimits, plainCast } = await import(path.join(root, 'dist-server/rules.js'));
    const p = { name: 'Tester', weapon: 'Kiếm', power: 25, bonus: 0, realm: 'Khai Hồn', layer: 1, x: 800, y: 600, map: 'cave', channel: 0 };
    const players = new Map([['a', p], ['b', { ...p, name: 'Other' }]]);
    const monsters = new Map(), handlers = new Map();
    const room = {
      state: { players, monsters }, clients: { getById: () => undefined }, characterIds: new Map(), monsterDamage: new Map(),
      scheduledMonster: WorldRoom.prototype.scheduledMonster, preyOf: WorldRoom.prototype.preyOf, castStats: WorldRoom.prototype.castStats,
      addMonster(m: any) { monsters.set(m.id, m); },
      onMessage(key: string, f: unknown) { handlers.set(key, f); },
    };
    prepareTraining(room);
    const set = (q: Record<string, string>) => {
      const [key] = Object.keys(q);
      COMMANDS[key].run(room, 'a', p, q[key], q);
    };
    const stage = () => trainingReport(room).growth[0];
    for (const [i, realm] of [1, 4, 7, 9].entries()) {
      set({ stage: 'R' + realm + 'T1' });
      assert.equal(stage().tier, i + 1);
    }
    const before = stage();
    const invalid: Record<string, string>[] = [{ stage: 'R10T1' }, { level: '10' }, { branch: '1' }, { skill: 'constructor' }];
    for (const q of invalid) {
      assert.throws(() => set(q));
      assert.deepEqual(stage(), before);
    }
    set({ stage: 'R7T3', skill: 'q', level: '6', branch: '2' });
    assert.equal(stage().skills.q.mutation, 'B');
    set({ stage: 'R1T1' });
    assert.equal(stage().skills.q.level, 1);
    set({ stage: '0' });
    assert.equal(stage(), undefined);
    room.onMessage('skill', () => plainCast('Kiếm', 'q'));
    const cast = (sessionId: string) => handlers.get('skill')({ sessionId });
    set({ dummies: '1' });
    assert.equal(monsters.size, 3);
    const mob = [...monsters.values()][0];
    mob.hp = 0;
    room.scheduledMonster(mob.id).slay(mob);
    assert.equal(mob.hp, mob.maxHp);
    assert.equal(room.preyOf(mob), undefined);
    assert.ok(cast('a').mp > 0 && cast('a').cooldown > 450);
    assert.equal(testLimits.real, false);
    assert.equal(cast('b').mp, 0);
    set({ dummies: '0' });
    assert.equal(monsters.size, 0);
    assert.deepEqual([cast('a').mp, cast('a').cooldown], [0, 450]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('the game itself has no trace of the test server', () => {
  assert.doesNotMatch(fs.readFileSync('src/server/index.ts', 'utf8'), /dev\.js|TEST_KEY/);
});

test('production has no dummy spawner, debug stage or training limits', () => {
  for (const file of fs.readdirSync('src', { recursive: true, encoding: 'utf8' })) {
    if (file.endsWith('.ts')) assert.doesNotMatch(fs.readFileSync(path.join('src', file), 'utf8'), /['"]\.\/training\.|testLimits|dummy-|testGrowth/, file);
  }
});
