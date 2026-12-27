// A strike spares the party and the guild of the one who strikes, so friends can hunt a boss side by side.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { canStrike } from '../dist-server/rules.js';
import { chooseTarget, DEFAULTS } from '../src/client/auto-farm.ts';
import { boot, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);

// mob-8 (Sa Hạt, a boss) stands at (1250, 600) of a PvP map; the other player is always nearer.
const NEAR = { realm: 'Không Kiếp', map: 'battlefield', x: 1200, y: 600 };
type Hero = Awaited<ReturnType<typeof player>>;
async function enter(hero: Hero) {
  const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
  const hits: { target: string; pvp?: boolean }[] = [];
  room.onMessage('*', () => {});
  room.onMessage('vfx', (v) => { if (v.from === hero.name && v.dmg) hits.push(v); });
  const self = () => (room.state as any)?.players?.get(room.sessionId);
  await waitFor(self, 'join');
  return { room, self, hits };
}
/** What the first of the two hits when it strikes with the second right next to it. */
async function firstHit(a: Hero, b: Hero) {
  const [one, two] = [await enter(a), await enter(b)];
  await waitFor(() => (one.room.state as any).players.size === 2, 'both in sight');
  await waitFor(() => { one.room.send('skill', 'normal'); return one.hits[0]; }, 'a hit', 15000);
  const other = (one.room.state as any).players.get(two.room.sessionId);
  const strikes = canStrike(one.self(), other);
  await one.room.leave(); await two.room.leave();
  return { target: one.hits[0].target, strikes };
}
const pair = async () => [await player(NEAR), await player({ ...NEAR, x: 1190 })] as const;

test('strangers on a PvP map still hit each other first', async () => {
  const [a, b] = await pair();
  assert.deepEqual(await firstHit(a, b), { target: b.name, strikes: true });
});

test('a party member next to the boss is spared, and the client knows it', async () => {
  const [a, b] = await pair();
  const { data: { party } } = await a.post('/api/social/party/create');
  assert.equal((await a.post('/api/social/party/invite', { name: b.name })).status, 200);
  assert.equal((await b.post('/api/social/party/join', { id: party.id })).status, 200);
  const { target, strikes } = await firstHit(a, b);
  assert.notEqual(target, b.name);
  assert.equal(strikes, false);
});

test('a guild member next to the boss is spared, and the client knows it', async () => {
  const [a, b] = await pair();
  const { data: { guild } } = await a.post('/api/social/guild/create', { name: 'Bang Săn Boss' });
  assert.equal((await b.post('/api/social/guild/join', { id: guild.id })).status, 200);
  assert.equal((await a.post('/api/social/guild/approve', { id: guild.id, name: b.name })).status, 200);
  const { target, strikes } = await firstHit(a, b);
  assert.notEqual(target, b.name);
  assert.equal(strikes, false);
});

test('auto-farm keeps clear of strangers only', () => {
  const me = { map: 'battlefield', pvp: false, partyId: 'p', guildId: 'g' };
  const mob = { id: 'm', map: 'battlefield', x: 60, y: 0, hp: 10, maxHp: 10, alive: true, boss: false, level: 1 };
  const pick = (other: Partial<typeof me>) => {
    const p = { ...me, partyId: '', guildId: null, ...other, x: 72, y: 0 };
    return chooseTarget({ ...me, x: 0, y: 0, hp: 100, maxHp: 100, mp: 80, maxMp: 80 } as any, [mob] as any, canStrike(me, p) ? [p] : [], { x: 0, y: 0 }, { ...DEFAULTS, scope: 'map' }, 140)?.id;
  };
  assert.equal(pick({}), undefined);
  assert.equal(pick({ partyId: 'p' }), 'm');
  assert.equal(pick({ guildId: 'g' }), 'm');
  // No party and no guild on either side is not a common one.
  assert.equal(canStrike({ map: 'sea', pvp: false, partyId: '', guildId: null }, { map: 'sea', pvp: false, partyId: '', guildId: null }), true);
  assert.equal(canStrike({ map: 'village', pvp: true }, { map: 'village', pvp: false }), false);
});
