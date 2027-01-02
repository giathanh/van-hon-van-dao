// Ten characters right before their first tribulation, for people who have never tried one (#619). The rules are those of the real game, and the results are written down.
// Run: pnpm run build && TRIALS_HOST=<address of this computer on the shared Wi-Fi> node test/first-trials.ts      (Ctrl+C stops it; starting it again keeps the results)
//   Each person opens one link, /choi/1 to /choi/10, on a computer or a phone. Only the first attempt of a link counts.
//   --report   prints the results and ends
//   --reset    forgets all results and makes ten new characters
// TEST_DATABASE_URL and TRIALS_PORT (default 2619) as needed. Never point this at the database of a real server: it makes one of its own, vhvd_first_trials.
import { randomBytes } from 'node:crypto';
import net from 'node:net';
import pg from 'pg';
import { frontDoor } from './front-door.ts';

const ADMIN_URL = process.env.TEST_DATABASE_URL || 'postgres://cuutieu:cuutieu_dev@127.0.0.1:5432/cuutieu', NAME = 'vhvd_first_trials', PLAYERS = 10;
const flag = (name: string) => process.argv.includes(name);
const host = process.env.TRIALS_HOST ?? '127.0.0.1', port = Number(process.env.TRIALS_PORT || 2619);

const admin = new pg.Client({ connectionString: ADMIN_URL }); await admin.connect();
if (flag('--reset')) await admin.query(`drop database if exists ${NAME}`); // refused while the server of another run still uses it
if (!(await admin.query('select 1 from pg_database where datname=$1', [NAME])).rowCount) await admin.query(`create database ${NAME}`);
await admin.end();
const url = new URL(ADMIN_URL); url.pathname = '/' + NAME;
const inner = await new Promise<number>(resolve => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port: free } = s.address() as net.AddressInfo; s.close(() => resolve(free)); }); });
Object.assign(process.env, { DATABASE_URL: url.href, PORT: String(inner), AUTH_SECRET: randomBytes(32).toString('hex'), DEMO_ENABLED: 'false' });
delete process.env.DEMO_PASSWORD;

const db = new pg.Pool({ connectionString: url.href, max: 3 });
await db.query(`create table if not exists first_trials(id serial primary key, name text, result text, seconds real, hp_pct real, device text, at timestamptz default now())`);
const summary = async () => {
  const rows = (await db.query('select * from first_trials order by id')).rows, first = new Map<string, any>();
  for (const r of rows) if (!first.has(r.name)) first.set(r.name, r);
  const all = [...first.values()], count = (result: string) => all.filter(r => r.result === result).length, done = count('thắng') + count('thua');
  console.table(all.map(r => ({ 'Người chơi': r.name, 'Lượt đầu': r.result, 'Trụ (giây)': Math.round(r.seconds * 10) / 10, 'Máu còn (%)': Math.round(r.hp_pct), 'Thiết bị': r.device })));
  console.log(`Lượt đầu: ${count('thắng')}/${done} thắng, ${count('bỏ dở')} bỏ dở, còn ${PLAYERS - all.length} người chưa thử. Mục tiêu khoảng 8/10.`);
};
if (flag('--report')) { await summary(); await db.end(); process.exit(0); }

