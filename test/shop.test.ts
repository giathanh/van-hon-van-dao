// The shop of issue #195: every refusal leaves stones and goods alone, and the forge cannot undo a purchase.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';
import { DROP_GEAR, GEAR, GRADES, SUPPLIES, gearRefusal, gradeRank, leftToday } from '../dist-server/shop-rules.js';
import { REALMS } from '../dist-server/stats.js';

const { player, ws, close } = await boot();
after(close);
const BUY = '/api/shop/buy';
const ok = async (p: Promise<any>) => { const r = await p; assert.equal(r.status, 200, JSON.stringify(r)); return r.data; };
const refused = async (p: Promise<any>, why?: RegExp) => { const r = await p; assert.ok(r.status >= 400 && r.status < 500, JSON.stringify(r)); if (why) assert.match(r.data.error, why); };

test('the tables make sense', () => {
  for (const [id, x] of Object.entries(GEAR)) assert.ok(gradeRank(x) > 0 && REALMS.includes(x.realm) && x.price > 0, id);
  assert.equal(Object.keys(GEAR).length + Object.keys(DROP_GEAR).length, (GRADES.length - 1) * 4);
  assert.ok(SUPPLIES['Linh Thảo'].price * 2 > 25, 'or the sect task pays more than the herbs cost');
  assert.equal(gearRefusal(GEAR['weapon-linh'], 'Khai Hồn', undefined), '');
  assert.equal(leftToday('Linh Ngư', { day: '', bought: { 'Linh Ngư': 99 } }), 0);
});

