// Self effects of E. Party effects are covered in party-e.test.ts.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { matchMaker } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { COOLDOWN_MS, HEAL_SKILLS, healSkill, healSkillText } from '../dist-server/rules.js';
import { gains } from '../design/mo-phong-kiem.ts';
import { boot, sleep, waitFor } from './helpers.ts';

const { player, ws, close } = await boot();
after(close);

// Away from the NPCs and the camps, so nothing protects the player and no monster interferes.
const AT = { map: 'battlefield', x: 200, y: 550 };

async function enter(weapon: string) {
  const hero = await player({ ...AT, weapon });
  const room = await new Client(ws).joinOrCreate('world', { token: hero.token });
  const effects: number[] = [], cuts: { skills: string[]; ms: number }[] = [], answers: string[] = [], vfx: any[] = [];
  room.onMessage('*', () => {});
  room.onMessage('effect', (m) => effects.push(m.ms));
  room.onMessage('cooldownCut', (m) => cuts.push(m));
  room.onMessage('result', (m) => answers.push(m.text));
  room.onMessage('vfx', (v) => vfx.push(v));
  const world: any = matchMaker.getLocalRoomById(room.roomId), self = () => world.state.players.get(room.sessionId);
  await waitFor(self, 'join');
  for (const m of world.state.monsters.values()) if (m.map === AT.map) m.alive = false;
  const id = room.sessionId;
  /** Casts a skill that is off cooldown and waits until the server has handled it. */
  const cast = async (skill: string) => {
    world.cooldowns.get(id)?.delete(skill);
    const before = answers.length + vfx.length;
    room.send('skill', skill);
    await waitFor(() => answers.length + vfx.length > before, `answer to ${skill}`);
    await sleep(50);
  };
  /** A monster next to the player that survives anything. */
  const dummy = () => {
    const mob = [...world.state.monsters.values()].find((m: any) => m.map === AT.map);
    Object.assign(mob, { alive: true, hp: 1e6, maxHp: 1e6, x: self().x + 100, y: self().y });
    world.damage = Object.getPrototypeOf(world).damage;
    world.monsterHit = () => {}; // it must not bite back
    return mob;
  };
  return { hero, room, world, self, id, effects, cuts, answers, vfx, cast, dummy };
}
type Hero = Awaited<ReturnType<typeof enter>>;

/** The effect starts, a new cast starts it over, and it ends by itself at the new time. */
async function lasts(h: Hero, ms: number, active: () => boolean) {
  await h.cast('e');
  assert.ok(active(), 'on');
  assert.deepEqual(h.effects, [ms]);
  await sleep(ms / 2);
  await h.cast('e');
  assert.deepEqual(h.effects, [ms, ms]);
  await sleep(ms * 3 / 4); // past the end of the first cast
  assert.ok(active(), 'a new cast starts the time over');
  await waitFor(() => h.effects.at(-1) === 0, 'end', ms);
  assert.ok(!active(), 'off');
}

test('Định Căn takes a fifth off every blow for four seconds', async () => {
  const h = await enter('Quyền'), p = h.self();
  const hit = async (amount: number) => { p.hp = p.maxHp; await h.world.damage(h.id, p, amount); return p.maxHp - p.hp; };
  await lasts(h, HEAL_SKILLS['Quyền'].ms!, () => h.world.taken(p, 100) === 80);
  assert.equal(await hit(30), 30);
  await h.cast('e');
  assert.equal(await hit(30), 24);
  await h.cast('e');
  assert.equal(await hit(30), 24, 'casting again does not add up');
  await h.room.leave();
});

