import { Fight } from '../dist-server/monster-kinds.js';
// Regression tests for the review fixes.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { trialRing, trialRoute, settleTrial } from './trial-helper.ts';
import { boot, sleep, waitFor } from './helpers.ts';
import { MONSTERS } from '../dist-server/world.js';

const { pool, player, ws, close } = await boot();
after(close);

async function enter(token: string) {
  const room = await new Client(ws).joinOrCreate('world', { token });
  const toasts: string[] = [], gains: any[] = [];
  for (const type of ['vfx', 'chat', 'syncState']) room.onMessage(type, () => {});
  room.onMessage('gain', (m) => gains.push(m));
  room.onMessage('toast', (m) => toasts.push(String(m))); room.onMessage('result', (m) => toasts.push(m.text)); // answers to one's own requests
  const self = () => room.state?.players?.get(room.sessionId);
  await waitFor(self, 'join');
  return { room, self, toasts, gains, mob: (id: any) => [...room.state.monsters.values()].find((m) => m.id === id) };
}

/** A monster's blow of 4 + 2 * level, whenever the test wants it. */
function bite(who: Awaited<ReturnType<typeof enter>>, level: number) {
  const world: any = matchMaker.getLocalRoomById(who.room.roomId), id = who.room.sessionId;
  world.monsterHit({ id: 'test-mob', fight: new Fight(), name: 'Quái thử', level, blow: 4 + 2 * level, map: who.self().map }, id, world.state.players.get(id));
}
const DEADLY = 1e6;

