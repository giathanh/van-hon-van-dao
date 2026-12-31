import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

const { pool, get, post, player, ws, close } = await boot();
after(close);
const { provisionDemo, manageDemo } = await import('../dist-server/demo.js');
const email = 'demo@test.local', name = 'Demo Kiếm', password = randomUUID();
const config = { DEMO_ENABLED: '1', DEMO_PASSWORD: password };
const admin = '/api/moderation/admin';

test('demo respects disabled and production settings and never takes over an existing identity', async () => {
  await provisionDemo({ ...config, DEMO_ENABLED: '0' });
  await provisionDemo({ ...config, NODE_ENV: 'production' });
  await assert.rejects(provisionDemo({ ...config, DEMO_PASSWORD: 'short' }), /DEMO_PASSWORD/);
  assert.equal((await pool.query('select id from users')).rowCount, 0);

  const other = await player(), original = await other.me();
  for (const [address, character] of [[email, other.name], ['other@test.local', name], [email, name]]) {
    await pool.query('update users set email=$1 where id=$2', [address, original.user_id]);
    await pool.query('update characters set name=$1 where id=$2', [character, original.id]);
    await assert.rejects(provisionDemo(config), /conflict/i);
    const users = await pool.query('select id,email,is_admin,password_hash from users');
    assert.deepEqual(users.rows, [{ id: original.user_id, email: address, is_admin: false, password_hash: null }]);
    assert.deepEqual((await pool.query('select id,name,state from characters')).rows,
      [{ id: original.id, name: character, state: original.state }]);
  }
  await pool.query('update users set email=null where id=$1', [original.user_id]);
  await pool.query('update characters set name=$1 where id=$2', [other.name, original.id]);
});

test('demo login, room stats, moderation, persistent choices, reset and revocation', async () => {
  const other = await player(), original = await other.me();
  await provisionDemo(config);
  const login = await post('/api/auth/login', undefined, { email, password });
  assert.equal(login.status, 200);
  const { token } = login.data;
  const profile = async () => (await get('/api/auth/character', token)).data;
  const { admin: isAdmin, character } = await profile();
  assert.equal(isAdmin, true);
  const { state } = character;
  assert.deepEqual([character.name, character.realm, character.layer, state.bridge, state.bodyStar, state.title],
    [name, 'Đạp Thiên', 1, 9, 9, 'Đạp Thiên Giả']);
  for (const slot of ['weapon', 'armor', 'boots', 'ring']) {
    assert.match(state.equipment[slot].name, /^Khởi Nguyên /);
    assert.equal(state.equipment[slot].plus, 10);
  }
  for (let i = 0; i < 2; i++) {
    const room = await new Client(ws).joinOrCreate('world', { token });
    room.onMessage('*', () => {});
    try {
      const me = await waitFor(() => room.state?.players?.get(room.sessionId), 'demo room state');
      assert.deepEqual([me.maxHp, me.maxMp, me.power, me.bonus], [3618, 890, 572, 368]);
      assert.ok(me.mount && me.wing);
    } finally { await room.leave(); }
  }

  assert.equal((await other.get(admin + '/reports')).status, 403);
  assert.equal((await get(admin + '/reports', token)).status, 200);
  const actions = ['mute', 'unmute', 'ban', 'unban'];
  for (const action of actions) {
    assert.equal((await post(admin + '/' + action, token, { name: other.name, minutes: 5 })).status, 200);
  }
  const { log } = (await get(admin + '/log', token)).data;
  assert.deepEqual(log.map((row: any) => [row.action, row.admin_name, row.target_name]),
    actions.reverse().map(action => [action, name, other.name]));

  for (const item of [state.activeMount, state.activeWing]) {
    assert.equal((await post('/api/extras/mounts/buy', token, { name: item })).status, 200);
  }
  assert.equal((await post('/api/extras/fashion/wear', token, { id: state.fashion.owned[0] })).status, 200);
  await provisionDemo(config);
  const changed = (await profile()).character;
  assert.equal(changed.id, character.id);
  assert.equal(changed.state.activeMount, null);
  assert.equal(changed.state.activeWing, null);
  assert.notDeepEqual(changed.state.fashion.worn, state.fashion.worn);
  const created = await post('/api/social/guild/create', token, { name: 'Bang Demo' });
  assert.equal(created.status, 201);
  await manageDemo('reset');
  const guilds = await get('/api/social/guilds', token);
  assert.equal(guilds.data.mine.id, created.data.guild.id);
  assert.equal(guilds.data.leader, true);
  const restored = (await profile()).character;
  assert.equal(restored.id, character.id);
  assert.equal(restored.state.activeMount, state.activeMount);
  assert.equal(restored.state.activeWing, state.activeWing);
  assert.deepEqual(restored.state.fashion.worn, state.fashion.worn);
  assert.deepEqual(await other.me(), original);

  await manageDemo('revoke');
  await provisionDemo(config);
  assert.equal((await get(admin + '/reports', token)).status, 401);
  assert.equal((await post('/api/auth/login', undefined, { email, password })).status, 401);
  assert.deepEqual((await pool.query('select id,is_admin from users where email=$1', [email])).rows,
    [{ id: character.user_id, is_admin: false }]);
  const replacement = randomUUID(), previous = process.env.DEMO_PASSWORD;
  try {
    process.env.DEMO_PASSWORD = replacement;
    await manageDemo('grant');
  } finally {
    if (previous === undefined) delete process.env.DEMO_PASSWORD;
    else process.env.DEMO_PASSWORD = previous;
  }
  const renewed = await post('/api/auth/login', undefined, { email, password: replacement });
  assert.equal((await get(admin + '/reports', renewed.data.token)).status, 200);
  assert.equal((await get(admin + '/reports', token)).status, 401);
  await provisionDemo({ ...config, NODE_ENV: 'production' });
  assert.equal((await get(admin + '/reports', renewed.data.token)).status, 401);
  assert.equal((await post('/api/auth/login', undefined, { email, password: replacement })).status, 401);
});
