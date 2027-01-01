import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type RequestListener } from 'node:http';
import test from 'node:test';
import express from 'express';
import { clusterOrigins, listClusters } from '../dist-server/cluster-list.js';

test('the picker is opt-in and requires distinct, trusted origins including this APP_URL', () => {
  assert.deepEqual(clusterOrigins({}), []);
  const env = { NODE_ENV: 'production', CLUSTER_ID: 's1', APP_URL: 'https://one.test' };
  const parse = (other: string) => clusterOrigins({ ...env, CLUSTER_ORIGINS: 's1=https://one.test,' + other });
  assert.deepEqual(parse('s2=https://two.test/'), [
    { id: 's1', origin: env.APP_URL }, { id: 's2', origin: 'https://two.test' },
  ]);
  for (const bad of ['s2=https://one.test/', 's1=https://two.test', 's2=https://user:pass@two.test',
    's2=http://localhost:8080', 's2=http://two.test', 's2=https://two.test/path', 's2=https://two.test?query']) {
    assert.throws(() => parse(bad), bad);
  }
  for (const CLUSTER_ORIGINS of ['s2=https://one.test', 's1=https://two.test']) {
    assert.throws(() => clusterOrigins({ ...env, CLUSTER_ORIGINS }), /APP_URL/);
  }
  const local = { NODE_ENV: 'development', APP_URL: 'http://127.0.0.1:8080', CLUSTER_ID: 's1' };
  assert.equal(clusterOrigins({ ...local, CLUSTER_ORIGINS: 's1=' + local.APP_URL }).length, 1);
  assert.throws(() => clusterOrigins({ ...local, CLUSTER_ORIGINS: 's1=' + local.APP_URL + ',s2=http://two.test' }));
});

test('the list shares probes, isolates a timeout and never follows redirects or forwards credentials', async t => {
  async function listen(handler: RequestListener) {
    const server = createServer(handler).listen(0, '127.0.0.1');
    t.after(() => { server.close(); server.closeAllConnections(); });
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    return 'http://127.0.0.1:' + address.port;
  }
  const requests: unknown[] = [];
  const replies = ['online', 'full', 'maintenance', 'redirect', 'timeout', 'invalid', 'error'];
  const clusters = await Promise.all(replies.map(async (reply, i) => {
    const origin = await listen((req, res) => {
      requests.push([req.url, req.headers.authorization, req.headers.cookie]);
      if (reply === 'timeout') return;
      if (reply === 'redirect') return res.writeHead(302, { location: '/elsewhere' }).end();
      if (reply === 'error') res.statusCode = 503;
      res.end(JSON.stringify({ status: reply === 'error' ? 'online' : reply, origin: 'https://other.test' }));
    });
    return { id: 's' + (i + 1), origin };
  }));
  const app = express();
  app.get('/api/cluster/list', listClusters(clusters));
  const origin = await listen(app);
  const load = async () => {
    const response = await fetch(origin + '/api/cluster/list?origin=https://other.test', {
      headers: { Origin: 'https://other.test', Authorization: 'Bearer fixture', Cookie: 'session=fixture' },
      signal: AbortSignal.timeout(7000),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.deepEqual(await response.json(), clusters.map((c, i) => ({ ...c, status: i < 3 ? replies[i] : 'unknown' })));
  };
  await Promise.all([load(), load()]);
  await load();
  assert.deepEqual(requests, clusters.map(() => ['/api/cluster/status', undefined, undefined]));
});
