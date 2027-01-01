import assert from 'node:assert/strict';
import test from 'node:test';
import { lockCluster } from '../dist-server/cluster-lock.js';
import { config, restore } from '../scripts/backup.ts';

test('single-server defaults remain independent of cluster configuration', async () => {
  await lockCluster({});
  await lockCluster({ DATABASE_URL: 'postgres://localhost/cuutieu' });
  const cfg = config({ BACKUP_REMOTE: 'box:game' });
  assert.equal(cfg.dir, '/backups');
  assert.equal(cfg.remote, 'box:game');
});

test('missing or invalid cluster settings fail before connecting', async () => {
  for (const database of ['cuutieu_s1', 'cuutieu_s2', 'cuutieu_s2_trial']) {
    await assert.rejects(lockCluster({ DATABASE_URL: 'postgres://localhost/' + database }), /CLUSTER_ID/);
  }
  const env = { CLUSTER_ID: 's1', DATABASE_URL: 'postgres://localhost/cuutieu_s1', APP_URL: 'https://s1.example.test' };
  await assert.rejects(lockCluster({ ...env, CLUSTER_ID: 's3' }), /CLUSTER_ID/);
  await assert.rejects(lockCluster({ ...env, APP_URL: env.APP_URL + '/game' }), /APP_URL/);
  await assert.rejects(lockCluster(env), /signing secret/);
  const key = 'a'.repeat(32);
  await assert.rejects(lockCluster({ ...env, METRICS_TOKEN: key, AUTH_SECRET: key }), /signing secret/);
});

test('backup paths and restore targets are cluster-specific', async () => {
  assert.throws(() => config({ CLUSTER_ID: '../s2' }), /CLUSTER_ID/);
  for (const id of ['s1', 's2']) {
    const cfg = config({ CLUSTER_ID: id, BACKUP_REMOTE: 'box:game/' });
    assert.equal(cfg.dir, '/backups/' + id);
    assert.equal(cfg.remote, 'box:game/' + id);
    for (const db of ['cuutieu_s1', 'cuutieu_s2', id === 's1' ? 'cuutieu_s2_trial' : 'cuutieu_s1_trial']) {
      await assert.rejects(restore(cfg, 'cuutieu-20261227T200000Z.dump', db), /restore target/);
    }
  }
});