test('shop', async (t) => {
  await t.test('gear needs the stones and the realm, keeps the enhancement and only goes up', async () => {
    const a = await player({ spirit_stones: 1000 });
    await refused(a.post(BUY, { id: 'weapon-huyen' }), /Ngưng Hồn/);
    assert.equal((await a.me()).spirit_stones, 1000);
    await ok(a.post('/api/extras/equipment/enhance', { slot: 'weapon' })); // 50
    await ok(a.post(BUY, { id: 'weapon-linh' }));
    let c = await a.me();
    assert.deepEqual([c.spirit_stones, c.state.equipment.weapon], [800, { name: 'Tiên Kiếm', grade: 'Linh Khí', plus: 1, atk: 15 }]);
    await refused(a.post(BUY, { id: 'weapon-linh' }), /Đã có/);

    const b = await player({ spirit_stones: 3400, realm: 'Ngưng Hồn', layer: 5 });
    await ok(b.post(BUY, { id: 'armor-dia' }));
    await refused(b.post(BUY, { id: 'armor-huyen' }), /không kém hơn/);
    await refused(b.post(BUY, { id: 'weapon-dia' }), /linh thạch/);
    await refused(b.post(BUY, { id: 'ring-huyen', quantity: 2 }));
    c = await b.me();
    assert.deepEqual([c.spirit_stones, c.state.equipment.armor.hp, c.state.equipment.weapon.name], [900, 280, 'Thanh Phong Kiếm']);
  });

  await t.test('the forge cannot replace a better piece', async () => {
    const a = await player({ spirit_stones: 1000, realm: 'Ngưng Hồn' }, { inventory: { 'Linh Thảo': 3 } });
    await ok(a.post(BUY, { id: 'weapon-huyen' }));
    await refused(a.post('/api/extras/equipment/craft', { slot: 'weapon' }));
    let c = await a.me();
    assert.deepEqual([c.spirit_stones, c.state.inventory['Linh Thảo'], c.state.equipment.weapon.name], [200, 3, 'Huyền Quang Binh']);
    await ok(a.post('/api/extras/equipment/craft', { slot: 'ring' }));
    c = await a.me();
    assert.deepEqual(c.state.equipment.ring, { name: 'Tụ Linh Giới', grade: 'Linh Khí', plus: 0, atk: 8 });
  });

  await t.test('the forged boots add damage, also those from before they had a stat', async () => {
    const a = await player({ spirit_stones: 150 });
    await ok(a.post(BUY, { id: 'boots-linh' }));
    assert.equal((await a.me()).state.equipment.boots.atk, 2);
    const b = await player({}, { equipment: { boots: { name: 'Đạp Vân Ngoa', grade: 'Linh Khí', plus: 3 } } });
    assert.deepEqual((await ok(b.get('/api/shop'))).state.equipment.boots, { name: 'Đạp Vân Ngoa', grade: 'Linh Khí', plus: 3, atk: 2 });
  });

  await t.test('an unavailable outfit cannot be bought even with enough stones', async () => {
    const a = await player({ spirit_stones: 120 });
    await refused(a.post('/api/extras/fashion/buy', { id: 'y-huyen' }), /Tạm ngừng bán, chờ hình mới/);
    assert.equal((await a.me()).spirit_stones, 120);
    assert.ok(!(await a.me()).state.fashion?.owned?.includes('y-huyen'));
  });

  await t.test('supplies stop at the daily limit, start again the next day and do not count as gathered', async () => {
    const a = await player({ spirit_stones: 10_000 });
    await ok(a.post(BUY, { id: 'Linh Thảo', quantity: 15 }));
    await refused(a.post(BUY, { id: 'Linh Thảo', quantity: 6 }), /còn mua được 5/);
    await ok(a.post(BUY, { id: 'Linh Thảo', quantity: 5 }));
    await refused(a.post(BUY, { id: 'Linh Thảo' }), /hết lượt/);
    const c = await a.me();
    assert.deepEqual([c.spirit_stones, c.state.inventory['Linh Thảo'], c.state.stats.herbs], [10_000 - 300, 1 + 20, 0]); // everybody starts with one

    const b = await player({ spirit_stones: 100 }, { shop: { day: '2020-01-01', bought: { 'Linh Ngư': 10 } } });
    await ok(b.post(BUY, { id: 'Linh Ngư' }));
    assert.equal((await ok(b.get('/api/shop'))).state.shop.bought['Linh Ngư'], 1);
  });

  await t.test('junk is refused and costs nothing', async () => {
    const a = await player({ spirit_stones: 500 });
    for (const id of ['constructor', '__proto__', 'toString', 'Ngưng Khí Đan', 5, null, undefined]) await refused(a.post(BUY, { id }));
    for (const quantity of [0, -1, 1.5, '2', 1e12]) await refused(a.post(BUY, { id: 'Linh Thảo', quantity }));
    assert.equal((await a.me()).spirit_stones, 500);
  });

  await t.test('simultaneous purchases pay once per piece and stay within stones and limit', async () => {
    const a = await player({ spirit_stones: 1000 });
    const same = await Promise.all([1, 2, 3, 4].map(() => a.post(BUY, { id: 'ring-linh' })));
    assert.equal(same.filter((r) => r.status === 200).length, 1);
    assert.equal((await a.me()).spirit_stones, 850);
    const fish = await Promise.all([1, 2, 3, 4].map(() => a.post(BUY, { id: 'Linh Ngư', quantity: 4 })));
    assert.equal(fish.filter((r) => r.status === 200).length, 2);
    const poor = await player({ spirit_stones: 100 });
    const pills = await Promise.all([1, 2, 3, 4].map(() => poor.post(BUY, { id: 'Hồi Xuân Đan' })));
    assert.equal(pills.filter((r) => r.status === 200).length, 2);
    assert.equal((await poor.me()).spirit_stones, 0);
  });

  await t.test('in the world the new piece counts at once', async () => {
    const a = await player({ spirit_stones: 1000 });
    const room = await new Client(ws).joinOrCreate<any>('world', { token: a.token });
    const self = () => room.state.players?.get(room.sessionId);
    await waitFor(() => self()?.maxHp, 'joined');
    const before = { hp: self().maxHp, bonus: self().bonus };
    await ok(a.post(BUY, { id: 'armor-linh' }));
    await ok(a.post(BUY, { id: 'weapon-linh' }));
    await waitFor(() => self().maxHp === before.hp + 60 && self().bonus === before.bonus + 10 && self().spiritStones === 700, 'new numbers');
    await room.leave();
  });
});