test('review round 2', async (t) => {
  await t.test('boss rewards: area boss gives level-based reward only', async () => {
    const boss = MONSTERS.find((m) => m.id === 'mob-8')!;
    const a = await player({ realm: 'Thiên Tượng', layer: 7, map: boss.map, x: boss.x, y: boss.y, spirit_stones: 0, cultivation: 0 });
    const one = await enter(a.token);
    one.room.send('skill', 'normal');
    await waitFor(() => !one.mob('mob-8').alive, 'mob-8 killed');
    assert.equal(one.self().spiritStones, 8 * 8);
    assert.equal(one.self().cultivation, Math.round((25 + 8 * 10) * 0.1), 'a level 8 boss is far below Thiên Tượng');
    assert.equal(one.self().honor, 10, 'area boss gives honor for solo chapter 6 progression');
    await one.room.leave();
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
    const low = await player({ realm: 'Khai Hồn', layer: 9, cultivation: 900_000 });
    const high = await player({ realm: 'Động Hư', layer: 5, cultivation: 899_999 });
    const { status, data } = await high.get('/api/extras/leaderboard');
    assert.equal(status, 200);
    const names = data.leaderboard.map((row: any) => row.name);
    const highIdx = names.indexOf(high.name);
    const lowIdx = names.indexOf(low.name);
    assert.ok(highIdx >= 0 && lowIdx >= 0, `both should appear: ${names.join(', ')}`);
    assert.ok(highIdx < lowIdx, `expected ${high.name} (Động Hư) before ${low.name} (Khai Hồn)`);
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
      realm: 'Ngưng Hồn', layer: 5, x: 619, y: 817, spirit_stones: 1000, cultivation: 0,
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
    assert.equal((await a.post('/api/social/party/invite', { name: b.name })).status, 200);
    await b.post('/api/social/party/join', { id: party.id }); // +10% cùng map (tổng +20%)

    const [one, two] = [await enter(a.token), await enter(b.token)];
    // maxHp: Ngưng Hồn (288+2*80=448) + beast (extraLv=2*15 + stage=4*5 = 50) = 498
    assert.equal(one.self().maxHp, 498, 'active beast boosts maxHp');
    (matchMaker.getLocalRoomById(one.room.roomId) as any).roll = () => 0;
    const stonesBefore = one.self().spiritStones;
    const cultBefore = one.self().cultivation;
    const vfx: any[] = [];
    one.room.onMessage('vfx', (v) => vfx.push(v));
    one.room.send('skill', 'normal');
    await waitFor(() => !one.mob('mob-0').alive, 'mob-0 killed');
    // Normal sword strike: 16 + 90% of power (62) and bonus (5 weapon + 6 title + 8 beast).
    const hit = vfx.find((v) => v.from === a.name);
    assert.equal(hit.dmg, 89, 'title and beast boost attack bonus');
    // mob-0 lv1 base 8 stones / 35 cult, +20% (guild lv3 +10%, party 2 same map +10%) => 10 / 42
    assert.equal(one.self().spiritStones - stonesBefore, 10, 'guild + party boost spirit stones');
    assert.equal(one.self().cultivation - cultBefore, 42, 'guild + party boost cultivation');
    await one.room.leave();
    await two.room.leave();
  });

  await t.test('fresh login recovers a reservation left by a failed logout save', async () => {
    const a = await player({}, { inventory: { 'Hồi Xuân Đan': 0 },
      vitals: { hp: 40, mp: 10, lastCombatAt: Date.now(), pillId: 'interrupted', pillReserved: true } });
    const one = await enter(a.token);
    assert.equal(one.self().hp, 40);
    const { state } = await a.me();
    assert.equal(state.inventory['Hồi Xuân Đan'], 1);
    assert.equal(state.vitals.pillId, undefined);
    assert.equal(state.vitals.pillReserved, undefined);
    await one.room.leave();
  });

  await t.test('the pill and full vitals commit together before logout during reload', async () => {
    const { onlineCharacters } = await import('../dist-server/character.js');
    const a = await player({}, { inventory: { 'Hồi Xuân Đan': 1 }, vitals: { hp: 40, mp: 10, lastCombatAt: Date.now() } });
    const one = await enter(a.token);
    const { maxHp, maxMp } = one.self();
    const id = (await a.me()).id;
    const session = onlineCharacters.get(id)!;
    let committed: any;
    session.reload = async () => {
      committed = (await a.me()).state;
      await one.room.leave();
      await waitFor(() => !onlineCharacters.has(id), 'logout during reload');
    };
    assert.equal((await a.post('/api/life/alchemy/use', { pill: 'Hồi Xuân Đan' })).status, 200);
    assert.equal(committed.inventory['Hồi Xuân Đan'], 0);
    assert.deepEqual([committed.vitals.hp, committed.vitals.mp], [maxHp, maxMp]);
    const again = await enter(a.token);
    assert.deepEqual([again.self().hp, again.self().mp], [maxHp, maxMp]);
    assert.equal((await a.me()).state.inventory['Hồi Xuân Đan'], 0);
    await again.room.leave();
  });

  await t.test('a committed pill survives a missing acknowledgement and repeated saves', async () => {
    const { onlineCharacters } = await import('../dist-server/character.js');
    const a = await player({}, { inventory: { 'Hồi Xuân Đan': 1 }, vitals: { hp: 40, mp: 10, lastCombatAt: Date.now() } });
    const one = await enter(a.token);
    const session = onlineCharacters.get((await a.me()).id)!;
    const prepare = session.preparePill;
    session.preparePill = id => {
      prepare(id);
      return () => { throw new Error('simulated missing commit acknowledgement'); };
    };
    assert.equal((await a.post('/api/life/alchemy/use', { pill: 'Hồi Xuân Đan' })).status, 500);
    assert.ok((await a.me()).state.vitals.pillId);
    await session.flush();
    await session.flush();
    await waitFor(() => one.self().hp === one.self().maxHp, 'reconcile the committed heal');
    const { state } = await a.me();
    assert.equal(state.inventory['Hồi Xuân Đan'], 0);
    assert.equal(state.vitals.pillId, undefined);
    assert.equal(state.vitals.mp, one.self().maxMp);
    await one.room.leave();
  });

  await t.test('a rejected pill commit preserves inventory and leaves the player wounded', async () => {
    const a = await player({}, { inventory: { 'Hồi Xuân Đan': 1 }, vitals: { hp: 40, mp: 10, lastCombatAt: Date.now() } });
    const one = await enter(a.token);
    // Fail at COMMIT, after the inventory update has succeeded inside the transaction.
    await pool.query(`
      create function reject_pill() returns trigger language plpgsql as $$
        begin raise exception 'forced pill commit failure'; end;
      $$;
      create constraint trigger reject_pill after update on characters
        deferrable initially deferred for each row
        when (old.state #>> '{inventory,Hồi Xuân Đan}' = '1' and new.state #>> '{inventory,Hồi Xuân Đan}' = '0')
        execute function reject_pill();
    `);
    try {
      assert.equal((await a.post('/api/life/alchemy/use', { pill: 'Hồi Xuân Đan' })).status, 500);
      const { state } = await a.me();
      assert.equal(state.inventory['Hồi Xuân Đan'], 1);
      assert.equal(state.vitals.hp, 40);
      assert.ok(state.vitals.mp < one.self().maxMp);
      await sleep(150); // Let the room send a state patch if it incorrectly applied the heal.
      assert.equal(one.self().hp, 40);
      assert.ok(one.self().mp < one.self().maxMp);
    } finally {
      await pool.query('drop trigger reject_pill on characters; drop function reject_pill()');
      await one.room.leave();
    }
  });

  await t.test('a lethal hit during pill deduction keeps the pill and cannot revive the victim', async () => {
    const a = await player({ realm: 'Thiên Tượng', layer: 7, map: 'battlefield', x: 800, y: 700 });
    const b = await player({ map: 'battlefield', x: 830, y: 700 }, {
      inventory: { 'Hồi Xuân Đan': 1 }, vitals: { hp: 40, mp: 10, lastCombatAt: Date.now() },
    });
    const attacker = await enter(a.token), victim = await enter(b.token);
    await pool.query(`
      create function pause_pill() returns trigger language plpgsql as $$
        begin perform pg_advisory_xact_lock(205, 254); return new; end;
      $$;
      create trigger pause_pill before update on characters for each row
        when (old.state #>> '{inventory,Hồi Xuân Đan}' = '1' and new.state #>> '{inventory,Hồi Xuân Đan}' = '0')
        execute function pause_pill();
    `);
    const gate = await pool.connect();
    try {
      await gate.query('begin; select pg_advisory_xact_lock(205, 254)');
      const use = b.post('/api/life/alchemy/use', { pill: 'Hồi Xuân Đan' });
      await waitFor(async () => (await gate.query(`
        select 1 from pg_locks where locktype = 'advisory' and not granted
          and pg_backend_pid() = any(pg_blocking_pids(pid))
      `)).rowCount, 'pill deduction blocked by the test transaction');
      attacker.room.send('skill', 'normal');
      await waitFor(() => victim.self().hp === 0, 'victim fell before the deduction finished');
      await gate.query('commit');
      assert.equal((await use).status, 400);
      assert.equal((await b.me()).state.inventory['Hồi Xuân Đan'], 1);
      await waitFor(() => victim.self().hp > 0, 'normal revival');
      assert.equal(victim.self().map, 'village');
      assert.equal(victim.self().hp, 1);
      assert.ok(victim.self().mp < victim.self().maxMp);
    } finally {
      gate.release(true);
      await pool.query('drop trigger pause_pill on characters; drop function pause_pill()');
      await Promise.all([attacker.room.leave(), victim.room.leave()]);
    }
  });

  await t.test('leaving the room and rejoining from the database preserves wounds and spent MP', async () => {
    const a = await player({ map: 'battlefield', x: 200, y: 900 }, { inventory: { 'Hồi Xuân Đan': 1 } }); // far from every monster
    const b = await player({ map: 'battlefield', x: 230, y: 900 });
    const one = await enter(a.token), two = await enter(b.token);
    one.room.send('skill', 'e');
    await waitFor(() => one.self().mp < one.self().maxMp, 'spirit power spent');
    bite(one, 10);
    await waitFor(() => one.self().hp < one.self().maxHp, 'the bite lands');
    const { hp, mp } = one.self();
    await one.room.leave();
    // Wait for server-side removal so the next join cannot take over the live session.
    await waitFor(() => !two.room.state.players.has(one.room.sessionId), 'old session removed');
    assert.equal((await a.post('/api/life/alchemy/use', { pill: 'Hồi Xuân Đan' })).status, 400);
    assert.equal((await a.me()).state.inventory['Hồi Xuân Đan'], 1, 'offline use preserves the pill');
    const again = await enter(a.token);
    assert.equal(again.self().hp, hp);
    assert.ok([mp, mp + 2].includes(again.self().mp), 'only a normal MP tick can restore MP');
    const beforeDrop = again.self().mp;
    const token = again.room.reconnectionToken;
    again.room.reconnection.enabled = false;
    await again.room.leave(false);
    await sleep(5500); // Long enough for a rest tick if the dropped player were still active.
    const dropped = two.room.state.players.get(again.room.sessionId);
    assert.equal(dropped.hp, hp);
    assert.equal(dropped.mp, undefined, 'spirit power is private');
    const back = await new Client(ws).reconnect(token);
    back.onMessage('*', () => {});
    const returned: any = await waitFor(() => back.state.players?.get(back.sessionId), 'back in the room');
    assert.ok(returned.mp >= beforeDrop && returned.mp <= beforeDrop + 4, 'five seconds offline would have restored 10 MP');
    await waitFor(() => back.state.players?.get(back.sessionId)?.hp > hp, 'rest resumes after reconnect');
    await two.room.leave();
    await back.leave();
  });

  await t.test('a defeated player lies where they fell, cannot act, and gets up in the village', async () => {
    const [a, b] = [await player({ map: 'battlefield', x: 200, y: 900 }), await player({ map: 'battlefield', x: 230, y: 900 })];
    const [one, two] = [await enter(a.token), await enter(b.token)];
    const strike = async (who: Awaited<ReturnType<typeof enter>>) => { bite(who, DEADLY); await waitFor(() => who.self().hp <= 0, 'the fall'); };
    two.room.send('skill', 'e');
    await waitFor(() => two.self().mp < two.self().maxMp, 'spent MP before defeat');
    await strike(two);
    assert.deepEqual([two.self().hp, two.self().map], [0, 'battlefield'], 'still on the battlefield');
    two.room.send('move', { x: 300, y: 900 }); two.room.send('artifact'); // walking away or healing would cancel the defeat
    await sleep(300);
    assert.deepEqual([two.self().hp, Math.round(two.self().x)], [0, 230]);
    await waitFor(() => two.self().map === 'village', 'revived in the village');
    const revivedAt = Date.now();
    assert.equal(two.self().hp, 1);
    assert.ok(two.self().mp < two.self().maxMp, 'death does not refill MP');

    // Logging in again while down moves the player to a new session, which has to get up as well.
    const c = await player({ map: 'battlefield', x: 230, y: 900 }), three = await enter(c.token);
    await strike(three);
    const again = await enter(c.token);
    await waitFor(() => again.self().map === 'village', 'the new session revived');
    assert.equal(again.self().hp, 1);

    await waitFor(() => two.self().hp > 1, 'resting in the village heals a new player', 6500);
    assert.ok(Date.now() - revivedAt >= 3800, 'no healing during the four-second delay, allowing for network patches');
    assert.equal(two.self().hp, 1 + Math.ceil(two.self().maxHp / 10));
    for (const { room } of [one, two, again]) await room.leave();
  });

  await t.test('boss telegraph: staggers red zones on maps with multiple bosses', async () => {
    const boss = MONSTERS.find((m) => m.id === 'mob-9')!;
    const a = await player({ realm: 'Chí Tôn', layer: 9, map: boss.map, x: boss.x, y: boss.y });
    const one = await enter(a.token);
    const telegraphs = [];
    one.room.onMessage('vfx', (v) => { if (v.skill === 'telegraph') telegraphs.push(v); });
    await waitFor(() => telegraphs.length >= 1, 'first boss telegraph', 5000);
    await sleep(2200);
    assert.equal(telegraphs.length, 1, 'only one boss telegraphs on the map within the gap window');
    await one.room.leave();
  });

  await t.test('healing: the answer, the number on the map and the health gained agree at the first and last realm', async () => {
    for (const [realm, e, artifact, tick] of [['Khai Hồn', 27, 49, 2], ['Chí Tôn', 329, 585, 21]] as const) {
      const a = await player({ realm, layer: realm === 'Chí Tôn' ? 9 : 1 }, { artifact: 'Phá Hồn Tiên', vitals: { hp: 20, mp: 30, lastCombatAt: Date.now() + 60_000 } }); // no resting meanwhile
      const one = await enter(a.token), answers: any[] = [], shown: any[] = [];
      one.room.onMessage('result', (m) => answers.push(m)); one.room.onMessage('vfx', (m) => { if (m.from === a.name) shown.push(m); });
      const cast = async (send: () => void, gained: number) => {
        const { hp } = one.self(), n = shown.length;
        send();
        await waitFor(() => shown.length > n && answers.length > n && one.self().hp !== hp, 'the heal');
        assert.equal(one.self().hp - hp, gained, realm);
        assert.equal(shown.at(-1).dmg, -gained, realm);
        assert.match(answers.at(-1).text, new RegExp(`hồi ${gained} HP`));
      };
      await cast(() => one.room.send('skill', 'e'), e);
      await cast(() => one.room.send('artifact'), artifact);
      const { mp } = one.self();
      await waitFor(() => one.self().mp > mp, 'spirit power tick');
      assert.equal(one.self().mp - mp, tick, realm);
      await one.room.leave();
    }
    // Nearly full: only what was missing is reported.
    const b = await player({}, { artifact: 'Phá Hồn Tiên', vitals: { hp: 142, mp: 80, lastCombatAt: Date.now() + 60_000 } });
    const two = await enter(b.token), shown: any[] = [];
    two.room.onMessage('vfx', (m) => { if (m.from === b.name) shown.push(m); });
    two.room.send('skill', 'e');
    await waitFor(() => shown.length > 0, 'the small heal');
    assert.equal(shown[0].dmg, -10);
    await two.room.leave();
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
    assert.deepEqual(await ask('artifact'), ['artifact', true]);
    assert.deepEqual(await ask('artifact'), ['artifact', false], 'still cooling down');
    assert.deepEqual(await ask('dungeon', 'enter'), ['dungeon', true]);
    assert.deepEqual(news, [], 'nothing is repeated in the log');
    assert.deepEqual(others, [], 'nobody else hears the answers');
    await one.room.leave(); await two.room.leave();
  });
});

