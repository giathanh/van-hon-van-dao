import test from 'node:test';
import assert from 'node:assert/strict';
import { AutoFarm, AutoStrike, DEFAULTS, SPOT_RADIUS, chooseHeal, chooseSkill, chooseTarget, clockText, guideTarget, huntSites, readSettings, stopReason, type Fighter, type Mob, type Settings, type View } from '../src/client/auto-farm.ts';
import { autoSkills } from '../dist-server/damage-rules.js';
import { COOLDOWN_MS, TOP_LAYER, realmProgress, staffHealTargets, tribulationReady } from '../dist-server/rules.js';
import { REALMS } from '../dist-server/stats.js';
import { MONSTERS, NPCS } from '../dist-server/world.js';
import { headFor, walk } from '../dist-server/terrain.js';

const hero = (x = 0, more: Partial<Fighter> = {}): Fighter => ({ x, y: 0, map: 'village', hp: 100, maxHp: 100, mp: 80, ...more });
const mob = (id: string, x: number, more: Partial<Mob> = {}): Mob => ({ id, x, y: 0, map: 'village', alive: true, boss: false, ...more });
const set = (more: Partial<Settings> = {}): Settings => ({ ...DEFAULTS, ...more });
const KIEM = autoSkills('Kiếm');
const REACH = KIEM.normal.range, always = (_skill: string) => true;
const target = (me: Fighter, mobs: Mob[], s = set(), anchor = { x: 0, y: 0 }) => chooseTarget(me, mobs, anchor, s)?.id;
const start = (me = hero()) => new AutoFarm(me, 0, KIEM, COOLDOWN_MS);
const view = (me: Fighter, mobs: Mob[], now: number, more: Partial<View> = {}): View => ({ me, mobs, pills: 3, now, steering: false, ...more });

test('the lesson leads around village obstacles to a western rabbit, including during respawn', () => {
  const elder = NPCS.find(n => n.id === 'npc-truong')!;
  let pos = { x: elder.x, y: elder.y };
  const fox = mob('fox', pos.x, { y: pos.y + 5, name: 'Linh Hồ' });
  const sent = new Map<string, Mob>([[fox.id, fox]]);
  for (const m of MONSTERS) if (m.name === 'Linh Thỏ') sent.set(m.id, { ...m, alive: false });
  const aim = () => guideTarget(pos, 'village', sent, MONSTERS, 'Linh Thỏ')!;
  assert.equal(aim().mob.name, 'Linh Thỏ');
  assert.ok(aim().mob.x < elder.x);
  for (let step = 0; step < 1000 && aim().dist > 185; step++) {
    const waypoint = headFor('village', pos, aim().mob);
    pos = walk('village', pos, waypoint, 4);
  }
  assert.ok(aim().dist <= 185, JSON.stringify(pos));
  const live = mob('rabbit', pos.x, { y: pos.y, name: 'Linh Thỏ' });
  sent.set(live.id, live);
  assert.equal(aim().mob.id, live.id);
});

test('auto-farm closes on the dungeon guardian even outside the spot, but ignores an outdoor boss', () => {
  const map = 'bicanh:abc', me = hero(0, { map }), run = start(me);
  const guard = mob('dungeon-abc-2', SPOT_RADIUS + 90, { map, boss: true });
  const dead = mob('minion', 5, { map, alive: false }), settings = set({ scope: 'spot', boss: false });
  const approach = run.step(view(me, [dead, guard], 0), settings);
  assert.equal(approach.dx, 1);
  assert.match(approach.note, /tới boss Bí cảnh/);
  const attack = run.step(view(me, [dead, { ...guard, x: 50 }], 1000), settings);
  assert.ok(attack.action);
  assert.match(attack.note, /đánh boss Bí cảnh/);
  const idle = start().step(view(hero(), [mob('dead', 5, { alive: false }), mob('boss', 60, { boss: true })], 0), set());
  assert.deepEqual([idle.action, idle.dx, idle.dy], [undefined, 0, 0]);
  assert.match(idle.note, /Chỉ có boss/);
});

