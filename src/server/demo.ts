import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import type { PoolClient } from 'pg';
import { first, now, qb, run } from './query.js';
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
  await run(db, qb.updateTable('characters').set({
    realm: 'Chí Tôn', layer: 9, cultivation: 999999, spirit_stones: 999999, weapon: 'Kiếm', gender: 'nam',
    map: sql`default`, x: sql`default`, y: sql`default`, updated_at: now,
    state: sql`${JSON.stringify(state)}::jsonb || jsonb_strip_nulls(jsonb_build_object('guildId', state->'guildId', 'friends', state->'friends'))`,
  }).where('id', '=', id));
}

const findDemo = (db: PoolClient) => first(db, qb.selectFrom('test_demo as d')
  .innerJoin('users as u', 'u.id', 'd.user_id')
  .innerJoin('characters as c', join => join.onRef('c.id', '=', 'd.character_id').onRef('c.user_id', '=', 'u.id'))
  .select(eb => ['d.user_id', 'd.character_id', eb.or([eb('u.is_admin', '=', true), eb('u.password_hash', 'is not', null)]).as('active')])
  .forUpdate('c'));

function passwordHash(password: string) {
  if (password.trim().length < 16 || password.length > 128) throw new Error('DEMO_PASSWORD must contain 16–128 characters');
  return hashPassword(password);
}

async function setAccess(db: PoolClient, userId: string, hash: string | null) {
  await run(db, qb.updateTable('users').set(eb => ({ is_admin: hash !== null, password_hash: hash, token_version: eb('token_version', '+', 1) }))
    .where('id', '=', userId));
  await run(db, qb.deleteFrom('password_resets').where('user_id', '=', userId));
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
    const user = await first(db, qb.insertInto('users').values({ email, password_hash: hash, is_admin: true })
      .onConflict(oc => oc.doNothing()).returning('id'));
    if (!user) throw new Error('Demo email conflict');
    const userId = user.id;
    const character = await first(db, qb.insertInto('characters').values({ user_id: userId, name, gender: 'nam', weapon: 'Kiếm' })
      .onConflict(oc => oc.doNothing()).returning('id'));
    if (!character) throw new Error('Demo character name conflict');
    const id = character.id;
    await run(db, qb.insertInto('test_demo').values({ user_id: userId, character_id: id }));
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