test('chapter 3: village kills sync across sessions without advancing the desert hunt', async () => {
  const a = await player({ realm: 'Thiên Tượng', layer: 7, x: 569, y: 817 }, { stats: { kills: 4, herbs: 0 }, story: { chapter: 3, kills: 4 }, npcTalked: ['npc-liumi'] });
  const story = async () => (await a.get('/api/progression/story')).data;
  const one = await enter(a.token);
  assert.equal(one.self().kills, 4, 'kills of earlier sessions count');
  assert.deepEqual([(await story()).chapter, (await story()).claimable], [3, false]);
  await waitFor(() => one.mob('mob-0').alive, 'mob-0 alive', 15000);
  one.room.send('skill', 'normal');
  await waitFor(() => one.self().kills === 5, 'the kill reaches the client');
  assert.equal((await story()).claimable, false);
  assert.match((await story()).lack, /Xích Sa Mạc .*4\/5/);
  await one.room.leave();
  const two = await enter(a.token);
  assert.equal(two.self().kills, 5);
  assert.equal((await a.post('/api/progression/story/claim')).status, 400);
  await two.room.leave();
});

test('a read-only API call leaves the character row alone, a change is still saved and reloaded', async () => {
  const a = await player({ spirit_stones: 500 }, { stats: { kills: 7, herbs: 0 } });
  const version = async () => (await pool.query('select xmin::text v from characters where name=$1', [a.name])).rows[0].v;
  const read = async () => {
    for (const route of ['/api/progression/story', '/api/progression/tribulation', '/api/extras/quests', '/api/shop', '/api/farm']) {
      assert.equal((await a.get(route)).status, 200, route);
    }
  };

  const fresh = await version();
  await a.get('/api/extras/quests');
  assert.notEqual(await version(), fresh);
  assert.equal((await a.me()).state.quests.daily.kills, 7, 'the first read of a period stores its baseline');

  const offline = await version();
  await read();
  assert.equal(await version(), offline, 'offline');

  const one = await enter(a.token);
  await read(); // the first flush stores what joining changed
  const online = await version();
  await read();
  assert.equal(await version(), online, 'online, standing still');

  assert.equal((await a.post('/api/progression/daoanh/unlock', { name: 'Tử Mị Nhi' })).status, 200);
  assert.notEqual(await version(), online);
  assert.equal((await a.me()).spirit_stones, 340);
  await waitFor(() => one.self().spiritStones === 340, 'the room reloads the change');
  await one.room.leave();
});

