// Lifts the limits in a copy of src/server: node test-server/patch.ts <folder>. Run by the Dockerfile, never on the repo itself.
// Every pattern must match exactly once, so a change of the game fails here (and in test/test-server.test.ts) instead of silently keeping a limit.
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
if (!root || path.resolve(root) === path.resolve(import.meta.dirname, '../src/server') && !fs.existsSync(path.join(root, 'dev.ts'))) {
  throw new Error('Give a copy of src/server that already holds dev.ts');
}
function sub(file: string, ...pairs: [old: string, now: string][]) {
  const at = path.join(root, file);
  let s = fs.readFileSync(at, 'utf8');
  for (const [old, now] of pairs) {
    const parts = s.split(old);
    if (parts.length !== 2) throw new Error(`${file}: expected 1 match, found ${parts.length - 1}. Update test-server/patch.ts: ${JSON.stringify(old)}`);
    s = parts.join(now);
  }
  fs.writeFileSync(at, s);
}

// Skills: no spirit power, 450 ms apart. The client reads the same file, so the buttons agree.
sub('rules.ts',
  ['q: 900, w: 1600, e: 5000, r: 9000, artifact: 5000 }', 'q: 450, w: 450, e: 450, r: 450, artifact: 450 }'],
  ['tribulationNeed(Math.max(0, REALMS.indexOf(realm))) / 10; // for pills', '1e9; // for pills'],
  ['damage: 24, mp: 6,', 'damage: 24, mp: 0,'], ['damage: 20, mp: 10,', 'damage: 20, mp: 0,'],
  ['damage: 0, mp: 12,', 'damage: 0, mp: 0,'], ['damage: 52, mp: 24,', 'damage: 52, mp: 0,']);
sub('auth.ts', ['if (++entry.count > max) throw', 'if (++entry.count > Infinity) throw']);
// Stones and items never run out, nothing has to wait.
sub('character.ts',
  ['!Object.hasOwn(c.state.inventory, item) || c.state.inventory[item] < n) {', 'false) {'],
  ['  c.state.inventory[item] -= n;\n', ''],
  ['  if (c.spirit_stones < cost) throw new GameError(`Không đủ linh thạch (cần ${cost})`);\n  c.spirit_stones -= cost;\n', ''],
  ['  c.state.cooldowns[action] = Date.now() + ms;\n', '']);
sub('sects.ts', ['SECT_TASKS_PER_DAY = 20', 'SECT_TASKS_PER_DAY = 1e9']);
sub('transfer.ts',
  ['RECEIVE_DAILY_STONE_CAP = 10_000', 'RECEIVE_DAILY_STONE_CAP = 1e9'],
  ['if (REALMS.indexOf(c.realm) > 0) return;', 'if (true) return;']);
sub('extras.ts',
  ['MAIL_DAILY_STONE_CAP = 10_000', 'MAIL_DAILY_STONE_CAP = 1e9'],
  ["    if (last.last === today) throw new GameError('Đã điểm danh hôm nay');\n", ''],
  ["    if (q.claimed) throw new GameError('Đã nhận thưởng kỳ này');\n", ''],
  ['if (q.doneKills < q.kills || q.doneHerbs < q.herbs) {', 'if (false) {']);
sub('progression.ts', ['const lack = ch ? storyLack(c, ch) :', "const lack = ch ? '' :"], ['const lack = storyLack(c, ch);', "const lack: string = '';"]);
sub('life.ts', ['CAVE_GROW_SECONDS = 30', 'CAVE_GROW_SECONDS = 5']);
sub('shop-rules.ts',
  ['REALMS.indexOf(realm) >= REALMS.indexOf(need)', 'true || REALMS.indexOf(realm) >= REALMS.indexOf(need)'],
  ['SUPPLIES[id].daily - (shop.bought[id] ?? 0)', 'SUPPLIES[id].daily'],
  ['(stones < price ?', '(false ?']); // the buttons, as spendStones() above
sub('farm-rules.ts', ['const MINUTE = 60_000;', 'const MINUTE = 5_000;']);
// The world boss comes every hour and stays until the next one.
sub('world-boss.ts', ['HOURS = [12, 20, 22]', 'HOURS = Array.from({ length: 24 }, (_, h) => h)'], ['STAY_MS = 30 *', 'STAY_MS = 60 *']);
sub('world.ts', ['MOB_RESPAWN_MS = 6_000', 'MOB_RESPAWN_MS = 3000'], ['BOSS_RESPAWN_MS = 30_000', 'BOSS_RESPAWN_MS = 5000']);
sub('WorldRoom.ts',
  ['maxMessages: 5, windowMs', 'maxMessages: 1e9, windowMs'],
  ['DUNGEON_COOLDOWN_MS = 10 * 60_000', 'DUNGEON_COOLDOWN_MS = 0'],
  ['export class WorldRoom extends', 'export const devRoom: { it?: any } = {};\nexport class WorldRoom extends'],
  ["import { assertNotBanned, verifyToken } from './auth.js';", "import { assertNotBanned, verifyToken } from './auth.js';\nimport { admits } from './dev.js';"],
  ['  maxClients = WORLD_CAPACITY;\n', '  maxClients = WORLD_CAPACITY;\n  static async onAuth(_token: string, _options: unknown, context: { headers: Headers }) { return admits(context.headers); }\n'],
  ['  onCreate() {\n', '  onCreate() {\n    devRoom.it = this;\n'],
  // Nobody dies unless /dev says so (god=0 or hp=0).
  ['  private defeat(sessionId: string, p: Player) {\n', '  private defeat(sessionId: string, p: Player) {\n    if ((p as any).god !== false) { p.hp = p.maxHp; return; }\n'],
  // No monster in reach: still play the effect, 150 px to the right.
  ["{ this.reply(client, skill, false, skillName + ': không có quái trong tầm'); return; }",
    '{ this.sessions.setCooldown(client.sessionId, skill, now); this.vfx(p.map, { skillName, skill, weapon: p.weapon, realm: p.realm, from: p.name, fromId: client.sessionId, fromKind: "player", x: p.x, y: p.y, tx: p.x + 150, ty: p.y }); return; }']);
sub('index.ts',
  ["import { farmRouter } from './farm.js';", "import { farmRouter } from './farm.js';\nimport { dev, gate } from './dev.js';"],
  ['const app = express();', 'const app = express();\napp.use(gate);'],
  ["app.get('/health'", "app.get('/dev', dev);\napp.get('/health'"]);
