// Entry point of the image: refuses an open server without a key, starts the game, then makes sure the test accounts exist.
export {}; // a module, so that await works at the top level
const { TEST_BIND, TEST_KEY = '', PORT = '2567' } = process.env;
if (TEST_BIND !== '127.0.0.1' && TEST_KEY.length < 16) {
  console.error('Other machines can reach this server and it has no limits: set TEST_KEY to at least 16 characters (openssl rand -hex 16).');
  process.exit(1);
}
const { pool } = await import('../dist-server/db.js');
const { manageDemo, provisionDemo, testLoadout } = await import('./demo.ts');
const action = process.argv[2];
if (action) {
  if (action !== 'reset' && action !== 'revoke' && action !== 'grant') throw new Error('Expected reset, revoke or grant');
  await manageDemo(action);
  await pool.end();
  console.log('Demo account:', action);
  process.exit(0);
}
await import('../dist-server/index.js');
await provisionDemo(process.env);
const { REALMS } = await import('../dist-server/stats.js');
const { SKILLS } = await import('../dist-server/rules.js');

async function post(path: string, body: object, token?: string) {
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`, { method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', cookie: 'vhk_test_key=' + encodeURIComponent(TEST_KEY), ...(token && { authorization: 'Bearer ' + token }) } });
  const data = await r.json();
  if (!r.ok) throw new Error(`${path}: ${data.error}`);
  return data;
}
// One account per weapon, each at another realm: the first five show the five levels of skill effects.
const realms = ['Ngưng Khí', 'Trúc Cơ', 'Kết Đan', 'Nguyên Anh', 'Hóa Thần', 'Vấn Đỉnh', 'Đại Thiên Tôn', 'Đạp Thiên'];
const weapons = ['Kiếm', 'Đao', 'Trượng', 'Quyền', 'Cung', 'Quạt', 'Thương', 'Bút'];
for (const [i, weapon] of weapons.entries()) {
  const email = `test${i + 1}@test.local`, name = 'Test ' + weapon, realm = realms[i];
  if (!SKILLS[weapon] || !REALMS.includes(realm)) throw new Error(`Unknown weapon or realm: ${weapon}, ${realm}`);
  if ((await pool.query('select 1 from characters where name=$1', [name])).rows[0]) continue;
  await pool.query('delete from users where email=$1', [email]); // left by a start that stopped halfway
  const { token } = await post('/api/auth/register', { email, password: 'test12345' });
  const { character } = await post('/api/auth/character', { name, gender: i % 2 ? 'nữ' : 'nam', weapon }, token);
  const state = { ...character.state, ...testLoadout };
  await pool.query('update characters set realm=$1,layer=$2,cultivation=$3,spirit_stones=999999,state=$4 where id=$5',
    [realm, i ? 1 : 5, i ? 999999 : 480, JSON.stringify(state), character.id]);
}
console.log('Test accounts ready: test1@test.local to test8@test.local');