test('target: the nearest living monster of this map, bosses only when asked for', () => {
  const mobs = [mob('dead', 10, { alive: false }), mob('away', 20, { map: 'sea' }), mob('boss', 50, { boss: true }), mob('far', 900), mob('near', 300)];
  assert.equal(target(hero(), mobs), 'near');
  assert.equal(target(hero(), mobs, set({ boss: true })), 'boss');
  assert.equal(target(hero(), []), undefined);
});

test('target: "around my spot" measures from the spot, not from where the hero is now', () => {
  const mobs = [mob('in', SPOT_RADIUS - 10), mob('out', SPOT_RADIUS + 10)];
  assert.equal(target(hero(SPOT_RADIUS + 10), mobs, set({ scope: 'spot' })), 'in');
  assert.equal(target(hero(SPOT_RADIUS + 10), mobs), 'out');
});

test('skill: the strongest that is allowed, ready, affordable and in reach, otherwise the plain attack', () => {
  const pick = (me: Fighter, s = set(), ready = always, dist = 100) => chooseSkill(me, dist, s, ready, KIEM);
  assert.equal(pick(hero()), 'r');
  assert.equal(pick(hero(), set({ skills: ['q', 'w'] })), 'q');
  assert.equal(pick(hero(), set({ skills: [] })), 'normal');
  assert.equal(pick(hero(), set(), (k: string) => k !== 'r' && k !== 'q'), 'w');
  assert.equal(pick(hero(), set(), (k: string) => k === 'normal'), 'normal');
  assert.equal(pick(hero(0, { mp: 0 })), 'normal');
  assert.equal(pick(hero(0, { mp: 30 })), 'q', 'keeps the 12 MP of the next heal');
  assert.equal(pick(hero(0, { mp: 30 }), set({ healAt: 0 })), 'r');
  assert.equal(pick(hero(), set(), always, 230), 'r');
  assert.equal(pick(hero(), set(), always, 300), undefined);
  assert.equal(pick(hero(), set(), () => false), undefined);
});

test('heal: skill and pill each at their own threshold', () => {
  const heal = (hp: number, pills = 1, s = set(), more = {}, ready = always) => chooseHeal(hero(0, { hp, ...more }), pills, s, ready, KIEM);
  assert.equal(heal(50), undefined);
  assert.equal(heal(49), 'e');
  assert.equal(heal(25), 'e');
  assert.equal(heal(24), 'pill');
  assert.equal(heal(24, 0), 'e');
  assert.equal(heal(24, 0, set(), { mp: 0 }), 'no-pill');
  assert.equal(chooseHeal(hero(0, { hp: 24, mp: 0 }), undefined, set(), always, KIEM), undefined, 'bag not read yet');
  assert.equal(heal(49, 1, set(), {}, () => false), undefined);
  assert.equal(heal(1, 5, set({ healAt: 0, pillAt: 0 })), undefined);
});

test('stop: always when down, at the tribulation only when chosen', () => {
  assert.equal(stopReason(0, false, set()), 'down');
  assert.equal(stopReason(10, true, set()), undefined);
  assert.equal(stopReason(10, true, set({ stopWhenReady: true })), 'ready');
  assert.equal(stopReason(10, false, set({ stopWhenReady: true })), undefined);
});

test('ready for the tribulation means what the HUD says', () => {
  for (const realm of REALMS) for (const layer of [1, TOP_LAYER]) for (const cultivation of [0, 499, 500, 1700, 99999])
    assert.equal(tribulationReady(realm, layer, cultivation), realmProgress(realm, layer, cultivation).goal === 'Đủ tu vi độ kiếp', `${realm} ${layer} ${cultivation}`);
});

