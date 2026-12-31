// How long one pass over 1500 camp monsters takes with 200 players about. The target of issue #385 is under 10 ms.
// Run: pnpm run build:server && node test/monster-camps-bench.ts        (needs no database; PASSES=2000 for a longer run)
import { MonsterCamps } from '../dist-server/monster-camps.js';
import { MONSTER_STEP_MS } from '../dist-server/rules.js';
import { canStand, nearestGround, walk, type Point } from '../dist-server/terrain.js';
import { MONSTERS, type MonsterCamp } from '../dist-server/world.js';
import { Monster, Player } from '../dist-server/WorldRoom.js';

const CAMPS = 250, PER_CAMP = 6, PLAYERS = 200, PASSES = Number(process.env.PASSES || 500), WARM_UP = 100;
const maps = [...new Set(MONSTERS.map(m => m.map))];

function run(label: string, on: string[]) {
  const spots = MONSTERS.filter(m => on.includes(m.map) && canStand(m.map, m));
  const camps: MonsterCamp[] = Array.from({ length: CAMPS }, (_, i) => {
    const { map, x, y } = spots[i % spots.length];
    return { id: String(i), map, x, y, radius: 200, count: PER_CAMP, species: [{ name: 'Linh Thỏ', level: 30, maxHp: 1000 }] };
  });
  const rules = new MonsterCamps<Monster>(camps), mobs: Monster[] = [];
  const crowd = camps.flatMap(({ map, x, y }) => Array.from({ length: 3 }, () => ({ map, x, y }))); // makes every camp busy
  for (let i = 0; i < 200 && mobs.length < CAMPS * PER_CAMP; i++) rules.populate(i, [], crowd, [], spawn => {
    const mob = Object.assign(new Monster(), spawn); mobs.push(mob); return mob;
  });

  const goals: Point[] = [];
  const wander = (p: { map: string } & Point) => nearestGround(p.map, { x: p.x + (Math.random() - 0.5) * 600, y: p.y + (Math.random() - 0.5) * 600 });
  const hunters = Array.from({ length: PLAYERS }, (_, i) => {
    const { map, x, y } = spots[i % spots.length], player = Object.assign(new Player(), { map, ...nearestGround(map, { x: x + i % 7 * 20, y }) });
    goals.push(wander(player));
    return { id: String(i), player };
  });

  const times: number[] = [];
  let chasing = 0;
  for (let pass = 0; pass < WARM_UP + PASSES; pass++) {
    hunters.forEach(({ player }, i) => {
      Object.assign(player, walk(player.map, player, goals[i], 45));
      if (pass % 20 === i % 20) goals[i] = wander(player);
    });
    const before = mobs.map(m => m.x), start = performance.now();
    rules.move(pass * MONSTER_STEP_MS, hunters, 64, 500, () => {}, () => {});
    const ms = performance.now() - start;
    if (pass < WARM_UP) continue;
    times.push(ms);
    chasing += mobs.filter((m, i) => m.x !== before[i]).length;
  }
  times.sort((a, b) => a - b);
  const at = (part: number) => times[Math.min(times.length - 1, Math.floor(times.length * part))].toFixed(2);
  console.log(`${label}: ${mobs.length} monsters (${Math.round(chasing / PASSES)} moving), ${PLAYERS} players, ${PASSES} passes: median ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${at(1)} ms`);
}

run('all maps', maps);
run('village only', ['village']); // the largest grid, and all of them crowded together
process.exit(0);