const at = '../dist-server/';
const { signToken } = await import(at + 'auth.js'), { standardRing } = await import(at + 'soul-ring-rules.js'), { tribulationNeed } = await import(at + 'rules.js');
const { Tribulations } = await import(at + 'tribulation-run.js');
const devices = new Map<string, string>();
const note = async (name: string, result: string, run: any, hpPct: number) => {
  await db.query('insert into first_trials(name,result,seconds,hp_pct,device) values($1,$2,$3,$4,$5)', [name, result, (Date.now() - run.startedAt) / 1000, hpPct, devices.get(name) ?? '']);
  console.log(`${new Date().toLocaleTimeString()} ${name}: ${result}`); await summary();
};
// Only listens: the results stay those of the server.
const { finish, abort } = Tribulations.prototype;
Tribulations.prototype.finish = async function (run: any, fighter: any, success: boolean) {
  const { name } = fighter, pct = 100 * fighter.hp / fighter.maxHp, startedAt = run.startedAt;
  await finish.call(this, run, fighter, success); await note(name, success ? 'thắng' : 'thua', { startedAt }, pct);
};
Tribulations.prototype.abort = async function (sessionId: string, p: any, text: string) {
  const run = this.runOf(sessionId), { name } = p, pct = 100 * p.hp / p.maxHp;
  await abort.call(this, sessionId, p, text);
  if (run && !run.settling) await note(name, 'bỏ dở', run, pct);
};
await import(at + 'index.js');

const nameOf = (n: number) => `Tân Thủ ${n}`;
for (let n = 1; n <= PLAYERS; n++) { // the last things before a first tribulation: layer 9, a full bar and one ring; no pill
  if ((await db.query('select 1 from characters where name=$1', [nameOf(n)])).rowCount) continue;
  const call = async (path: string, token = '', body = {}) => {
    const r = await fetch(`http://127.0.0.1:${inner}/api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
    return r.json();
  };
  const { token } = await call('guest'); await call('character', token, { name: nameOf(n), gender: 'nam', weapon: 'Kiếm' });
  await db.query('update characters set layer=9, cultivation=$2, onboarding_step=6, state=state||$3 where name=$1', [nameOf(n), tribulationNeed(0), JSON.stringify({ soulRings: [{ ...standardRing(1, 'first-trial'), source: 'hunt' }] })]);
}

const page = (body: string) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Chơi thử độ kiếp</title><body style="font:18px/1.5 sans-serif;max-width:34em;margin:2em auto;padding:0 1em;background:#14202b;color:#eee">${body}`;
const door = await frontDoor({ target: inner, host, port, extra: {
  '/choi.js': (_req, res) => { res.writeHead(200, { 'content-type': 'text/javascript' }).end(`document.getElementById('vao').onclick = e => { localStorage.setItem('cuutieu-token', e.target.dataset.token); location.href = '/'; };`); },
  '/choi': async (req, res) => {
    const n = Number(req.url!.split('/')[2]), html = (code: number, body: string) => res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page(body));
    const name = nameOf(n), user = Number.isInteger(n) ? (await db.query('select u.id, u.token_version from users u join characters c on c.user_id=u.id where c.name=$1', [name])).rows[0] : undefined;
    if (!user) { html(404, `<p>Chỉ có link từ 1 tới ${PLAYERS}.</p>`); return; }
    const agent = req.headers['user-agent'] ?? ''; devices.set(name, /iPhone|iPad/.exec(agent)?.[0] ?? (/Android/.test(agent) ? 'Android ' + (/;\s([^;)]+)\)/.exec(agent)?.[1] ?? '') : 'Máy tính'));
    // Says how to get there, not how to survive: that is what the attempt is to find out.
    html(200, `<h1>Chào ${name}!</h1><ol><li>Điện thoại thì cầm ngang. Chạm vào đất để đi; máy tính thì dùng W A S D.</li><li>Đi lại khoảng một phút cho quen tay.</li><li>Mở Menu, chọn <b>Nhân vật</b>, thẻ <b>Tu luyện</b>, bấm <b>Độ thiên kiếp</b>.</li><li>Xong lượt đầu tiên thì báo lại, thắng hay thua đều được.</li></ol><button id="vao" data-token="${signToken(user.id, user.token_version)}" style="font-size:20px;padding:.6em 1.4em">Vào chơi</button><script src="/choi.js"></script>`);
  },
} });
console.log(`\nGửi mỗi người một link:\n${Array.from({ length: PLAYERS }, (_, i) => `  ${nameOf(i + 1)}: ${door.url}choi/${i + 1}`).join('\n')}\n`);
await summary();