test('a run out of spirit power keeps striking and never repeats a skill before its cooldown', () => {
  const run = start(), sent: any[] = [];
  for (let now = 0; now < 20_000; now += 16) {
    const { action } = run.step(view(hero(0, { mp: now < 5000 ? 80 : 0 }), [mob('a', 100)], now), set());
    if (action) sent.push([action, now]);
  }
  const last: Record<string, number> = {};
  sent.forEach(([k, now]: any, i: number) => {
    if (k in last) assert.ok(now - last[k] >= COOLDOWN_MS[k], `${k} at ${now}`);
    if (i) assert.ok(now - sent[i - 1][1] >= COOLDOWN_MS.normal);
    if (now >= 5000) assert.equal(k, 'normal');
    last[k] = now;
  });
  assert.ok(sent.filter(([, now]) => now >= 5000).length > 20);
});

test('a skill the player used by hand is left alone too', () => {
  const run = start();
  run.used('r', 0);
  assert.equal(run.step(view(hero(), [mob('a', 100)], 10), set()).action, 'q');
});

test('spot: ignores monsters outside and walks back when none are left', () => {
  const run = start(), s = set({ scope: 'spot' });
  const back = run.step(view(hero(300), [mob('out', 900)], 0), s);
  assert.deepEqual([back.dx, back.dy, back.action], [-1, 0, undefined]);
  assert.equal(run.step(view(hero(10), [mob('out', 900)], 10), s).dx, 0);
});

test('nobody in range: the hero walks to the nearest camp it is not sent, on this map only', () => {
  const camps = [mob('a', 5000), mob('b', -4000), mob('boss', 3600, { boss: true }), mob('gate', 100, { map: 'sect' })];
  const step = (me: Fighter, mobs: Mob[], s = set()) => start().step(view(me, mobs, 0, { camps }), s); // a new run each time
  assert.equal(step(hero(), []).dx, -1);
  assert.equal(step(hero(), [], set({ boss: true })).dx, 1, 'the camp of the boss, when bosses are wanted');
  assert.equal(step(hero(-2000), [mob('b', -4000, { alive: false })]).dx, 1, 'b is dead: on to the next');
  assert.equal(step(hero(), [mob('near', -900)]).dx, -1, 'a living monster comes first');
  assert.deepEqual([step(hero(-3950), []).dx, step(hero(), [], set({ scope: 'spot' })).dx], [0, 0], 'there already, or told to stay');
  assert.equal(step(hero(0, { map: 'cave' }), []).note, 'Nơi này không có quái');
  const all = camps.map(c => ({ ...c, alive: false }));
  assert.deepEqual([step(hero(), all).dx, step(hero(), all).note], [0, 'Đang chờ quái']);
});

const sites = huntSites([], [
  { id: 'away', map: 'sect', x: 200, y: 0, radius: 180 },
  { id: 'west', map: 'village', x: -2000, y: 0, radius: 180 },
  { id: 'east', map: 'village', x: 800, y: 0, radius: 180 },
]);

test('auto-farm and the quest arrow prefer a live monster, then the nearest local camp', () => {
  const dead = mob('camp:east:0', 790, { alive: false }), away = mob('away', 20, { map: 'sect' });
  const live = mob('camp:west:1', -1000);
  const arrow = (x: number, mobs: Mob[]) => guideTarget(hero(x), 'village', new Map(mobs.map(m => [m.id, m])), sites);
  const step = (mobs: Mob[]) => start().step(view(hero(), mobs, 0, { camps: sites }), set());
  assert.equal(step([dead, away, live]).dx, -1);
  assert.equal(arrow(0, [dead, away, live])?.mob.id, live.id);
  assert.equal(step([dead, away]).dx, 1);
  assert.equal(arrow(0, [dead, away])?.mob.id, 'camp:east');
  assert.equal(arrow(800, [dead])?.mob.id, 'camp:west');
  assert.equal(arrow(800, [dead, live])?.mob.id, live.id);
});

