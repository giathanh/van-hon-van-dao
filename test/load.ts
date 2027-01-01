// Load test nhẹ: N client (mặc định 20) join cùng 1 WorldRoom, move + chat, đo thời gian.
// Chạy: pnpm run build && node test/load.ts        (LOAD_CLIENTS=50 để tăng tải, kể cả quá WORLD_CAPACITY để thử một giới hạn mới)
// Đây là đo hiệu năng + assertion tối thiểu (đủ người, cùng phòng, move/chat tới nơi),
// không phải test đúng/sai gameplay — việc đó ở test/worldroom.test.ts.
import assert from 'node:assert';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { FIELD, POINT, SIDES } from '../dist-server/battlefield.js';
import type { TicksMessage } from '../dist-server/damage-over-time.js';
import type { VfxMessage } from '../dist-server/vfx.js';
import { boot, sleep, waitFor } from './helpers.ts';

const N = Math.max(2, Number(process.env.LOAD_CLIENTS || 20));
// Some hosts only queue 128 new sockets. Optional waves affect entry only, never the population under load.
const wave = Number(process.env.LOAD_WAVE ?? N);
assert.ok(Number.isSafeInteger(wave) && wave > 0);
async function arrive<T>(count: number, start: (i: number) => Promise<T>) {
  const result: T[] = [];
  for (let base = 0; base < count; base += wave)
    result.push(...await Promise.all(Array.from({ length: Math.min(wave, count - base) }, (_, i) => start(base + i))));
  return result;
}
const stats = (arr: any) => {
  const s = [...arr].sort((a, b) => a - b);
  const avg = s.reduce((a, b) => a + b, 0) / s.length;
  return `avg=${avg.toFixed(1)}ms p95=${s[Math.min(s.length - 1, Math.floor(s.length * 0.95))].toFixed(1)}ms max=${s.at(-1).toFixed(1)}ms`;
};
const TOTAL_MS = Math.max(60_000, N * 500);
setTimeout(() => { console.error(`TIMEOUT tổng ${TOTAL_MS / 1000}s`); process.exit(2); }, TOTAL_MS);

// LOAD_FIELD=1 node test/load.ts adds a match after the usual movement and chat checks.
const field = process.env.LOAD_FIELD === '1';
if (field) {
  assert.ok(N >= 10 && N <= 20, 'Huyết Sa needs 10–20 players');
  process.env.WORLD_CLOCK = '2027-01-01T20:59';
}
// One address may open 100 guest accounts: let the clients come from several.
process.env.TRUST_PROXY = '1';
let requests = 0;
const { pool, player, ws, close } = await boot({ sourceIp: () => { const n = Math.floor(requests++ / 50); return `10.0.${n >> 8}.${n & 255}`; } });
const { CHANNEL_LIMIT, WORLD_CAPACITY, zoneOf } = await import('../dist-server/map-channels.js');
// LOAD_COMBAT=1 adds a single-channel fight after the movement and chat baseline.
const combat = process.env.LOAD_COMBAT === '1';
if (combat) assert.ok(N <= CHANNEL_LIMIT, 'The combat scene needs one channel');

