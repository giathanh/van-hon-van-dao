// The looks chosen when a character is made (issue #149).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { Client, type Room } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';
import { APPEARANCE, appearanceOf } from '../dist-server/appearance.js';

const DEFAULT = { hair: 'toc-1', face: 'mat-1', robe: 'goc' }, CHOSEN = { hair: 'toc-2', face: 'mat-2', robe: 'cham' };
let app: any, n = 0;
before(async () => { app = await boot(); });
after(async () => { await app.close(); });

const make = async (extra: Record<string, unknown> = {}, token?: string) => {
  token ??= (await app.post('/api/auth/guest')).data.token;
  const name = `Dung Mao ${++n}`;
  return { token, name, made: await app.post('/api/auth/character', token, { name, gender: 'nữ', weapon: 'Cung', ...extra }) };
};
const read = async (token?: string) => (await app.get('/api/auth/character', token)).data.character;

test('the default is the first choice, and junk in a save falls back to it', () => {
  assert.deepEqual(Object.values(APPEARANCE).map(choices => choices.length), [2, 2, 3]);
  assert.deepEqual(appearanceOf(undefined), DEFAULT);
  assert.deepEqual(appearanceOf({ hair: 'constructor', face: 5, robe: 'cham' }), { ...DEFAULT, robe: 'cham' });
});

test('all 24 combinations survive creation and a separate read', async () => {
  const choices = new Set<string>();
  for (const gender of ['nam', 'nữ']) for (const hair of APPEARANCE.hair)
    for (const face of APPEARANCE.face) for (const robe of APPEARANCE.robe) {
      const appearance = { hair, face, robe };
      const { made, token } = await make({ gender, ...appearance });
      assert.equal(made.status, 201);
      for (const character of [made.data.character, await read(token)]) {
        assert.equal(character.gender, gender);
        assert.deepEqual(character.state.appearance, appearance);
      }
      choices.add(JSON.stringify([gender, hair, face, robe]));
    }
  assert.equal(choices.size, 24);
});

test('the choices are kept through an upgrade and a new login', async () => {
  const { token, made } = await make(CHOSEN), account = { email: 'dung-mao@test.local', password: 'test12345' };
  assert.equal(made.status, 201);
  assert.deepEqual((await read(token)).state.appearance, CHOSEN);
  assert.equal((await app.post('/api/auth/upgrade', token, account)).status, 200);
  const again = (await app.post('/api/auth/login', undefined, account)).data.token;
  assert.deepEqual((await read(again)).state.appearance, CHOSEN);
});

test('missing choices take the default', async () => {
  for (const some of [{}, { hair: 'toc-2' }, { face: 'mat-2', robe: 'xanh-ngoc' }]) {
    const { token, made } = await make(some);
    assert.equal(made.status, 201);
    assert.deepEqual((await read(token)).state.appearance, { ...DEFAULT, ...some });
  }
});

test('an unknown choice is refused and makes no character', async () => {
  const refusals: [Record<string, unknown>, RegExp][] = [[{ hair: 'toc-9' }, /Kiểu tóc/], [{ face: 1 }, /Khuôn mặt/], [{ robe: null }, /Màu áo/], [{ robe: ['cham'] }, /Màu áo/], [{ hair: 'constructor' }, /Kiểu tóc/]];
  for (const [bad, says] of refusals) {
    const { token, made } = await make(bad);
    assert.equal(made.status, 400, JSON.stringify(bad));
    assert.match(made.data.error, says);
    assert.equal(await read(token), null);
  }
});

test('a second creation is refused and changes nothing', async () => {
  const { token } = await make(CHOSEN);
  assert.equal((await make(DEFAULT, token)).made.status, 409);
  assert.deepEqual((await read(token)).state.appearance, CHOSEN);
});