test('auto-farm checks empty camps once, waits for respawn, then searches again', () => {
  const run = start();
  const step = (x: number, now: number, mobs: Mob[] = []) => run.step(view(hero(x), mobs, now, { camps: sites }), set());
  assert.equal(step(0, 0).dx, 1);
  assert.equal(step(750, 3000, [mob('camp:east:0', 790, { alive: false })]).dx, -1);
  assert.equal(step(400, 5000).dx, -1);
  const arrival = 15000;
  assert.equal(step(-2000, arrival).note, 'Đang chờ quái');
  assert.equal(step(-2000, arrival + 19999).dx, 0);
  assert.equal(step(-2000, arrival + 20000).dx, 1);
  assert.ok(step(-2000, arrival + 20100, [mob('camp:west:0', -1990)]).action);
});

test('spot mode stays home and the quest arrow still distinguishes unseen and dead fixed spawns', () => {
  const run = start(), spot = set({ scope: 'spot' });
  assert.equal(run.step(view(hero(), [], 0, { camps: sites }), spot).dx, 0);
  assert.equal(run.step(view(hero(300), [], 100, { camps: sites }), spot).dx, -1);
  const fixed = mob('fixed', 80, { alive: false }), camps = huntSites([fixed], []);
  assert.equal(guideTarget(hero(), 'village', new Map(), camps)?.mob.id, fixed.id);
  assert.equal(guideTarget(hero(), 'village', new Map([[fixed.id, fixed]]), camps), null);
});

test('the hero does not turn back to the camp it cleared when that goes out of sight', () => {
  const run = start(), west = mob('west', 0, { alive: false }), east = mob('east', 4000), camps = [west, east];
  const step = (x: number, mobs: Mob[]) => run.step(view(hero(x), mobs, 0, { camps }), set());
  assert.equal(step(0, [west]).dx, 1, 'the west is dead, so off to the east');
  assert.equal(step(1700, []).dx, 1, 'the west is nearer and not sent any more, but it was left for the east');
  assert.equal(step(1700, [{ ...east, alive: false }]).dx, -1, 'the east turns out dead as well: back to look at the west');
});

test('a gate taken by the player moves the spot to the new map', () => {
  const run = start(), s = set({ scope: 'spot' });
  assert.equal(run.step(view(hero(1000, { map: 'sect' }), [], 0), s).dx, 0);
});

test('a boss standing nearer is not struck: the hero closes in on the target first', () => {
  const run = start(), mobs = [mob('boss', -60, { boss: true }), mob('a', 100)];
  const step = run.step(view(hero(), mobs, 0), set());
  assert.deepEqual([step.dx, step.action], [1, undefined]);
  assert.ok(run.step(view(hero(50), mobs, 10), set()).action, 'now the target is the nearest');
  assert.match(run.step(view(hero(), [mobs[0]], 2000), set()).note, /boss/);
  assert.ok(run.step(view(hero(), [mobs[0]], 2000), set({ boss: true })).action);
});

test('the player steering pauses everything, letting go resumes', () => {
  const run = start(), me = hero(0, { hp: 10 });
  const held = run.step(view(me, [mob('a', 100)], 0, { steering: true }), set());
  assert.deepEqual([held.dx, held.dy, held.action], [0, 0, undefined]);
  assert.equal(run.step(view(me, [mob('a', 100)], 10), set()).action, 'pill');
});

test('running out of pills is said once, and again only after having had some', () => {
  const run = start(), me = hero(0, { hp: 10, mp: 0 });
  const said = (from: number, pills: number) => { let n = 0; for (let now = from; now < from + 4000; now += 100) if (run.step(view(me, [mob('a', 100)], now, { pills }), set()).noPill) n++; return n; };
  assert.equal(said(0, 0), 1);
  assert.equal(said(5000, 0), 0);
  run.step(view(hero(), [], 10_000, { pills: 2 }), set());
  assert.equal(said(20_000, 0), 1);
});

test('totals add up what the server paid', () => {
  const run = start();
  run.gain({ kill: true, stones: 8, cultivation: 35 }); run.gain({ kill: false, stones: 600, cultivation: 300 });
  assert.deepEqual([run.kills, run.stones, run.cultivation, run.perHour(1800_000)], [1, 608, 335, 670]);
  assert.deepEqual([clockText(245_000), clockText(3729_000)], ['4:05', '1:02:09']);
});

