// Does a new character of each weapon survive the auto-farm? Run: pnpm run build:server && node test/hunt.ts
// Each weapon hunts alone in its own server, at the camp of the rabbits of Sương Khẩu, with no pills, for 10 seconds by default (override with MINUTES).
// The keys are pressed by the game's own AutoFarm with its default settings. Run separately from `pnpm test`.
import { spawn } from 'node:child_process';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { AutoFarm, DEFAULTS, huntSites } from '../src/client/auto-farm.ts';
import { autoSkills } from '../dist-server/damage-rules.js';
import { castStats } from '../dist-server/cast-rules.js';
import { MONSTERS, MONSTER_CAMPS } from '../dist-server/world.js';
import { bodyOf } from '../dist-server/monster-kinds.js';
import { COOLDOWN_MS, SKILLS, SKILL_STATS, staffHealTargets } from '../dist-server/rules.js';
import { headFor, walk } from '../dist-server/terrain.js';
import { boot, sleep, waitFor } from './helpers.ts';

const durationMs = process.env.MINUTES === undefined ? 10_000 : Number(process.env.MINUTES) * 60_000;
const only = process.env.WEAPON;

if (!only) {
  const runs = Object.keys(SKILLS).map((weapon) => new Promise<boolean>((done) => {
    const child = spawn(process.execPath, [import.meta.filename], { env: { ...process.env, WEAPON: weapon }, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', (code) => { console.log(out.split('\n').find((l) => l.startsWith('RESULT'))?.slice(7) ?? `${weapon}: no result`); done(code === 0); });
  }));
  process.exit((await Promise.all(runs)).every(Boolean) ? 0 : 1);
}

const { player, ws, close } = await boot();
const hero = await player({ weapon: only, map: 'village', x: 420, y: 1000 });
const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
room.onMessage('*', () => {});
const world: any = matchMaker.getLocalRoomById(room.roomId), self = () => (room.state as any).players?.get(room.sessionId);
await waitFor(() => self()?.mp !== undefined, 'join');

const started = Date.now();
const camps = huntSites(MONSTERS, MONSTER_CAMPS);
const book = () => {
  const me = self(), cast = (skill: string) => castStats(me, skill);
  return [autoSkills(me.weapon, cast), { ...COOLDOWN_MS, ...Object.fromEntries(Object.keys(SKILL_STATS).map(skill => [skill, cast(skill).cooldown])) }] as const;
};
const run = new AutoFarm(self(), started, ...book());
room.onMessage('result', m => { if (!m.ok && m.action === 'r' && only === 'Trượng') run.rejected('r'); });
room.onMessage('gain', (m) => run.gain(m));
room.onMessage('vfx', (v) => { if (v.fromId === room.sessionId) run.used(v.skill, Date.now()); });
room.onMessage('cooldownCut', (m) => run.cut(m.skills, m.ms));
room.send('autoFarm', true);

let pos = { x: self().x, y: self().y }, last = started, deaths = 0, down = false, lowest = 1;
while (Date.now() - started < durationMs) {
  await sleep(50);
  const me = self(), now = Date.now(), dt = (now - last) / 1000;
  last = now;
  lowest = Math.min(lowest, me.hp / me.maxHp);
  if (me.hp <= 0) { if (!down) deaths++; down = true; break; }
  if (Math.hypot(me.x - pos.x, me.y - pos.y) > 160) pos = { x: me.x, y: me.y };
  run.learn(...book());
  const staffTargets = () => staffHealTargets(me, (room.state as any).players.entries()).targets;
  const step = run.step({ me, staffTargets, camps, bodyOf, mobs: [...(room.state as any).monsters.values()], pills: 0, now, steering: false, headFor: (to) => headFor(me.map, pos, to) }, DEFAULTS);
  if (step.action) room.send('skill', step.action);
  const far = Math.hypot(step.dx, step.dy);
  if (far > 0.05) {
    pos = walk(me.map, pos, { x: pos.x + step.dx * me.speed * dt, y: pos.y + step.dy * me.speed * dt }, far * me.speed * dt);
    room.send('move', pos);
  }
}
const p = world.state.players.get(room.sessionId), lived = (Date.now() - started) / 1000;
console.log(`RESULT ${only}: ${deaths ? 'died' : 'alive'} after ${lived.toFixed(1)} s, lowest health ${Math.round(lowest * 100)}%, ${run.kills} kills, layer ${p.layer}`);
await room.leave();
await close();
process.exit(deaths || !run.kills ? 1 : 0);