test('the numbers over a guarded player are what the blows really take', async () => {
  const h = await enter('Quyền'), p = h.self();
  const boss: any = [...h.world.state.monsters.values()].find((m: any) => m.boss && m.map !== AT.map);
  Object.assign(boss, { map: AT.map, x: p.x + 40, y: p.y, spawnX: p.x + 40, spawnY: p.y, hp: 1e6, maxHp: 1e6, alive: true });
  h.world.startEffect(h.id, p, { ...HEAL_SKILLS['Quyền'], ms: 15_000 });
  p.maxHp = p.hp = 1e6;
  const own = () => h.vfx.filter((v) => v.fromId === boss.id);
  const blow = await waitFor(() => own().find((v) => v.skill === 'normal'), 'a blow', 5000);
  assert.equal(blow.dmg, Math.round((4 + boss.level * 2) * .8));
  const blast = await waitFor(() => own().find((v) => v.skill === 'r'), 'the red zone', 10_000);
  assert.equal(blast.guarded[h.id], Math.round(blast.dmg * .8));
  await h.world.waitForCombat(p);
  const lost = 1e6 - p.hp, blows = own().filter((v) => v.skill === 'normal').length;
  assert.equal(lost, blows * blow.dmg + blast.guarded[h.id]);
  boss.alive = false;
  await h.room.leave();
});

test('the skill sheet says what the numbers are', () => {
  assert.deepEqual(['Kiếm', 'Quyền', 'Quạt', 'Cung', 'Đao'].map((w) => healSkillText(healSkill(w))), [
    'Trong 6 giây, mỗi đòn trúng làm các chiêu tấn công khác hồi nhanh hơn 0,3 giây', 'Giảm 20% sát thương phải chịu trong 4 giây',
    'Hồi 25% linh lực tối đa', 'Chạy nhanh hơn 20% trong 3 giây', '']);
  assert.deepEqual(['Bút', 'Thương'].map(w => [healSkill(w).healPct, healSkillText(healSkill(w))]), [
    [18, 'Hồi 8% máu tối đa cho tối đa 4 đồng đội gần nhất trong tầm 160, mỗi người nhận một lần trong 5 giây'],
    [16, 'Giảm 15% sát thương phải chịu trong 4 giây cho mình và tối đa 4 đồng đội gần nhất trong tầm 160, không cộng dồn'],
  ]);
});

test('Phong Hành Thuật makes the walk a fifth faster for three seconds, and not beyond a mount', async () => {
  const h = await enter('Cung'), p = h.self();
  const seen = () => (h.room.state as any).players.get(h.id).speed;
  await lasts(h, HEAL_SKILLS['Cung'].ms!, () => p.speed === 288);
  assert.equal(p.speed, 240);
  await waitFor(() => seen() === 240, 'the client is told the speed it may walk at');
  await h.cast('e');
  await waitFor(() => seen() === 288, 'faster on the client');
  p.baseSpeed = 360; h.world.setSpeed(p);
  assert.equal(p.speed, 360, 'it does not add up with a mount');
  await h.room.leave();
});

test('Lưu Thủy gives back a quarter of the spirit power, never above the maximum, and still costs 12', async () => {
  const h = await enter('Quạt'), p = h.self();
  p.hp = 1; p.mp = 40;
  await h.cast('e');
  assert.equal(p.mp, 40 - 12 + p.maxMp / 4);
  assert.equal(p.hp, 1 + Math.round(p.maxHp * .14));
  p.mp = p.maxMp;
  await h.cast('e');
  assert.equal(p.mp, p.maxMp);
  p.mp = 11; p.hp = 1;
  await h.cast('e');
  assert.match(h.answers.at(-1)!, /Không đủ linh lực/);
  assert.equal(p.hp, 1);
  assert.ok(p.mp < 12 + p.maxMp / 4, 'no spirit power out of nothing');
  assert.deepEqual(h.effects, [], 'nothing lasting');
  await h.room.leave();
});

