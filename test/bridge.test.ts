// The nine bridges belong to Chí Tôn; those crossed earlier, when every realm could, are kept but do not rank.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { boot } from './helpers.ts';

const { player, close } = await boot();
after(close);
const cross = (hero: Awaited<ReturnType<typeof player>>) => hero.post('/api/extras/cultivation/bridge');

test('a low realm crosses no bridge and pays nothing', async () => {
  const a = await player({ realm: 'Khai Hồn', cultivation: 5000 });
  const { status, data } = await cross(a);
  assert.equal(status, 400);
  assert.match(data.error, /Cần cảnh giới Chí Tôn \(hiện Khai Hồn\)/);
  const { cultivation, state } = await a.me();
  assert.deepEqual([cultivation, state.bridge ?? 0], [5000, 0]);
});

test('Chí Tôn needs the cultivation, and the ninth bridge leads to the ninth layer', async () => {
  const a = await player({ realm: 'Chí Tôn', cultivation: 3_110_007 }, { bridge: 7 });
  assert.equal((await cross(a)).data.bridge, 8, 'bridges crossed early are kept');
  assert.match((await cross(a)).data.error, /Cần 1\.646\.475 tu vi để vượt cầu 9 \(hiện 1\.646\.474\)/);
  const b = await player({ realm: 'Chí Tôn', cultivation: 1_646_475 }, { bridge: 8 });
  assert.equal((await cross(b)).data.realm, 'Chí Tôn');
  assert.equal((await b.me()).layer, 9);
  assert.match((await cross(b)).data.error, /Đã vượt đủ 9 cầu/);
});

test('ranking: early bridges count only once the realm is reached', async () => {
  const early = await player({ realm: 'Thiên Tượng', layer: 7 }, { bridge: 8 }), top = await player({ realm: 'Chí Tôn' }), one = await player({ realm: 'Chí Tôn' }, { bridge: 1 });
  const { leaderboard } = (await early.get('/api/extras/leaderboard')).data;
  const rank = (hero: typeof early) => leaderboard.findIndex((x: any) => x.name === hero.name);
  assert.ok(rank(one) < rank(top) && rank(top) < rank(early), JSON.stringify(leaderboard));
  assert.equal(leaderboard[rank(early)].bridge, 0);
  assert.equal((await early.me()).state.bridge, 8, 'nothing is taken away');
});