test('progress survives a save that fails while the player leaves', async (t) => {
  await pool.query("create function refuse_save() returns trigger language plpgsql as $$ begin raise exception 'simulated outage'; end $$");
  const outage = (name: string) => pool.query(`create trigger outage before update on characters for each row when (old.name = '${name}') execute function refuse_save()`);
  const recover = () => pool.query('drop trigger outage on characters');
  /** Kills mob-0 in a room of its own (the third kill also drops a Thú Cốt), then leaves while the database refuses the save. */
  async function leaveDuringOutage() {
    const hero = await player({ realm: 'Thiên Tượng', layer: 7, x: 569, y: 817, spirit_stones: 50, cultivation: 0 }, { stats: { kills: 2, herbs: 0 } });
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
  const earned = [58, 4, 3, 1]; // 35 tu vi, a tenth of it for somebody who has long outgrown the monster

  await t.test('coming back waits for the unsaved part and counts it once', async () => {
    const hero = await leaveDuringOutage();
    await assert.rejects(new Client(ws).create('world', { token: hero.token }), /Chưa lưu xong tiến độ/);
    await recover();
    const back = await enter(hero.token);
    assert.deepEqual([back.self().spiritStones, back.self().cultivation], [58, 4]);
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

test('a successful tribulation leaves no cultivation, so one full bar cannot pay for two realms (issue #226)', async () => {
  const hero = await player({ layer: 9, cultivation: 60_500 }, { inventory: { 'Ngưng Khí Đan': 2 }, soulRings: [trialRing()] });
  const first = await enter(hero.token);
  assert.deepEqual((await hero.post(trialRoute)).data, { started: true, durationMs: 20_000 });
  assert.equal((await hero.post(trialRoute)).status, 400);
  await settleTrial(first.room, true);
  assert.equal((await hero.post(trialRoute)).status, 400);
  const c = await hero.me();
  assert.deepEqual([c.realm, c.layer, c.cultivation, c.state.inventory['Ngưng Khí Đan']], ['Ngưng Hồn', 1, 0, 1]);
  assert.deepEqual(c.state.soulRings, []);
  assert.deepEqual(c.state.soulAbsorbed, [trialRing()]);
  await first.room.leave();

  const later = await player({ realm: 'Ngưng Hồn', layer: 9, cultivation: 300_000 }, { soulRings: [trialRing(2)] });
  const second = await enter(later.token);
  for (const remaining of [210_000, 147_000]) {
    assert.equal((await later.post(trialRoute)).status, 200);
    await settleTrial(second.room, false);
    const after = await later.me();
    assert.deepEqual([after.realm, after.layer, after.cultivation], ['Ngưng Hồn', 9, remaining]);
    assert.ok(after.state.woundUntil > Date.now());
    assert.deepEqual(after.state.soulRings, [trialRing(2)]);
  }
  assert.equal((await later.post(trialRoute)).status, 200);
  await settleTrial(second.room, true);
  assert.deepEqual([(await later.me()).realm, (await later.me()).cultivation], ['Luyện Phách', 0]);
  await second.room.leave();
});

test('issue #420: tokenless room join, market/auction caps, idle artifact cultivation, and /upgrade rate limit', async (t) => {
  await t.test('1. joining the world room without a token is refused', async () => {
    await assert.rejects(() => new Client(ws).joinOrCreate('world', {}), /đăng nhập/);
    await assert.rejects(() => new Client(ws).joinOrCreate('world', { name: 'Khách vô danh' }), /đăng nhập/);
  });

  await t.test('2. each seller is capped at 20 open market listings and 20 open auctions', async () => {
    const seller = await player({}, { inventory: { 'Linh Thảo': 50 } });
    const listingIds: string[] = [];
    for (let i = 0; i < 20; i++) {
      const r = await seller.post('/api/economy/market/list', { item: 'Linh Thảo', price: 10 });
      assert.equal(r.status, 201, `listing #${i + 1}`);
      listingIds.push(r.data.listing.id);
    }
    const overListing = await seller.post('/api/economy/market/list', { item: 'Linh Thảo', price: 10 });
    assert.equal(overListing.status, 400);
    assert.match(overListing.data.error, /Tối đa 20 món/);
    assert.equal((await seller.post('/api/economy/market/cancel', { id: listingIds[0] })).status, 200);
    assert.equal((await seller.post('/api/economy/market/list', { item: 'Linh Thảo', price: 10 })).status, 201);

    const auctionIds: string[] = [];
    for (let i = 0; i < 20; i++) {
      const r = await seller.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 50 });
      assert.equal(r.status, 201, `auction #${i + 1}`);
      auctionIds.push(r.data.auction.id);
    }
    const overAuction = await seller.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 50 });
    assert.equal(overAuction.status, 400);
    assert.match(overAuction.data.error, /Tối đa 20 phiên/);
    assert.equal((await seller.post('/api/economy/auction/close', { id: auctionIds[0] })).status, 200);
    // An auction from before there was an end counts as over, so anybody may have it settled.
    await pool.query('update auctions set ends_at=null where id=$1', [auctionIds[1]]);
    assert.equal((await (await player()).post('/api/economy/auction/close', { id: auctionIds[1] })).status, 200);
    assert.equal((await seller.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 50 })).status, 201);
  });

  await t.test('3. Nghịch Mệnh Châu gives no cultivation while idle, only after recent combat', async () => {
    const mob = MONSTERS.find((m) => m.map === 'village')!;
    const a = await player({ map: 'village', x: 2200, y: 986, cultivation: 0 });
    const one = await enter(a.token);
    one.room.send('artifact');
    await waitFor(() => one.toasts.some((m) => m.includes('cần vừa giao tranh')), 'idle artifact message');
    assert.equal(one.self().cultivation, 0);

    // Move next to a monster, strike it, reset artifact cooldown, and use artifact again.
    const world: any = matchMaker.getLocalRoomById(one.room.roomId);
    const me = world.state.players.get(one.room.sessionId);
    me.x = mob.x; me.y = mob.y;
    one.room.send('skill', 'normal');
    await waitFor(() => me.lastCombatAt > 0, 'in combat');
    const before = me.cultivation;
    world.cooldowns.get(one.room.sessionId)?.delete('artifact');
    one.room.send('artifact');
    await waitFor(() => one.self().cultivation === before + 10, 'artifact grants +10 cultivation after combat');
    await one.room.leave();
  });

  await t.test('5. /api/auth/upgrade is rate-limited per account before password hashing', async () => {
    const taken = await player();
    assert.equal((await taken.post('/api/auth/upgrade', { email: 'taken-upgrade@example.test', password: 'password123' })).status, 200);
    const spammer = await player();
    for (let i = 0; i < 10; i++) {
      const r = await spammer.post('/api/auth/upgrade', { email: 'taken-upgrade@example.test', password: 'password123' });
      assert.equal(r.status, 409, `attempt #${i + 1}`);
    }
    const blocked = await spammer.post('/api/auth/upgrade', { email: 'taken-upgrade@example.test', password: 'password123' });
    assert.equal(blocked.status, 429);
  });
});

test('dropping the last origin leaves a mark that keeps its section on the panel (issue #431)', async () => {
  const hero = await player();
  const origin = () => hero.post('/api/extras/cultivation/origin', { name: 'Kim' });
  assert.equal((await origin()).status, 200);
  assert.equal((await origin()).status, 200);
  const { state } = await hero.me();
  assert.deepEqual(state.origins, []);
  assert.equal(state.originsUsed, true);
});