test('settings survive a round trip, and damaged ones fall back', () => {
  const mine = { strike: false, scope: 'spot', boss: true, skills: ['w'], healAt: 0, pillAt: 40, stopWhenReady: true };
  assert.deepEqual(readSettings(JSON.stringify(mine)), mine);
  for (const bad of [null, '', '{', 'null', '7', '{"strike":0,"scope":"all","boss":"yes","skills":3,"healAt":99,"pillAt":"x"}']) assert.deepEqual(readSettings(bad), DEFAULTS);
  const { strike: _new, ...old } = mine; // saved before auto-strike existed
  assert.deepEqual(readSettings(JSON.stringify(old)), { ...mine, strike: true });
  assert.deepEqual(readSettings('{"skills":["r","constructor","q"]}').skills, ['q', 'r']);
});

test('with water in between the hero walks where headFor points, not straight at the monster', () => {
  const run = new AutoFarm(hero(0), 0, KIEM, COOLDOWN_MS), mobs = [mob('a', 600)];
  const view = { me: hero(0), mobs, now: 0, steering: false };
  assert.deepEqual([run.step(view, set()).dx, run.step(view, set()).dy], [1, 0]);
  const round = run.step({ ...view, headFor: (to) => ({ x: 0, y: to.y + 50 }) }, set());
  assert.deepEqual([round.dx, round.dy], [0, 1]);
});

const due = (mobs: Mob[], more: Partial<Parameters<AutoStrike['due']>[0]> = {}, strike = new AutoStrike()) => strike.due({ me: hero(), mobs, now: 1000, busy: false, ...more }, REACH);

test('a minute behind a panel never starts a fight and closing it restores auto-strike', () => {
  const strike = new AutoStrike(), idle = mob('idle', 30), attacker = mob('attacker', 50);
  for (let now = 0; now <= 60_000; now += 16) assert.equal(due([idle], { now, covered: true }, strike), false);
  strike.struckBy(attacker, 63_500);
  assert.equal(due([idle, attacker], { now: 61_000, covered: true }, strike), true);
  assert.equal(due([idle, attacker], { now: 63_500, covered: true }, strike), false);
  assert.equal(due([idle], { now: 63_500, covered: false }, strike), true);
});

test('auto-strike: only at a living monster of this map well within reach, ordinary bosses too', () => {
  assert.equal(due([mob('a', 100)]), true);
  assert.equal(due([mob('b', 100, { boss: true })]), true);
  assert.equal(due([]), false);
  assert.equal(due([mob('edge', REACH - 5)]), false, 'the server may already see it out of reach');
  assert.equal(due([mob('dead', 100, { alive: false }), mob('away', 100, { map: 'sea' })]), false);
});

test('auto-strike: never while busy or down', () => {
  const near = [mob('a', 100)];
  assert.equal(due(near, { busy: true }), false);
  assert.equal(due(near, { me: hero(0, { hp: 0 }) }), false);
});

test('auto-strike: the world boss is left alone until the player has hit it', () => {
  const boss = mob('world-boss', 80, { boss: true }), spared = 'world-boss';
  assert.equal(due([boss], { spared }), false);
  assert.equal(due([boss, mob('a', 100)], { spared }), false, 'the blow would land on the boss');
  assert.equal(due([boss, mob('a', 60)], { spared }), false, 'too close to call');
  assert.equal(due([{ ...boss, x: 170 }, mob('a', 60)], { spared }), true);
  assert.equal(due([boss]), true);
});

test('auto-strike: keeps its pace and waits after a skill used by hand', () => {
  const strike = new AutoStrike(), sent: number[] = [];
  for (let now = 0; now < 10_000; now += 16) if (due([mob('a', 100)], { now }, strike)) { sent.push(now); strike.used(now); }
  assert.ok(sent.length > 15);
  sent.forEach((now, i) => { if (i) assert.ok(now - sent[i - 1] >= COOLDOWN_MS.normal); });
  strike.used(20_000);
  assert.equal(due([mob('a', 100)], { now: 20_100 }, strike), false);
  assert.equal(due([mob('a', 100)], { now: 20_600 }, strike), true);
});