const tAll = Date.now();
try {
  // 1) Tạo tài khoản khách + nhân vật song song
  let t0 = Date.now();
  console.log(`entry wave: ${wave}`);
  const tokens = await arrive(N, async () => {
    return (await player()).token;
  });
  console.log(`accounts: ${N} guest+character song song trong ${Date.now() - t0}ms`);

  // 2) Join: client đầu tạo phòng, còn lại join song song vào cùng phòng
  t0 = Date.now();
  const first = await new Client(ws).joinOrCreate('world', { token: tokens[0] });
  const firstMs = Date.now() - t0;
  const local: any = matchMaker.getLocalRoomById(first.roomId); // the server runs in this process
  if (N > WORLD_CAPACITY) {
    console.log(`capacity: raised from ${WORLD_CAPACITY} to ${N} for this run`);
    await local.setMatchmaking({ maxClients: N });
  }
  const patchMs: number[] = [], patch = local.broadcastPatch.bind(local);
  local.broadcastPatch = () => { const s = performance.now(); try { return patch(); } finally { patchMs.push(performance.now() - s); } };
  const delay = monitorEventLoopDelay({ resolution: 10 });
  const joinTimes: number[] = [];
  const rest = await arrive(N - 1, async i => {
    const token = tokens[i + 1];
    const s = Date.now();
    const room = await new Client(ws).joinOrCreate('world', { token });
    joinTimes.push(Date.now() - s);
    return room;
  });
  const rooms = [first, ...rest];
  const joinWall = Date.now() - t0;
  assert.ok(rooms.every((r) => r.roomId === first.roomId), 'tất cả client phải vào cùng 1 phòng');
  let chatsReceived = 0;
  for (const r of rooms) {
    r.onMessage('*', () => {});
    r.onMessage('toast', () => {});
    r.onMessage('result', () => {});
    r.onMessage('vfx', () => {});
    r.onMessage('chat', (m) => { if (r === first && String(m.text).startsWith('load-chat')) chatsReceived++; });
  }
  // A client is sent its own surroundings only, so count in the room.
  await waitFor(() => local.state.players.size >= N, `${N} người chơi trong phòng`);
  console.log(`join: client đầu ${firstMs}ms; ${N - 1} client song song wall=${joinWall}ms (${stats(joinTimes)}); players=${local.state.players.size}`);
  const channels = new Map<string, number>();
  for (const p of local.state.players.values()) { const zone = zoneOf(p); channels.set(zone, (channels.get(zone) ?? 0) + 1); }
  console.log(`channels: ${[...channels].map(([zone, n]) => `${zone}=${n}`).join(', ')}`);
  assert.equal(channels.size, Math.ceil(N / CHANNEL_LIMIT), 'kênh chưa đủ người mà đã mở kênh mới');
  assert.ok(joinWall < Math.max(15000, N * 100), `join ${N} client quá chậm: ${joinWall}ms`);

  // 3) Move: 10 vòng, mỗi vòng mọi client gửi 1 move (cách nhau 100ms, bước 10px < trần 24px/100ms)
  const spawnX = new Map<string, number>([...local.state.players.entries()].map(([id, p]: any) => [id, p.x]));
  patchMs.length = 0; delay.enable();
  t0 = Date.now();
  const ROUNDS = 10;
  for (let round = 1; round <= ROUNDS; round++) {
    rooms.forEach((r, i) => r.send('move', { x: 2200 + round * 10 + (i % 5), y: 986 + (i % 7) * 10 }));
    await sleep(100);
  }
  await sleep(400); // chờ state sync về client đầu
  const moveWall = Date.now() - t0;
  const movedCount = [...local.state.players.entries()].filter(([id, p]: any) => Math.abs(p.x - spawnX.get(id)!) >= 20).length;
  console.log(`move: ${N * ROUNDS} move trong ${moveWall}ms (${(N * ROUNDS / (moveWall / 1000)).toFixed(0)} msg/giây gửi); ${movedCount}/${N} người đã dời >=20px trong state`);
  assert.ok(movedCount >= Math.ceil(N * 0.75), `chỉ ${movedCount}/${N} người dời vị trí, kỳ vọng >=75%`);

  delay.disable();
  console.log(`server: patch ${stats(patchMs)} (${patchMs.length} lượt gửi); trễ event loop p95=${(delay.percentile(95) / 1e6).toFixed(0)}ms max=${(delay.max / 1e6).toFixed(0)}ms, gồm cả ${N} client chạy chung tiến trình`);

  // 4) Chat: 3 vòng cách nhau 550ms, mỗi vòng mọi client gửi 1 tin
  t0 = Date.now();
  const CHAT_ROUNDS = 3;
  for (let round = 0; round < CHAT_ROUNDS; round++) {
    rooms.forEach((r, i) => r.send('chat', `load-chat r${round} from ${i}`));
    await sleep(550);
  }
  await waitFor(() => chatsReceived >= N, `client đầu nhận >=${N} chat`, 5000).catch(() => {});
  await sleep(300);
  const chatWall = Date.now() - t0;
  console.log(`chat: gửi ${N * CHAT_ROUNDS} tin trong ${chatWall}ms; client đầu nhận ${chatsReceived}/${N * CHAT_ROUNDS}`);
  assert.ok(chatsReceived >= N, `client đầu chỉ nhận ${chatsReceived} chat, kỳ vọng >=${N} (ít nhất 1 tin/người)`);

  if (field) {
    const { worldClock } = await import('../dist-server/clock.js');
    const start = Date.parse('2027-01-01T21:00:00+07:00');
    const world: any = matchMaker.getLocalRoomById(first.roomId);
    const self = rooms.map(r => r.state.players.get(r.sessionId));
    t0 = Date.now();
    worldClock.now = () => start - 60_000;
    world.tickField();
    for (const r of rooms) r.send('battlefield', true);
    await waitFor(() => world.signups.size === N, 'registration');
    const begin = Date.now();
    worldClock.now = () => start + Date.now() - begin;
    world.tickField();
    await waitFor(() => self.every(p => p.map === FIELD), 'field entry');
    const sizes = SIDES.map(side => self.filter(p => p.banner === side).length);
    assert.deepEqual([...sizes].sort((a, b) => a - b), [Math.floor(N / 2), Math.ceil(N / 2)]);
    const entry = Date.now() - t0;
    await waitFor(async () => {
      if (self.every(p => Math.abs(p.x - POINT.x) < 20)) return true;
      for (const r of rooms) r.send('move', POINT);
      await sleep(75);
      return false;
    }, 'both teams reached point', 10000);
    const attack = Date.now();
    for (const r of rooms) r.send('skill', 'normal');
    await waitFor(() => SIDES.every(side => self.some(p => p.banner === side && p.hp < p.maxHp)), 'hits on both sides');
    const hits = Date.now() - attack;
    worldClock.now = () => start + 900_000;
    world.tickField();
    await waitFor(() => self.every(p => p.map !== FIELD && !p.banner), 'field exit');
    await waitFor(async () => (await pool.query("select count(*)::int n from characters where state ? 'battlefield'")).rows[0].n === N, 'match records');
    console.log(`field: ${sizes.join('v')} entry=${entry}ms hits=${hits}ms saved=${N} total=${Date.now() - t0}ms`);
  }

  if (combat) {
    const { SPLASH } = await import('../dist-server/skill-area.js');
    const { OVER_TIME } = await import('../dist-server/damage-over-time.js');
    const actors = rooms.map(r => local.state.players.get(r.sessionId));
    const domains = Math.min(10, N), weapons = ['Quạt', 'Trượng', 'Bút'];
    actors.forEach((p, i) => Object.assign(p, { x: 540, y: 817, realm: 'Thiên Tượng', weapon: weapons[i % 3], hp: 10000, maxHp: 10000 }));
    const pack = [...local.state.monsters.values()].filter(m => m.map === 'village' && !m.boss).slice(0, 7);
    assert.equal(pack.length, 7);
    pack.forEach((m, i) => Object.assign(m, { x: 610 + i * 8, spawnX: 610 + i * 8, y: 817, spawnY: 817, hp: 1e6, maxHp: 1e6 }));
    await waitFor(() => pack.every(m => first.state.monsters.has(m.id)), 'all targets visible');
    const casts = new Set<string>();
    let batches = 0, hits = 0, largest = 0;
    first.onMessage('vfx', (v: VfxMessage) => {
      if (v.skill === 'w' && v.others?.length === SPLASH.targets - 1) casts.add(v.fromId);
    });
    first.onMessage('ticks', (msg: TicksMessage) => {
      batches++;
      hits += msg.hits.length;
      largest = Math.max(largest, msg.hits.length);
    });
    patchMs.length = 0; delay.reset(); delay.enable();
    const start = Date.now();
    for (const r of rooms.slice(0, domains)) r.send('domain');
    await waitFor(() => actors.filter(p => p.inDomain).length === domains, 'simultaneous domains');
    for (const r of rooms) r.send('skill', 'w');
    await waitFor(() => casts.size === N, 'all splash casts');
    const expected = N * SPLASH.targets * OVER_TIME.ticks;
    await waitFor(() => hits >= expected, 'all wound ticks', 8000);
    delay.disable();
    assert.equal(hits, expected);
    assert.ok(largest >= SPLASH.targets, 'ticks were batched');
    console.log(`combat: ${domains} domains, ${casts.size} casts, ${hits} ticks in ${batches} batches (largest ${largest}) in ${Date.now() - start}ms, patch ${stats(patchMs)}, event loop p95=${(delay.percentile(95) / 1e6).toFixed(1)}ms`);
  }

  // 5) Rời phòng song song (kích hoạt savePlayer cho từng nhân vật)
  t0 = Date.now();
  await Promise.all(rooms.map((r) => r.leave().catch(() => {})));
  await sleep(500);
  const saved = (await pool.query('select count(*)::int as n from characters where updated_at > created_at')).rows[0].n;
  console.log(`leave: ${N} client rời trong ${Date.now() - t0}ms; nhân vật đã save DB khi rời: ${saved}/${N}`);
  assert.ok(saved >= Math.ceil(N * 0.75), `chỉ ${saved}/${N} nhân vật được save khi rời phòng`);

  console.log(`load: PASS (${N} client, tổng ${Date.now() - tAll}ms)`);
  await close(); process.exit(0);
} catch (e) {
  console.error(`load: FAIL - ${(e as Error).message} (tổng ${Date.now() - tAll}ms)`, (e as Error).cause ?? '');
  await close(); process.exit(1);
}
