// Puts many people who cast all the time around a boss, for a clip or an FPS measurement (issue #387).
// Lives in test/ and works on the room object of the same process, so nothing in the running game can start it.
// Used by measure.ts (MEASURE_CROWD=30,60). It only needs the `vfx` message and the room state, so it also drives older builds (TEST_DIST).
import { SKILLS } from '../dist-server/rules.js';
import { domainStage } from '../dist-server/domain-rules.js';

const PARTY_ID = '00000000-0000-4000-8000-000000000387';
const BOSS = { id: 'crowd-boss', name: 'Cổ Lôi Giao', level: 18 };
/** West of the village gate: open ground away from every NPC. */
export const STAGE = { map: 'village', x: 520, y: 1000 };
const WARN = { everyMs: 6000, ms: 2500, radius: 220 };
const WALK_MS = 100, BLOW_MS = 600, OWN_MS = 1500;

/** Starts the scene around `me` and returns what ends it. Nobody is hurt and nothing is paid out. `party`: this many of them are in our party. */
export function stageCrowd(room: any, me: any, people: number, { party = 2, domains = 0, realm = 'channel' in me ? 'Luyện Phách' : 'Hóa Thần' } = {}): () => void {
  const { map, x, y } = STAGE, Person = me.constructor, Beast = [...room.state.monsters.values()][0].constructor, ids: string[] = [];
  const mySession = [...room.state.players.entries()].find(([, p]: [string, unknown]) => p === me)![0] as string;
  const before = { x: me.x, y: me.y, realm: me.realm, partyId: me.partyId };
  room.moveMonsters = () => {}; room.damage = async () => {}; // on this room only: they hide the methods of its class
  Object.assign(me, { map, x: x + 70, y: y + 90, realm, partyId: PARTY_ID });
  const boss = Object.assign(new Beast(), { ...BOSS, map, x, y, boss: true, alive: true, hp: 1e9, maxHp: 1e9 });
  room.bossUltReadyAt.set(BOSS.id, Infinity); // the warnings below keep their own time
  room.addMonster(boss);

  // For sustained FPS measurements keep the R9 visuals alive across warmup and sampling.
  const domainUntil = Date.now() + 120_000;
  const weapons = Object.keys(SKILLS), crowd = Array.from({ length: people }, (_, i) => {
    const turn = i * 2.39996, reach = 90 + 300 * Math.sqrt((i + 0.5) / people); // a sunflower: even, and the same in every run
    const home = { x: x + Math.cos(turn) * reach, y: y + Math.sin(turn) * reach * 0.8 }, id = `crowd-${i}`;
    const p = Object.assign(new Person(), { name: `Đạo hữu ${i + 1}`, map, channel: me.channel, ...home, realm, weapon: weapons[i % weapons.length], hp: 1e6, maxHp: 1e6, partyId: i < party ? PARTY_ID : '' });
    if (i < domains) Object.assign(p, { realm: 'Chí Tôn', inDomain: true, domainUntil, domainRadius: domainStage(9)!.radius, domainFamily: 'slow' });
    room.state.players.set(id, p); ids.push(id);
    return { id, p, home };
  });
  const cast = (id: string, p: any, skill: string) => room.vfx(map, { skillName: SKILLS[p.weapon][skill] ?? '', skill, weapon: p.weapon, from: p.name, fromId: id, fromKind: 'player', x: p.x, y: p.y,
    ...(skill === 'e' ? { tx: p.x, ty: p.y, dmg: -20 } : { tx: x, ty: y, target: boss.name, targetId: boss.id, targetKind: 'monster', dmg: 100 }), realm: p.realm });
  const ORDER = ['normal', 'q', 'normal', 'w', 'normal', 'r', 'normal', 'e'];

  let step = 0;
  const timers = [
    setInterval(() => { step++; crowd.forEach(({ p, home }, i) => { if (i % 2) p.x = home.x + Math.abs((step + i) % 20 - 10) * 6 - 30; }); }, WALK_MS), // every second one walks
    // Everybody has a turn within each BLOW_MS, spread over it as real players are.
    ...crowd.map(({ id, p }, i) => { let n = i; const go = () => cast(id, p, ORDER[n++ % ORDER.length]); return setInterval(go, BLOW_MS + i % 7 * 10); }),
    (() => { let n = 0; return setInterval(() => cast(mySession, me, ORDER[n++ % ORDER.length]), OWN_MS); })(),
  ];
  const warn = () => {
    const area = { weapon: 'Đao', from: boss.name, fromId: boss.id, fromKind: 'monster', x, y, tx: x, ty: y, radius: WARN.radius, warningMs: WARN.ms };
    room.vfx(map, { ...area, skillName: 'Vùng đỏ của boss', skill: 'telegraph' });
    blows.add(setTimeout(() => room.vfx(map, { ...area, skillName: 'Tuyệt kỹ của boss', skill: 'r' }), WARN.ms));
  };
  const blows = new Set<NodeJS.Timeout>();
  timers.push(setInterval(warn, WARN.everyMs));
  return () => {
    timers.forEach(clearInterval); blows.forEach(clearTimeout);
    for (const id of ids) room.state.players.delete(id);
    room.state.monsters.delete(BOSS.id); room.bossUltReadyAt.delete(BOSS.id);
    delete room.moveMonsters; delete room.damage;
    Object.assign(me, before);
  };
}
