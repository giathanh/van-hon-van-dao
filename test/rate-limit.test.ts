// The limit on /api/*: per account when signed in, per address otherwise. /health stays open.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { boot } from './helpers.ts';

const { post, get, player, pool, close } = await boot();
after(close);
const MAX = 300; // API_MAX in src/server/auth.ts
const burst = async (n: number, ask: () => Promise<{ status: number; data: any }>) => {
  const answers: Awaited<ReturnType<typeof ask>>[] = [];
  // 50 at a time: more new connections at once overflow the listen queue of the system, which resets them.
  while (answers.length < n) answers.push(...await Promise.all(Array.from({ length: Math.min(50, n - answers.length) }, ask)));
  return { refused: answers.filter((r) => r.status === 429), codes: new Set(answers.map((r) => r.status)) };
};

test('too many API calls are refused', async (t) => {
  const a = await player(), b = await player();

  await t.test('one account: the rest of the burst gets 429 in Vietnamese, another account on the same address plays on', async () => {
    const { refused, codes } = await burst(MAX + 50, () => a.get('/api/progression/story'));
    assert.deepEqual([...codes].sort(), [200, 429]);
    assert.ok(refused.length >= 50, `${refused.length} refused`); // creating the character already used one
    assert.equal(refused[0].data.error, 'Thao tác quá nhanh, vui lòng đợi vài giây');
    assert.equal((await b.get('/api/progression/story')).status, 200);
  });

  await t.test('a login that was ended does not use up the limit of its account', async () => {
    await pool.query('update users set token_version=token_version+1 where id=(select user_id from characters where name=$1)', [b.name]);
    const { codes } = await burst(MAX + 50, () => b.get('/api/progression/story'));
    assert.deepEqual([...codes].sort(), [401, 429]);
    const { signToken } = await import('../dist-server/auth.js' as string);
    const { user_id } = await b.me();
    assert.equal((await get('/api/progression/story', signToken(user_id, 1))).status, 200);
  });

  await t.test('without a login the address counts, also with a forged token and on unknown routes', async () => {
    const { refused } = await burst(MAX + 50, () => get('/api/nothing', 'forged.token'));
    assert.ok(refused.length >= 50, `${refused.length} refused`);
    assert.equal((await post('/api/auth/guest')).status, 429);
  });

  await t.test('/health is never limited', async () => {
    assert.deepEqual([...(await burst(MAX + 50, () => get('/health'))).codes], [200]);
  });
});
