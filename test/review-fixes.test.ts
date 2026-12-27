// Regression tests for the review fixes.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const { pool, player, ws, close } = await boot();
after(close);

async function enter(token?: string) {
  const room = await new Client(ws).joinOrCreate('world', token ? { token } : { name: 'Khách thử' });
  const toasts: string[] = [], gains: any[] = [];
  for (const type of ['vfx', 'chat', 'syncState']) room.onMessage(type, () => {});
  room.onMessage('gain', (m) => gains.push(m));
  room.onMessage('toast', (m) => toasts.push(String(m))); room.onMessage('result', (m) => toasts.push(m.text)); // answers to one's own requests
  const self = () => room.state?.players?.get(room.sessionId);
  await waitFor(self, 'join');
  return { room, self, toasts, gains, mob: (id: any) => [...room.state.monsters].find((m) => m.id === id) };
}

test('review round 2', async (t) => {
  await t.test('boss rewards: area boss gives level-based reward only, world boss shares 600/300', async () => {
    // mob-8 (Sa Hạt) lv8 hp360 boss:true at battlefield (1250, 600)
    const a = await player({ realm: 'Không Kiếp', map: 'battlefield', x: 1250, y: 600, spirit_stones: 0, cultivation: 0 });
    const one = await enter(a.token);
    one.room.send('skill', 'normal');
    await waitFor(() => !one.mob('mob-8').alive, 'mob-8 killed');
    assert.equal(one.self().spiritStones, 8 * 8);
    assert.equal(one.self().cultivation, 25 + 8 * 10);
    assert.equal(one.self().honor, 10, 'area boss gives honor for solo chapter 6 progression');
    await one.room.leave();

    // world-boss lv18 hp2500 at sea (800, 500)
    const b = await player({ realm: 'Đạp Thiên', map: 'sea', x: 800, y: 500, spirit_stones: 0, cultivation: 0 });
    const two = await enter(b.token);
    two.room.send('worldBoss');
    await waitFor(() => two.mob('world-boss')?.alive, 'world-boss spawned');
    await waitFor(async () => {
      if (!two.mob('world-boss').alive) return true;
      two.room.send('skill', 'normal');
      await sleep(500);
      return !two.mob('world-boss').alive;
    }, 'world-boss killed', 15000);
    assert.equal(two.self().spiritStones, 18 * 8 + 600);
    assert.equal(two.self().cultivation, 25 + 18 * 10 + 300);
    const paid = (key: string) => two.gains.reduce((sum, m) => sum + m[key], 0);
    assert.deepEqual([paid('stones'), paid('cultivation'), two.gains.filter((m) => m.kill).length], [18 * 8 + 600, 25 + 18 * 10 + 300, 1], 'the gain messages add up to what was paid');
    assert.equal(two.self().honor, 30, 'world boss shares honor by damage');
    await two.room.leave();
  });

  await t.test('dungeon cooldown: leaving without opening chest still triggers cooldown', async () => {
    const a = await player({ map: 'sea', x: 500, y: 500 });
    const one = await enter(a.token);
    one.room.send('dungeon', 'enter');
    await waitFor(() => one.self().map.startsWith('bicanh:'), 'entered dungeon');
    one.room.send('dungeon', 'leave');
    await waitFor(() => one.self().map === 'sea', 'left dungeon');
    one.room.send('dungeon', 'enter');
    await waitFor(() => one.toasts.some((m) => m.includes('đang hồi phục')), 're-enter blocked by cooldown');
    await one.room.leave();
  });

  await t.test('title Đạo Tâm Kiên Định: achievable after completing all 4 hóa phàm experiences', async () => {
    const a = await player();
    for (const experience of ['Làm thợ điêu khắc', 'Mở quán trà', 'Dạy học sơn thôn', 'Ngắm tuyết hóa phàm']) {
      assert.equal((await a.post('/api/extras/cultivation/hoapham', { experience })).status, 200);
    }
    const claimed = await a.post('/api/extras/achievements/claim');
    assert.equal(claimed.status, 200);
    assert.equal(claimed.data.titles.includes('Đạo Tâm Kiên Định'), true);
  });

  await t.test('leaderboard: ranks higher realm above lower realm with more cultivation', async () => {
    const low = await player({ realm: 'Ngưng Khí', layer: 15, cultivation: 900_000 });
    const high = await player({ realm: 'Thiên Tôn', layer: 1, cultivation: 899_999 });
    const { status, data } = await high.get('/api/extras/leaderboard');
    assert.equal(status, 200);
    const names = data.leaderboard.map((row: any) => row.name);
    const highIdx = names.indexOf(high.name);
    const lowIdx = names.indexOf(low.name);
    assert.ok(highIdx >= 0 && lowIdx >= 0, `both should appear: ${names.join(', ')}`);
    assert.ok(highIdx < lowIdx, `expected ${high.name} (Thiên Tôn) before ${low.name} (Ngưng Khí)`);
  });

  await t.test('artifact equip: switches artifact and persists to DB', async () => {
    const a = await player();
    const one = await enter(a.token);
    one.room.send('equipArtifact', 'Phá Hồn Tiên');
    await waitFor(() => one.self().artifact === 'Phá Hồn Tiên', 'artifact updated in room');
    await waitFor(async () => (await a.me()).state.artifact === 'Phá Hồn Tiên', 'artifact saved to DB');
    await one.room.leave();
  });

  await t.test('system bonuses: active beast, title, guild level and party boost stats and rewards', async () => {
    const a = await player({
      realm: 'Kết Đan', x: 619, y: 817, spirit_stones: 1000, cultivation: 0,
    }, {
      title: 'Chiến Thần',
      beasts: [{ name: 'Văn Thú', stage: 'Trưởng thành', level: 3, intimacy: 100 }],
      activeBeast: 'Văn Thú',
      equipment: { weapon: { name: 'Thanh Phong Kiếm', grade: 'Phàm Khí', plus: 0, atk: 5 } },
    });
    const b = await player({ map: 'village', x: 2200, y: 986 });
    const { data: { guild } } = await a.post('/api/social/guild/create', { name: 'Bang Bonus' });
    await pool.query('update guilds set level=3 where id=$1', [guild.id]); // +10%
    const { data: { party } } = await a.post('/api/social/party/create');
    await b.post('/api/social/party/join', { id: party.id }); // +10% cùng map (tổng +20%)

    const [one, two] = [await enter(a.token), await enter(b.token)];
    // maxHp: Kết Đan (288+2*80=448) + beast (extraLv=2*15 + stage=4*5 = 50) = 498
    assert.equal(one.self().maxHp, 498, 'active beast boosts maxHp');
    const stonesBefore = one.self().spiritStones;
    const cultBefore = one.self().cultivation;
    const vfx: any[] = [];
    one.room.onMessage('vfx', (v) => vfx.push(v));
    one.room.send('skill', 'normal');
    await waitFor(() => !one.mob('mob-0').alive, 'mob-0 killed');
    // dmg = 16 + power(62) + bonus(5 weapon + 6 title + 8 beast = 19) = 97
    const hit = vfx.find((v) => v.from === a.name);
    assert.equal(hit.dmg, 97, 'title and beast boost attack bonus');
    // mob-0 lv1 base 8 stones / 35 cult, +20% (guild lv3 +10%, party 2 same map +10%) => 10 / 42
    assert.equal(one.self().spiritStones - stonesBefore, 10, 'guild + party boost spirit stones');
    assert.equal(one.self().cultivation - cultBefore, 42, 'guild + party boost cultivation');
    await one.room.leave();
    await two.room.leave();
  });

  await t.test('a defeated player lies where they fell, cannot act, and gets up in the village', async () => {
    const [a, b] = [await player({ realm: 'Không Kiếp', map: 'battlefield', x: 800, y: 700 }), await player({ map: 'battlefield', x: 830, y: 700 })];
    const [one, two] = [await enter(a.token), await enter(b.token)];
    const strike = async (who: { self: () => any }) => waitFor(() => { one.room.send('skill', 'normal'); return who.self().hp <= 0; }, 'the fall');
    await strike(two);
    assert.deepEqual([two.self().hp, two.self().map], [0, 'battlefield'], 'still on the battlefield');
    two.room.send('move', { x: 900, y: 700 }); two.room.send('artifact'); // walking away or healing would cancel the defeat
    await sleep(300);
    assert.deepEqual([two.self().hp, Math.round(two.self().x)], [0, 830]);
    await waitFor(() => two.self().map === 'village' && two.self().hp === two.self().maxHp, 'revived in the village');

    // Logging in again while down moves the player to a new session, which has to get up as well.
    const c = await player({ map: 'battlefield', x: 830, y: 700 }), three = await enter(c.token);
    await strike(three);
    const again = await enter(c.token);
    await waitFor(() => again.self().map === 'village' && again.self().hp === again.self().maxHp, 'the new session revived');
    for (const { room } of [one, two, again]) await room.leave();
  });

  await t.test('boss telegraph: staggers red zones on maps with multiple bosses', async () => {
    const a = await player({ realm: 'Đạp Thiên', map: 'sea', x: 820, y: 560 });
    const one = await enter(a.token);
    const telegraphs = [];
    one.room.onMessage('vfx', (v) => { if (v.skill === 'telegraph') telegraphs.push(v); });
    await waitFor(() => telegraphs.length >= 1, 'first boss telegraph', 5000);
    await sleep(2200);
    assert.equal(telegraphs.length, 1, 'only one boss telegraphs on the map within the gap window');
    await one.room.leave();
  });

  await t.test('room requests are answered to the asker with their outcome, not as chat lines', async () => {
    const [a, b] = [await player({ map: 'sea', x: 200, y: 200 }), await player()];
    const one = await enter(a.token), two = await enter(b.token);
    const answers: any[] = [], news: any[] = [], others: any[] = [];
    one.room.onMessage('result', (m) => answers.push(m)); one.room.onMessage('toast', (m) => news.push(m));
    two.room.onMessage('result', (m) => others.push(m));
    const ask = async (type: string, payload?: unknown) => {
      const n = answers.length;
      one.room.send(type, payload);
      await waitFor(() => answers.length > n, `answer to ${type}`);
      const { action, ok } = answers.at(-1);
      return [action, ok];
    };
    assert.deepEqual(await ask('dungeon', 'chest'), ['dungeon', false]);
    assert.deepEqual(await ask('equipArtifact', 'Phong Tiên Ấn'), ['equipArtifact', true]);
    assert.deepEqual(await ask('equipArtifact', 'constructor'), ['equipArtifact', false]);
    assert.deepEqual(await ask('pvp'), ['pvp', true]);
    assert.deepEqual(await ask('artifact'), ['artifact', true]);
    assert.deepEqual(await ask('artifact'), ['artifact', false], 'still cooling down');
    assert.deepEqual(await ask('dungeon', 'enter'), ['dungeon', true]);
    assert.deepEqual(news, [], 'nothing is repeated in the log');
    assert.deepEqual(others, [], 'nobody else hears the answers');
    await one.room.leave(); await two.room.leave();
  });
});

