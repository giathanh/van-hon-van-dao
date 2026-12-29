// Integration tests for onboarding persistence, skip, reload, existing-character exclusion, and owner-only sync (issue #238).
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';
import { ONBOARDING_DONE, ONBOARDING_STEPS } from '../dist-server/onboarding-rules.js';

const { pool, post, player, ws, close } = await boot();
after(close);

test('onboarding persistence and WorldRoom sync', async (t) => {
  const join = async (token: string) => {
    const room = await new Client(ws).joinOrCreate<any>('world', { token });
    for (const type of ['vfx', 'toast', 'result', 'chat', 'syncState', 'gain', 'chatContacts']) room.onMessage(type, () => {});
    const me = () => room.state?.players?.get(room.sessionId);
    await waitFor(me, 'state sync after join');
    return { room, me };
  };

  await t.test('newly created character starts at step 0 with a starter Hồi Xuân Đan', async () => {
    const a = await player();
    const row = await a.me();
    assert.equal(row.onboarding_step, 0);
    assert.equal(row.state.inventory['Hồi Xuân Đan'], 1);

    const status = await a.get('/api/progression/onboarding');
    assert.equal(status.status, 200);
    assert.deepEqual(status.data, { step: 0, current: 'move', total: ONBOARDING_DONE, done: false });

    const { room, me } = await join(a.token);
    assert.equal(me().onboardingStep, 0);
    await room.leave();
  });

  await t.test('existing characters inserted without onboarding_step default to done and never see the tutorial', async () => {
    const { data: { token } } = await post('/api/auth/guest');
    const user = (await pool.query('select id from users order by created_at desc limit 1')).rows[0];
    // Simulates a row created before the migration or via direct insert (like demo.ts)
    await pool.query(
      `insert into characters(user_id,name,gender,weapon,state) values($1,$2,'nam','Kiếm',$3)`,
      [user.id, 'Legacy Hero', JSON.stringify({ inventory: { 'Linh Thảo': 1 } })],
    );
    const status = await fetch(`http://127.0.0.1:${new URL(ws).port}/api/progression/onboarding`, {
      headers: { authorization: 'Bearer ' + token },
    });
    assert.equal(status.status, 200);
    assert.deepEqual(await status.json(), { step: ONBOARDING_DONE, current: null, total: ONBOARDING_DONE, done: true });

    const { room, me } = await join(token);
    assert.equal(me().onboardingStep, ONBOARDING_DONE);
    await room.leave();
  });

  await t.test('step progression persists across room rejoin and finishes at step 6', async () => {
    const a = await player();
    const first = await join(a.token);
    assert.equal(first.me().onboardingStep, 0);

    // Invalid payloads are rejected
    for (const bad of [{}, { step: 'invalid' }, { step: '__proto__' }, { skip: false }]) {
      assert.equal((await a.post('/api/progression/onboarding', bad)).status, 400);
    }

    // Advance first three steps and verify live room sync
    for (let i = 0; i < 3; i++) {
      const res = await a.post('/api/progression/onboarding', { step: ONBOARDING_STEPS[i] });
      assert.equal(res.status, 200);
      assert.equal(res.data.step, i + 1);
      await waitFor(() => first.me().onboardingStep === i + 1, `live sync step ${i + 1}`);
    }

    // Duplicate earlier steps never roll progress back
    const dup = await a.post('/api/progression/onboarding', { step: 'move' });
    assert.equal(dup.data.step, 3);
    await first.room.leave();

    // Simulate page reload by joining fresh: progress stays at step 3 (pill)
    const second = await join(a.token);
    assert.equal(second.me().onboardingStep, 3);

    // Finish remaining steps
    for (let i = 3; i < ONBOARDING_STEPS.length; i++) {
      const res = await a.post('/api/progression/onboarding', { step: ONBOARDING_STEPS[i] });
      assert.equal(res.status, 200);
      assert.equal(res.data.step, i + 1);
    }
    await waitFor(() => second.me().onboardingStep === ONBOARDING_DONE, 'live sync done');
    await second.room.leave();

    // Rejoin again: remains completed permanently
    const third = await join(a.token);
    assert.equal(third.me().onboardingStep, ONBOARDING_DONE);
    await third.room.leave();
  });

  await t.test('out-of-order step delivery advances monotonically without stalling progress', async () => {
    const a = await player();
    assert.equal((await a.post('/api/progression/onboarding', { step: 'move' })).data.step, 1);
    assert.equal((await a.post('/api/progression/onboarding', { step: 'talk' })).data.step, 2);

    // Simulate pill arriving before attack (e.g. concurrent early-pill requests or dropped earlier save)
    const pillFirst = await a.post('/api/progression/onboarding', { step: 'pill' });
    assert.equal(pillFirst.status, 200);
    assert.equal(pillFirst.data.step, 4);

    // Late attack arrival is idempotent and never rolls progress back
    const lateAttack = await a.post('/api/progression/onboarding', { step: 'attack' });
    assert.equal(lateAttack.status, 200);
    assert.equal(lateAttack.data.step, 4);

    // Reloading continues from step 4 (bag)
    const { room, me } = await join(a.token);
    assert.equal(me().onboardingStep, 4);
    await room.leave();
  });

  await t.test('skip completes onboarding at any step and persists across reload', async () => {
    const a = await player();
    assert.equal((await a.post('/api/progression/onboarding', { step: 'move' })).data.step, 1);
    const skipped = await a.post('/api/progression/onboarding', { skip: true });
    assert.equal(skipped.status, 200);
    assert.deepEqual(skipped.data, { step: ONBOARDING_DONE, current: null, total: ONBOARDING_DONE, done: true });

    // Cannot reopen after skipping
    const retry = await a.post('/api/progression/onboarding', { step: 'talk' });
    assert.equal(retry.data.step, ONBOARDING_DONE);

    const { room, me } = await join(a.token);
    assert.equal(me().onboardingStep, ONBOARDING_DONE);
    await room.leave();
  });

  await t.test('onboardingStep is owner-only (@view(OWNER)) and not exposed to other players on the same map', async () => {
    const a = await player();
    const b = await player();
    const sa = await join(a.token);
    const sb = await join(b.token);
    await waitFor(() => sa.room.state.players.size >= 2, 'both players visible on village');
    const seenByA = sa.room.state.players.get(sb.room.sessionId);
    assert.ok(seenByA, 'player A sees player B');
    // Colyseus omits @view(OWNER) fields for other clients, leaving them undefined on non-owner player instances.
    assert.equal(seenByA.onboardingStep, undefined);
    assert.equal(sb.me().onboardingStep, 0);
    await sa.room.leave();
    await sb.room.leave();
  });
});
