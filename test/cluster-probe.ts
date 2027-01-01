import { boot } from './helpers.ts';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const server = await boot();
try {
  const guest = await server.post('/api/auth/guest');
  const token = guest.data.token;
  const hero = { name: 'Vân Sơn', gender: 'nam', weapon: 'Kiếm' };
  const created = await server.post('/api/auth/character', token, hero);
  assert.ok(created.status < 300);
  if (process.send) {
    process.send({ port: server.port, token });
    await once(process, 'message');
  } else {
    const child = fork(fileURLToPath(import.meta.url), [], { execArgv: [] });
    try {
      const [{ port, token: other }] = await Promise.race([once(child, 'message'), once(child, 'exit').then(() => { throw Error('S2 stopped early'); })]);
      assert.notEqual(port, server.port);
      const read = (p: number, key: string) => fetch('http://127.0.0.1:' + p + '/api/auth/character', { headers: { authorization: 'Bearer ' + key } });
      for (const [p, valid, invalid] of [[server.port, token, other], [port, other, token]] as const) {
        assert.equal((await read(p, valid)).status, 200);
        assert.ok([401, 403].includes((await read(p, invalid)).status));
      }
    } finally {
      if (child.connected) { child.send('stop'); await once(child, 'exit'); }
    }
    assert.equal((await server.get('/api/auth/character', token)).status, 200);
    console.log('PASS: two clusters, duplicate name, crossed sessions, S2 shutdown');
  }
} finally { await server.close(); }
process.exit(0);