test('chapter 3: the synced kill count is the one the reward is checked against, also after a reload', async () => {
  const a = await player({ realm: 'Không Kiếp', x: 569, y: 817 }, { stats: { kills: 4, herbs: 0 }, story: { chapter: 3 } });
  const story = async () => (await a.get('/api/progression/story')).data;
  const one = await enter(a.token);
  assert.equal(one.self().kills, 4, 'kills of earlier sessions count');
  assert.deepEqual([(await story()).chapter, (await story()).claimable], [3, false]);
  await waitFor(() => one.mob('mob-0').alive, 'mob-0 alive', 15000);
  one.room.send('skill', 'normal');
  await waitFor(() => one.self().kills === 5, 'the kill reaches the client');
  assert.equal((await story()).claimable, true);
  await one.room.leave();
  const two = await enter(a.token);
  assert.equal(two.self().kills, 5);
  await two.room.leave();
});

test('progress survives a save that fails while the player leaves', async (t) => {
  await pool.query("create function refuse_save() returns trigger language plpgsql as $$ begin raise exception 'simulated outage'; end $$");
  const outage = (name: string) => pool.query(`create trigger outage before update on characters for each row when (old.name = '${name}') execute function refuse_save()`);
  const recover = () => pool.query('drop trigger outage on characters');
  /** Kills mob-0 in a room of its own (the third kill also drops a Thú Cốt), then leaves while the database refuses the save. */
  async function leaveDuringOutage() {
    const hero = await player({ realm: 'Không Kiếp', x: 569, y: 817, spirit_stones: 50, cultivation: 0 }, { stats: { kills: 2, herbs: 0 } });
    const room = await new Client(ws).create('world', { token: hero.token });
    const gains: any[] = [];
    room.onMessage('*', () => {}); room.onMessage('gain', (m) => gains.push(m));
    await waitFor(() => room.state?.players?.get(room.sessionId), 'join');
    await outage(hero.name);
    room.send('skill', 'normal');
    await waitFor(() => gains.length, 'mob-0 killed');
    await room.leave();
    assert.deepEqual(await saved(hero), [50, 0, 2, 0], 'nothing was written during the outage');
    return hero;
  }
  const saved = async (hero: Awaited<ReturnType<typeof player>>) => {
    const c = await hero.me();
    return [c.spirit_stones, c.cultivation, c.state.stats.kills, c.state.inventory?.['Thú Cốt'] ?? 0];
  };
  const earned = [58, 35, 3, 1];

  await t.test('coming back waits for the unsaved part and counts it once', async () => {
    const hero = await leaveDuringOutage();
    await assert.rejects(new Client(ws).create('world', { token: hero.token }), /Chưa lưu xong tiến độ/);
    await recover();
    const back = await enter(hero.token);
    assert.deepEqual([back.self().spiritStones, back.self().cultivation], [58, 35]);
    assert.deepEqual(await saved(hero), earned);
    await back.room.leave();
    await sleep(1000); // a background retry must find nothing left to write
    assert.deepEqual(await saved(hero), earned);
  });

  await t.test('the server saves it by itself when the player stays away', async () => {
    const hero = await leaveDuringOutage();
    await recover();
    await waitFor(async () => (await saved(hero))[0] !== 50, 'background save');
    assert.deepEqual(await saved(hero), earned);
  });
});

test('village layout migration relocates only legacy villagers and only once', async () => {
  const { ensureSchema } = await import('../dist-server/db.js');
  const { VILLAGE_SPAWN } = await import('../dist-server/map-size.js');
  const local = await player({ x: 325, y: 445 });
  const away = await player({ map: 'sect', x: 723, y: 504 });
  const position = async (account: any) => {
    const { x, y } = await account.me();
    return { x, y };
  };
  await pool.query('alter table characters alter column x set default 800, alter column y set default 620');
  await ensureSchema(1);
  assert.deepEqual(await position(local), VILLAGE_SPAWN);
  assert.deepEqual(await position(away), { x: 723, y: 504 });
  const newcomer = await player();
  assert.deepEqual(await position(newcomer), VILLAGE_SPAWN);
  await pool.query('update characters set x=530, y=910 where name=$1', [local.name]);
  await ensureSchema(1);
  assert.deepEqual(await position(local), { x: 530, y: 910 });
});
