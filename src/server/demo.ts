import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { hashPassword } from './auth.js';
import { tx } from './character.js';
import { MOUNTS, WINGS } from './extras.js';
import { CROPS, FARM_PRICES } from './farm-rules.js';
import { FASHION } from './fashion-rules.js';
import { DAO_ANH } from './progression.js';
import { DROP_GEAR } from './shop-rules.js';
import { TITLE_BONUSES } from './stats.js';
import { appearanceOf } from './appearance.js';

const email = 'demo@test.local', name = 'Demo Kiếm';
const pills = ['Ngưng Khí Đan', 'Trúc Cơ Đan', 'Kết Đan Hoàn', 'Nguyên Anh Đan', 'Hồi Xuân Đan'];
const items = ['Linh Thảo', 'Linh Ngư', 'Thú Cốt', ...pills, ...Object.keys(CROPS), ...Object.keys(FARM_PRICES)];

export const testLoadout = {
  inventory: Object.fromEntries(items.map(k => [k, 999])),
  daoAnh: Object.keys(DAO_ANH), titles: Object.keys(TITLE_BONUSES), daoTam: 30,
  fashion: { owned: Object.keys(FASHION), worn: {} },
  mounts: Object.keys(MOUNTS), wings: Object.keys(WINGS),
};

async function resetCharacter(db: PoolClient, id: string) {
  const pieces = Object.values(DROP_GEAR).filter(piece => piece.grade === 'Đạo Khí');
  const state = {
    ...testLoadout, appearance: appearanceOf({}), bridge: 9, bodyStar: 9, title: 'Đạp Thiên Giả',
    yiJing: 'Sinh Tử', origins: ['Kim', 'Mộc', 'Thủy'],
    equipment: Object.fromEntries(pieces.map(piece => [piece.slot, { ...piece, plus: 10 }])),
    beasts: [
      { name: 'Văn Thú', stage: 'Tiến hóa', level: 21, intimacy: 1000 },
      { name: 'Lôi Oa', stage: 'Ấu niên', level: 1, intimacy: 10 },
    ],
    activeBeast: 'Văn Thú', activeMount: 'Thái Cổ Lôi Long Cưỡi', activeWing: 'Thất Thải Tiên Dực',
  };
  // Keep social links consistent with other players and the guild leader record.
  await db.query(`update characters set realm='Đạp Thiên', layer=1, cultivation=999999, spirit_stones=999999,
    weapon='Kiếm', gender='nam', map=default, x=default, y=default, updated_at=now(),
    state=$2::jsonb || jsonb_strip_nulls(jsonb_build_object('guildId', state->'guildId', 'friends', state->'friends'))
    where id=$1`, [id, state]);
}

async function findDemo(db: PoolClient) {
  return (await db.query<{ user_id: string; character_id: string; active: boolean }>(`
    select d.user_id, d.character_id, (u.is_admin or u.password_hash is not null) as active from test_demo d
    join users u on u.id=d.user_id join characters c on c.id=d.character_id and c.user_id=u.id
    for update of c`)).rows[0];
}

function passwordHash(password: string) {
  if (password.trim().length < 16 || password.length > 128) throw new Error('DEMO_PASSWORD must contain 16–128 characters');
  return hashPassword(password);
}

async function setAccess(db: PoolClient, userId: string, hash: string | null) {
  await db.query('update users set is_admin=$2,password_hash=$3,token_version=token_version+1 where id=$1',
    [userId, hash !== null, hash]);
  await db.query('delete from password_resets where user_id=$1', [userId]);
}

export async function provisionDemo(env: NodeJS.ProcessEnv) {
  const flag = env.NODE_ENV === 'production' ? 'false' : (env.DEMO_ENABLED ?? 'true').trim().toLowerCase();
  if (!['true', 'false', '1', '0'].includes(flag)) throw new Error('DEMO_ENABLED must be true, false, 1 or 0');
  const enabled = flag === 'true' || flag === '1';
  await tx(async db => {
    const demo = await findDemo(db);
    if (!enabled) {
      if (demo?.active) await setAccess(db, demo.user_id, null);
      return;
    }
    if (demo) return;
    const password = env.DEMO_PASSWORD || randomBytes(24).toString('base64url');
    const hash = await passwordHash(password);
    const user = await db.query('insert into users(email,password_hash,is_admin) values($1,$2,true) on conflict do nothing returning id', [email, hash]);
    if (!user.rowCount) throw new Error('Demo email conflict');
    const userId = user.rows[0].id;
    const character = await db.query(`insert into characters(user_id,name,gender,weapon) values($1,$2,'nam','Kiếm')
      on conflict do nothing returning id`, [userId, name]);
    if (!character.rowCount) throw new Error('Demo character name conflict');
    const id = character.rows[0].id;
    await db.query('insert into test_demo(user_id,character_id) values($1,$2)', [userId, id]);
    await resetCharacter(db, id);
    if (!env.DEMO_PASSWORD) {
      const file = join(homedir(), `.vhvd-demo-${userId}.password`);
      await writeFile(file, password + '\n', { mode: 0o600, flag: 'wx' });
      console.info('[demo] Generated password file:', file);
    }
  });
}

// Offline only, after stopping the server so no room can write back stale state.
export async function manageDemo(action: 'reset' | 'revoke' | 'grant') {
  await tx(async db => {
    const demo = await findDemo(db);
    if (!demo) throw new Error('No matching demo account');
    if (action === 'reset') return resetCharacter(db, demo.character_id);
    const hash = action === 'grant' ? await passwordHash(process.env.DEMO_PASSWORD ?? '') : null;
    await setAccess(db, demo.user_id, hash);
  });
}