test('auto-strike spares nearby bosses on the way to an NPC but still hits a clear ordinary target', () => {
  const boss = mob('mob-12', 100, { boss: true });
  assert.equal(due([boss], { approachingNpc: true }), false);
  assert.equal(due([boss, mob('other', 110)], { approachingNpc: true }), false);
  assert.equal(due([boss, mob('other', 30)], { approachingNpc: true }), true);
  assert.equal(due([boss], { approachingNpc: false }), true);
});

test('auto-strike holds fire inside an NPC safe zone or while auto-navigating to an NPC', () => {
  assert.equal(due([mob('a', 30)], { peaceful: true }), false);
  assert.equal(due([mob('boss', 30, { boss: true })], { peaceful: true }), false);
  assert.equal(due([mob('a', 30)], { peaceful: false }), true);
});

test('staff R only heals a reachable, eligible target below the configured threshold', () => {
  const me = { ...hero(), weapon: 'Trượng', partyId: 'team', staffHealState: 'ready' };
  const ally = { ...me, x: 260 };
  const players = new Map([['me', me], ['ally', ally]]);
  const action = (s = set(), mobs = [mob('rabbit', 50)]) => start(me).step(view(me, mobs, 0, {
    staffTargets: () => staffHealTargets(me, players).targets,
  }), s).action;
  assert.equal(action(), 'q');
  ally.hp = 50;
  assert.equal(action(), 'q');
  ally.hp = 49;
  assert.equal(action(), 'r');
  assert.equal(action(set(), []), 'r');
  assert.equal(action(set({ skills: ['q'] })), 'q');
  assert.equal(action(set({ healAt: 0 })), 'q');
  for (const staffHealState of ['waiting', 'unavailable']) {
    ally.staffHealState = staffHealState;
    assert.equal(action(), 'q');
  }
  ally.staffHealState = 'ready';
  ally.x++;
  assert.equal(action(), 'q');
  me.hp = 49;
  assert.equal(action(), 'r');
  me.staffHealState = 'waiting';
  assert.equal(action(), 'e');
});

test('hidden enemies are investigated last, and a dead copy rules out its original camp', () => {
  const hidden = mob('hidden', 10, { hidden: true });
  assert.equal(target(hero(), [hidden, mob('visible', 100)]), 'visible');
  const step = start().step(view(hero(), [hidden], 0), set());
  assert.equal(step.dx, 1);
  assert.equal(step.action, undefined);
  const dead = mob('mob-3@2.1', -4000, { alive: false });
  const camps = [mob('mob-3', -4000), mob('other', 4500)];
  assert.equal(start().step(view(hero(), [dead], 0, { camps }), set()).dx, 1);
  const [site] = huntSites([], [{ id: 'boss', map: 'village', x: 0, y: 0, radius: 100, species: [{ tier: 'boss' }] }]);
  assert.equal(site.boss, true);
});

test('learning updates reach, spirit and cooldown immediately, including the edge of large bodies', () => {
  const run = start(), mobs = [mob('chief', REACH + 40, { tier: 'chieftain' })];
  const aim = (now: number, mp: number) => run.step(view(hero(0, { mp }), mobs, now, { bodyOf: () => 22 }), set({ healAt: 0, skills: ['q'] }));
  assert.equal(aim(0, 1).dx, 1);
  run.learn({ ...KIEM, normal: { ...KIEM.normal, range: REACH + 80 }, q: { ...KIEM.q, mp: 2, range: REACH + 20 } },
    { ...COOLDOWN_MS, q: 1600 });
  assert.equal(aim(100, 1).action, 'normal');
  assert.equal(aim(600, 2).action, 'q');
  assert.equal(aim(2050, 2).action, 'normal');
  assert.equal(aim(2600, 2).action, 'q');
  mobs[0].spikes = 'Gai phản';
  assert.equal(aim(5000, 80).action, undefined);
});