test('a character made before there was a choice plays on with the default', async () => {
  const p = await app.player(), old = { inventory: { 'Linh Thảo': 7 }, daoAnh: ['Lâm Nghịch'], fashion: { owned: ['y-hong'], worn: { y: 'y-hong' } } };
  await app.pool.query('update characters set state=$2 where name=$1', [p.name, JSON.stringify(old)]);
  assert.deepEqual((await p.get('/api/auth/character')).data.character.state, { ...old, appearance: DEFAULT });
  const room = await new Client(app.ws).joinOrCreate('world', { token: p.token });
  room.onMessage('*', () => {});
  const me = await waitFor(() => room.state.players?.get(room.sessionId), 'the old character on the map');
  assert.deepEqual([me.hair, me.face, me.robe, me.look], ['toc-1', 'mat-1', 'goc', 'y:y-hong']);
  await room.leave();
});

test('others on the map see the choices, also after a reconnection, and the stats stay', async t => {
  const [plain, chosen] = await Promise.all([make({ gender: 'nam' }), make(CHOSEN)]);
  await app.pool.query('update characters set spirit_stones=200 where name=$1', [chosen.name]);
  const track = (room: Room<any>) => {
    t.after(async () => { if (room.connection.isOpen) await room.leave(); });
    room.onMessage('*', () => {});
    return room;
  };
  const join = async (token?: string) => {
    assert.ok(token);
    return track(await new Client(app.ws).joinOrCreate('world', { token }));
  };
  const ra = await join(chosen.token), rb = await join(plain.token);
  const seen = (id: string) => rb.state.players?.get(id), looks = (p: any) => ({ hair: p.hair, face: p.face, robe: p.robe });
  // Each connection receives its own StateView patch independently.
  const bothReady = (a: Room<any>) => seen(a.sessionId) && seen(rb.sessionId)
    && a.state.players?.get(a.sessionId) && a.state.players.get(rb.sessionId);
  await waitFor(() => bothReady(ra), 'both clients see both players');
  assert.deepEqual(looks(seen(ra.sessionId)), CHOSEN);
  assert.deepEqual(looks(seen(rb.sessionId)), DEFAULT);
  const stats = (p: any) => [p.maxHp, p.maxMp, p.speed, p.bonus, p.power, p.weapon, p.look];
  assert.deepEqual(stats(ra.state.players.get(ra.sessionId)), stats(seen(rb.sessionId))); // each from its own client: some are private

  assert.equal(seen(ra.sessionId).gender, 'nữ');
  assert.equal(ra.state.players.get(rb.sessionId).gender, 'nam');
  assert.equal((await app.post('/api/extras/fashion/buy', chosen.token, { id: 'y-hong' })).status, 200);
  await waitFor(() => seen(ra.sessionId).look === 'y:y-hong', 'the robe reaches the observer');
  assert.deepEqual(looks(seen(ra.sessionId)), CHOSEN);
  assert.equal((await app.post('/api/progression/daoanh/activate', chosen.token, { name: 'Uyển Nhi' })).status, 200);
  await waitFor(() => seen(ra.sessionId).daoAnh === 'Uyển Nhi', 'the observer sees the form');

  const rejoined = await join(chosen.token); // takes the old session over
  await waitFor(() => bothReady(rejoined), 'the player back on the map');
  assert.deepEqual(looks(seen(rejoined.sessionId)), CHOSEN);

  const back = rejoined.reconnectionToken; // a dropped line inside the grace period
  rejoined.reconnection.enabled = false;
  await rejoined.leave(false);
  const again = track(await new Client(app.ws).reconnect(back));
  const self = () => again.state.players?.get(again.sessionId), other = () => seen(again.sessionId);
  await waitFor(() => bothReady(again), 'both players after reconnection');
  assert.deepEqual(looks(again.state.players.get(rb.sessionId)), DEFAULT);
  for (const p of [self(), other()]) {
    assert.deepEqual(looks(p), CHOSEN);
    assert.equal(p.look, 'y:y-hong');
    assert.equal(p.daoAnh, 'Uyển Nhi');
  }
  assert.equal((await app.post('/api/progression/daoanh/deactivate', chosen.token)).status, 200);
  assert.equal((await app.post('/api/extras/fashion/wear', chosen.token, { id: 'y-hong' })).status, 200);
  await waitFor(() => [self(), other()].every(p => p.look === '' && p.daoAnh === ''), 'both clients see the original body');
  for (const p of [self(), other()]) assert.deepEqual(looks(p), CHOSEN);
  assert.deepEqual((await read(chosen.token)).state.appearance, CHOSEN);
});
