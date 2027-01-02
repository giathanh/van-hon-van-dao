// Every place that names a PostgreSQL version must name the same one: pg_dump refuses a newer server,
// and tests on another version than production prove little.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const COMPOSE = ['docker-compose.yml', 'docker-compose.cluster.yml', 'test-server/docker-compose.yml'];
const IMAGE = /postgres:(\d+)-alpine/g;

test('PostgreSQL has one major version everywhere', () => {
  const found: Record<string, string[]> = {};
  for (const file of [...COMPOSE, '.github/workflows/ci.yml', 'test/cluster-ops.ts']) {
    found[file] = [...fs.readFileSync(file, 'utf8').matchAll(IMAGE)].map((m) => m[1]);
  }
  found['scripts/backup.Dockerfile'] = [...fs.readFileSync('scripts/backup.Dockerfile', 'utf8').matchAll(/postgresql(\d+)-client/g)].map((m) => m[1]);
  found['render.yaml'] = [...fs.readFileSync('render.yaml', 'utf8').matchAll(/postgresMajorVersion: "(\d+)"/g)].map((m) => m[1]);
  for (const [file, versions] of Object.entries(found)) assert.ok(versions.length, `${file} names no PostgreSQL version`);
  assert.equal(new Set(Object.values(found).flat()).size, 1, JSON.stringify(found));
});

test('the data volume is mounted where the PostgreSQL 18+ image keeps its data', () => {
  for (const file of COMPOSE) {
    assert.match(fs.readFileSync(file, 'utf8'), /pgdata:\/var\/lib\/postgresql(?=["\s])/, file);
  }
});