test('Thanh Phong Bất Tuyệt: every hit brings the other attacks closer, never past ready', async () => {
  const h = await enter('Kiếm'), p = h.self();
  h.dummy();
  const at = (k: string) => h.world.sessions.cooldownAt(h.id, k);
  await lasts(h, HEAL_SKILLS['Kiếm'].ms!, () => !!h.world.liveEffect(p)?.cutMs);

  await h.cast('e');
  await h.cast('q'); await h.cast('w'); await h.cast('r');
  // q was cut by w and r, w only by r: the skill that hits is not cut.
  assert.deepEqual(h.cuts.map((c) => [c.skills.join(), c.ms]), [['q', 300], ['q,w', 300]]);
  const sentAt = Date.now() - 100;
  for (const k of ['q', 'w', 'r', 'e']) h.world.sessions.setCooldown(h.id, k, sentAt);
  await h.cast('normal');
  assert.deepEqual(h.cuts.at(-1), { skills: ['q', 'w', 'r'], ms: 300 });
  assert.deepEqual([at('q'), at('w'), at('r'), at('e')], [sentAt - 300, sentAt - 300, sentAt - 300, sentAt], 'its own wait is untouched');

  // Ready skills are left alone, so nothing is banked for later.
  const now = Date.now();
  for (const k of ['q', 'w', 'r']) h.world.sessions.setCooldown(h.id, k, now - COOLDOWN_MS[k]);
  const sent = h.cuts.length;
  await h.cast('normal');
  assert.equal(h.cuts.length, sent);
  assert.equal(at('q'), now - COOLDOWN_MS.q);

  // A real cut: r has 1.5 s to go, the hit makes it 1.2. Refused at once, taken before the old time is up.
  const casts = (k: string) => h.vfx.filter((v) => v.skill === k).length;
  p.mp = p.maxMp;
  const start = Date.now(), r = casts('r');
  h.world.sessions.setCooldown(h.id, 'r', start - COOLDOWN_MS.r + 1500);
  await h.cast('normal');
  h.room.send('skill', 'r'); await sleep(150);
  assert.equal(casts('r'), r, 'earlier than the new time is refused');
  await sleep(start + 1350 - Date.now());
  h.room.send('skill', 'r'); await sleep(100);
  assert.equal(casts('r'), r + 1, 'ready 0.3 s sooner');

  // Less than one cut to go: ready now, and the next wait is a whole one.
  p.mp = p.maxMp;
  const w = casts('w');
  h.world.sessions.setCooldown(h.id, 'w', Date.now() - COOLDOWN_MS.w + 250);
  h.room.send('skill', 'normal'); h.room.send('skill', 'w');
  await waitFor(() => casts('w') === w + 1, 'w at once');
  h.room.send('skill', 'w'); await sleep(150);
  assert.equal(casts('w'), w + 1, 'nothing is left over for the next wait');
  await h.room.leave();
});

test('the other weapons only heal', async () => {
  for (const weapon of ['Đao', 'Trượng']) {
    const h = await enter(weapon), p = h.self();
    p.hp = 1; p.mp = p.maxMp;
    await h.cast('e');
    assert.equal(p.hp, 1 + Math.round(p.maxHp * (weapon === 'Đao' ? .18 : .24)));
    assert.deepEqual([h.effects, p.effect, p.speed, p.mp], [[], undefined, 240, p.maxMp - 12]);
    await h.room.leave();
  }
});

test('falling, changing map and losing the game end the effect', async () => {
  const h = await enter('Cung'), p = h.self();
  const on = async () => { p.hp = p.mp = p.maxHp; await h.cast('e'); assert.equal(p.speed, 288); };
  const off = (why: string) => assert.deepEqual([p.effect, p.speed], [undefined, 240], why);

  await on();
  await h.world.damage(h.id, p, 1e6);
  off('fallen');
  Object.assign(p, AT, { hp: p.maxHp });

  await on();
  h.room.send('dungeon', 'enter');
  await waitFor(() => p.map.startsWith('bicanh:'), 'dungeon');
  off('into a secret realm');
  await on();
  h.room.send('dungeon', 'leave');
  await waitFor(() => p.map === AT.map, 'back');
  off('out of it');

  await on();
  h.world.sessions.cooldowns.get(h.id)?.delete('e');
  const visited = h.world.state.portals.find((g: any) => g.map === AT.map);
  p.x = visited.x; p.y = visited.y;
  h.room.send('travel');
  await waitFor(() => p.map !== AT.map, 'through the gate');
  off('through a gate');

  await on();
  h.world.onDrop = Object.getPrototypeOf(h.world).onDrop;
  h.world.onDrop(h.world.clients.getById(h.id));
  off('connection lost');

  await on();
  await h.room.leave();
  await waitFor(() => !h.world.state.players.get(h.id), 'gone');
  off('left the game');
});

test('Thanh Phong Bất Tuyệt adds no more than 8% to the damage of Kiếm', () => {
  for (const { realm, gap, percent } of gains()) assert.ok(percent <= 8, `${realm}, ${gap} ms: ${percent.toFixed(1)}%`);
});
