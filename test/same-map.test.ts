// A client receives the players and monsters of its own map only, and nobody else's private numbers. How near they must be: view-range.test.ts.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);
const { MONSTERS } = await import('../dist-server/world.js');
const { inRange } = await import('../dist-server/view-range.js');
const PRIVATE = ['spiritStones', 'cultivation', 'huntUsed', 'artifact', 'honor', 'mp', 'maxMp', 'bonus', 'power', 'kills', 'sessionSeq', 'onboardingStep'];

function watch(room: any) {
  const strangers: string[] = []; // whatever was ever received from another map, even for one patch
  room.onMessage('*', () => {});
  const self = () => room.state?.players?.get(room.sessionId);
  const mobs = (): any[] => [...room.state.monsters.values()];
  const people = (): any[] => [...room.state.players.values()];
  const check = () => {
    const map = self()?.map; if (!map) return;
    for (const o of [...people(), ...mobs()]) if (o.map !== map) strangers.push(`${o.name} on ${o.map}, seen from ${map}`);
    for (const p of people()) if (p !== self()) for (const key of PRIVATE) if (p[key] !== undefined) strangers.push(`${key} of ${p.name}`);
  };
  room.onStateChange(check);
  /** Everybody who should be here is here, and nothing else. Monsters count when they are near enough to be sent. */
  const sees = async (map: string, names: string[]) => {
    const want = [...names].sort().join(), camps = MONSTERS.filter((m: any) => m.map === map);
    let count = 0;
    const counted = () => { count = camps.filter((m: any) => inRange(self(), m, false)).length; return mobs().length === count; };
    await waitFor(() => self()?.map === map && people().map((p) => p.name).sort().join() === want && counted(), `${want} and the monsters near them on ${map}`)
      .catch((e) => { throw new Error(`${e.message}; got ${people().map((p) => p.name)} and ${mobs().length} of ${count} monsters on ${self()?.map}`); });
    check();
    assert.deepEqual(strangers, []);
  };
  return { room, self, mobs, people, sees, strangers };
}
const enter = async (token: string) => {
  const w = watch(await new Client(ws).joinOrCreate('world', { token }));
  await waitFor(w.self, 'join');
  return w;
};

test('gate, dungeon, farm and reconnection show exactly the current map', async () => {
  const [pa, pb, pc] = [await player({ x: 2200, y: 110, spirit_stones: 777 }), await player({ x: 2150, y: 200 }), await player({ map: 'cave', x: 800, y: 620 })];
  const [a, b, c] = [await enter(pa.token), await enter(pb.token), await enter(pc.token)];
  await a.sees('village', [pa.name, pb.name]);
  await b.sees('village', [pa.name, pb.name]);
  await c.sees('cave', [pc.name]);
  assert.equal(a.self().spiritStones, 777, 'the owner still gets the private numbers');
  for (const key of PRIVATE) assert.notEqual(a.self()[key], undefined, key);

  a.room.send('travel'); // the gate to the sect
  await a.sees('sect', [pa.name]);
  await b.sees('village', [pb.name]);
  a.room.send('teleport', 'village');
  await a.sees('village', [pa.name, pb.name]);
  await b.sees('village', [pa.name, pb.name]);
  const x = a.self().x;
  a.room.send('move', { x: x + 20, y: a.self().y }); await sleep(150); a.room.send('move', { x: x + 20, y: a.self().y });
  await waitFor(() => a.self().x !== x && b.people().find((p) => p.name === pa.name)?.x === a.self().x, 'steps after coming back reach the other client');

  a.room.send('dungeon', 'enter');
  await waitFor(() => a.self().map.startsWith('bicanh:') && a.mobs().length === 3 && a.people().length === 1, 'the dungeon and its monsters');
  await b.sees('village', [pb.name]);
  a.room.send('dungeon', 'leave');
  await a.sees('village', [pa.name, pb.name]);

  // The line drops, and the village changes before it is back.
  const token = a.room.reconnectionToken;
  a.room.reconnection.enabled = false;
  await a.room.leave(false);
  await b.room.leave();
  const pd = await player({ x: 2150, y: 200 }), d = await enter(pd.token);
  await d.sees('village', [pa.name, pd.name]);
  const back = watch(await new Client(ws).reconnect(token));
  await back.sees('village', [pa.name, pd.name]);
  assert.equal(back.self().spiritStones, 777);

  // A second login takes the session over.
  const again = await enter(pa.token);
  await again.sees('village', [pa.name, pd.name]);
  await d.sees('village', [pa.name, pd.name]);
  await Promise.all([again.room.leave(), d.room.leave(), c.room.leave()]);
});

test('a farm shows its owner only, and the walk back shows the village again', async () => {
  const [pa, pb] = [await player({ x: 2200, y: 800 }), await player({ x: 2200, y: 1480 })];
  const { PORTALS } = await import('../dist-server/world.js');
  const back = PORTALS.find((p: any) => p.to === 'village' && p.map === 'nongtrai')!;
  const farmer = await player({ map: 'nongtrai:x', x: back.x, y: back.y });
  const [a, b, f] = [await enter(pa.token), await enter(pb.token), await enter(farmer.token)];
  await waitFor(() => f.people().length === 1 && f.mobs().length === 0, 'alone on the farm');
  await a.sees('village', [pa.name, pb.name]);
  f.room.send('travel');
  // The fields are at the south wall: near b, and too far from a. b stands between the two and sees both.
  await f.sees('village', [pb.name, farmer.name]);
  await b.sees('village', [pa.name, pb.name, farmer.name]);
  await a.sees('village', [pa.name, pb.name]);
  f.room.send('teleport', 'nongtrai');
  await sleep(300);
  assert.deepEqual([...a.strangers, ...b.strangers, ...f.strangers], []);
  await Promise.all([a, b, f].map((w) => w.room.leave()));
});
