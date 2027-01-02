import { leaveParty, partyLeader, partyMembers, partyOf } from './party.js';
import { containsBannedWord } from './text-filter.js';
import { assertCanContact } from './moderation.js';
import { Router, type Request } from 'express';
import { sql } from 'kysely';
import { pool } from './db.js';
import { changed, first, guildIdOf, qb, run, type Queryable } from './query.js';
import { authMiddleware } from './auth.js';
import { guildHeir } from './account-deletion.js';
import { SECTS, sectRank, SECT_TASKS_PER_DAY, SECT_TASK_REWARD, SECT_CREDIT, schoolOf } from './sects.js';
import { GameError, giveItem, myCharacterId, onlineCharacters, periodStamps, spendStones, takeItem, text, uuid, withCharacters, withMyCharacter } from './character.js';
import { RITUAL_GOAL } from './guild-rules.js';

export const socialRouter: Router = Router();
socialRouter.use(authMiddleware);

// Sect
socialRouter.post('/sect/join', async (req, res) => {
  if (!SECTS.includes(req.body?.sect)) throw new GameError('Tông môn: ' + SECTS.join(', '));
  res.json(await withMyCharacter(req, (c) => {
    if (c.state.sect !== req.body.sect) { c.state.sect = req.body.sect; c.state.sectContribution = 0; }
    return { sect: c.state.sect, contribution: c.state.sectContribution };
  }));
});
socialRouter.post('/sect/task', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    if (!c.state.sect) throw new GameError('Hãy bái nhập tông môn trước');
    const day = periodStamps().daily;
    const tasks = c.state.sectTasks?.day === day ? c.state.sectTasks : { day, count: 0 };
    if (tasks.count >= SECT_TASKS_PER_DAY) throw new GameError(`Mỗi ngày làm tối đa ${SECT_TASKS_PER_DAY} nhiệm vụ tông môn`);
    if (req.body?.school !== undefined) {
      const school = schoolOf(c.state.sect);
      if (!school || req.body.school !== c.state.sect) throw new GameError('Tông môn đã thay đổi, hãy xem lại nhiệm vụ');
      takeItem(c, school.item, school.amount);
    } else takeItem(c, 'Linh Thảo', 2);
    c.state.sectTasks = { day, count: tasks.count + 1 };
    c.state.sectContribution = (c.state.sectContribution || 0) + SECT_CREDIT;
    c.spirit_stones += SECT_TASK_REWARD;
    const rank = sectRank(c.state.sectContribution);
    return { contribution: c.state.sectContribution, rank, spiritStones: c.spirit_stones };
  }));
});

// Guild
const GUILD_LIMIT = 50;
const PARTY_LIMIT = 5;
const online = (id: string) => !!onlineCharacters.get(id)?.chatClient();
const person = ({ id, name }: { id: string; name: string }) => ({ name, online: online(id) });
const myId = (req: Request) => myCharacterId((req as any).userId);

async function pair(req: Request) {
  const me = await myId(req);
  const name = text(req.body?.name, 'Tên nhân vật', 24);
  const target = (await first(pool, qb.selectFrom('characters').select('id').where('name', '=', name)))?.id;
  if (!target) throw new GameError('Không tìm thấy nhân vật', 404);
  if (target === me) throw new GameError('Không thể chọn chính mình');
  return { me, target };
}

/** With .forUpdate() it locks the guild, after the characters. */
const guildLeader = (id: string) => qb.selectFrom('guilds').select('leader_character_id').where('id', '=', id);
const guildSize = async (client: Queryable, id: string) =>
  (await first(client, qb.selectFrom('characters').select(eb => eb.fn.countAll<number>().as('size')).where(guildIdOf('characters'), '=', id)))!.size;
const withdrawApplications = (applicantId: string) => qb.deleteFrom('guild_applications').where('applicant_id', '=', applicantId);
socialRouter.get('/guilds', async (req, res) => {
  const me = await myId(req);
  const mine = await first(pool, qb.selectFrom('guilds as g')
    .innerJoin('characters as c', join => join.on(eb => eb(guildIdOf('c'), '=', eb.cast<string>('g.id', 'text'))))
    .selectAll('g').where('c.id', '=', me));
  if (!mine) {
    const guilds = await run(pool, qb.selectFrom('guilds as g').select(eb => ['g.id', 'g.name', 'g.level', 'g.fund',
      eb.selectFrom('characters').select(c => c.fn.countAll<number>().as('size')).where(guildIdOf('characters'), '=', eb.cast<string>('g.id', 'text')).as('size'),
      eb.exists(eb.selectFrom('guild_applications').select('guild_id').whereRef('guild_id', '=', 'g.id').where('applicant_id', '=', me)).as('pending')])
      .orderBy('level', 'desc').orderBy('fund', 'desc').orderBy('g.name').limit(100));
    return res.json({ guilds, limit: GUILD_LIMIT });
  }
  const members = await run(pool, qb.selectFrom('characters').select(['id', 'name']).where(guildIdOf('characters'), '=', mine.id).orderBy('name'));
  const leader = mine.leader_character_id === me;
  const applications = leader ? (await run(pool, qb.selectFrom('guild_applications as a')
    .innerJoin('characters as c', 'c.id', 'a.applicant_id').innerJoin('guilds as g', 'g.id', 'a.guild_id')
    .select(['c.id', 'c.name']).where('g.id', '=', mine.id).where('g.leader_character_id', '=', me).orderBy('c.name'))).map(person) : [];
  res.json({ mine, leader, week: periodStamps().weekly, limit: GUILD_LIMIT, applications,
    members: members.map(c => ({ ...person(c), leader: c.id === mine.leader_character_id })) });
});
socialRouter.post('/guild/create', async (req, res) => {
  const name = text(req.body?.name, 'Tên bang', 24, 2);
  if (containsBannedWord(name)) throw new GameError('Tên bang chứa từ cấm');
  const guild = await withMyCharacter(req, async (c, client) => {
    if (c.state.guildId) throw new GameError('Hãy rời bang hiện tại trước');
    if (await first(client, qb.selectFrom('guilds').select('id').where('name', '=', name))) throw new GameError('Tên bang đã có người dùng', 409);
    spendStones(c, 50);
    const created = (await first(client, qb.insertInto('guilds').values({ name, leader_character_id: c.id }).returningAll()))!;
    await run(client, withdrawApplications(c.id));
    c.state.guildId = created.id;
    return created;
  });
  res.status(201).json({ guild });
});
socialRouter.post('/guild/join', async (req, res) => {
  const id = uuid(req.body?.id), me = await myId(req);
  const leader = (await first(pool, guildLeader(id)))?.leader_character_id;
  if (!leader) throw new GameError('Không tìm thấy bang', 404);
  await withCharacters([me, leader], async (chars, client) => {
    if (chars.get(me)!.state.guildId) throw new GameError('Hãy rời bang hiện tại trước');
    const guild = await first(client, guildLeader(id).forUpdate());
    if (!guild) throw new GameError('Không tìm thấy bang', 404);
    if (guild.leader_character_id !== leader) throw new GameError('Bang đã đổi chủ, hãy thử lại', 409);
    await assertCanContact(me, leader, client);
    if (await guildSize(client, id) >= GUILD_LIMIT) throw new GameError('Bang đã đầy');
    await run(client, qb.insertInto('guild_applications').values({ guild_id: id, applicant_id: me }).onConflict(oc => oc.doNothing()));
  });
  res.json({ message: 'Đã gửi đơn xin vào bang' });
});

for (const action of ['approve', 'reject', 'kick', 'transfer']) {
  socialRouter.post('/guild/' + action, async (req, res) => {
    const { me, target } = await pair(req);
    const id = uuid(req.body?.id);
    await withCharacters([me, target], async (chars, client) => {
      const guild = await first(client, guildLeader(id).forUpdate());
      if (chars.get(me)!.state.guildId !== id || guild?.leader_character_id !== me) throw new GameError('Chỉ bang chủ được quản lý bang', 403);
      const member = chars.get(target)!;
      if (action === 'approve' || action === 'reject') {
        if (!await changed(client, withdrawApplications(target).where('guild_id', '=', id))) throw new GameError('Đơn không còn hiệu lực', 409);
        if (action === 'reject') return;
        await assertCanContact(me, target, client);
        if (member.state.guildId) throw new GameError('Người này đã có bang');
        if (await guildSize(client, id) >= GUILD_LIMIT) throw new GameError('Bang đã đầy');
        member.state.guildId = id;
        await run(client, withdrawApplications(target));
        return;
      }
      if (member.state.guildId !== id) throw new GameError('Người này không thuộc bang');
      if (action === 'kick') member.state.guildId = null;
      else {
        await assertCanContact(me, target, client);
        await run(client, qb.updateTable('guilds').set({ leader_character_id: target }).where('id', '=', id));
      }
    });
    res.json({ ok: true });
  });
}
socialRouter.post('/guild/contribute', async (req, res) => {
  const { old_level, ...guild } = await withMyCharacter(req, async (c, client) => {
    if (!c.state.guildId) throw new GameError('Chưa vào bang');
    spendStones(c, 20);
    const { weekly } = periodStamps();
    const guild = await first(client, qb.updateTable('guilds').set(eb => ({
      fund: eb('fund', '+', 20), level: sql`1+((fund+20)/200)`, ritual_week: weekly,
      ritual_count: eb.case().when('ritual_week', '=', weekly).then(eb('ritual_count', '+', 1)).else(1).end(),
    })).where('id', '=', c.state.guildId).returningAll().returning(sql<number>`old.level`.as('old_level')));
    c.state.ritualGift = { week: weekly, guild: c.state.guildId };
    if (!guild) throw new GameError('Không tìm thấy bang', 404);
    return guild;
  });
  // A new level raises the bonus of every member, not only of the one who paid for it.
  if (guild.level !== old_level) {
    await Promise.all([...onlineCharacters.values()].filter(p => p.contacts.guildId === guild.id).map(p => p.reload()));
  }
  res.json({ guild });
});
socialRouter.post('/guild/ritual', async (req, res) => {
  res.json(await withMyCharacter(req, async (c, client) => {
    const { weekly } = periodStamps();
    const { guildId, ritualGift, ritualClaim } = c.state;
    if (ritualClaim === weekly) throw new GameError('Đã nhận thưởng tuần này');
    if (!guildId || ritualGift?.week !== weekly || ritualGift.guild !== guildId) throw new GameError('Cần góp quỹ cho bang tuần này');
    const done = await first(client, qb.selectFrom('guilds').select('id').where('id', '=', guildId)
      .where('ritual_week', '=', weekly).where('ritual_count', '>=', RITUAL_GOAL).forUpdate());
    if (!done) throw new GameError('Tụ Linh Trận chưa hoàn thành');
    giveItem(c, 'Hồi Xuân Đan');
    c.state.ritualClaim = weekly;
    return { received: 'Hồi Xuân Đan' };
  }));
});
socialRouter.post('/guild/leave', async (req, res) => {
  const me = await myCharacterId((req as any).userId);
  // Naming a leader waits for that character's row, so the heir is locked along with the one leaving, before the guild.
  // The members may change until then: go again when somebody else turns out to be next.
  const leave = async () => {
    const led = await first(pool, qb.selectFrom('guilds').select('id').where('leader_character_id', '=', me));
    const heir = led && await first(pool, guildHeir(led.id, me));
    return withCharacters(heir ? [me, heir.id] : [me], async (chars, client) => {
      const c = chars.get(me)!, id = c.state.guildId;
      const guild = id && await first(client, guildLeader(id).forUpdate());
      if (guild?.leader_character_id === me) {
        const next = await first(client, guildHeir(id, me));
        if (next && !chars.has(next.id)) return false;
        if (next) await run(client, qb.updateTable('guilds').set({ leader_character_id: next.id }).where('id', '=', id));
        else await run(client, qb.deleteFrom('guilds').where('id', '=', id));
      }
      c.state.guildId = null;
      return true;
    });
  };
  while (!(await leave()));
  res.json({ ok: true });
});

// Party
const dropInvites = (inviteeId: string) => qb.deleteFrom('party_invites').where('invitee_id', '=', inviteeId);
socialRouter.get('/parties', async (req, res) => {
  const me = await myId(req);
  const rows = await run(pool, qb.selectFrom('parties as p').innerJoin('party_members as m', 'm.party_id', 'p.id')
    .innerJoin('characters as c', 'c.id', 'm.character_id').select(['p.id as party_id', 'p.leader_character_id', 'c.id', 'c.name'])
    .where('p.id', '=', partyOf(me)).orderBy('c.name'));
  if (rows.length) return res.json({ id: rows[0].party_id, limit: PARTY_LIMIT, leader: rows[0].leader_character_id === me,
    members: rows.map(c => ({ ...person(c), leader: c.id === c.leader_character_id })) });
  const invites = await run(pool, qb.selectFrom('party_invites as i').innerJoin('parties as p', 'p.id', 'i.party_id')
    .innerJoin('characters as c', 'c.id', 'p.leader_character_id').select(['p.id', 'c.name']).where('i.invitee_id', '=', me).orderBy('c.name'));
  res.json({ invites, limit: PARTY_LIMIT });
});
socialRouter.post('/party/create', async (req, res) => {
  const { party, charId } = await withMyCharacter(req, async (c, client) => {
    if (await first(client, partyOf(c.id))) throw new GameError('Hãy rời tổ đội hiện tại trước', 409);
    const created = (await first(client, qb.insertInto('parties').values({ leader_character_id: c.id }).returningAll()))!;
    await run(client, qb.insertInto('party_members').values({ party_id: created.id, character_id: c.id }));
    await run(client, dropInvites(c.id));
    return { party: created, charId: c.id };
  });
  await onlineCharacters.get(charId)?.reload();
  res.status(201).json({ party });
});

for (const action of ['invite', 'kick']) {
  socialRouter.post('/party/' + action, async (req, res) => {
    const { me, target } = await pair(req);
    await withCharacters([me, target], async (_chars, client) => {
      const id = (await first(client, partyOf(me)))?.party_id;
      const party = id ? await first(client, partyLeader(id).forUpdate()) : undefined;
      if (!id || party?.leader_character_id !== me) throw new GameError('Chỉ đội trưởng được quản lý đội', 403);
      if (action === 'kick') {
        const removed = await changed(client, qb.deleteFrom('party_members').where('party_id', '=', id).where('character_id', '=', target));
        if (!removed) throw new GameError('Người này không thuộc đội');
      } else {
        await assertCanContact(me, target, client);
        if (await first(client, partyOf(target))) throw new GameError('Người này đã có đội');
        if ((await run(client, partyMembers(id))).length >= PARTY_LIMIT) throw new GameError('Đội đã đầy');
        await run(client, qb.insertInto('party_invites').values({ party_id: id, invitee_id: target }).onConflict(oc => oc.doNothing()));
      }
    });
    if (action === 'kick') await onlineCharacters.get(target)?.reload();
    res.json({ message: action === 'invite' ? 'Đã gửi lời mời' : 'Đã đưa thành viên ra khỏi đội' });
  });
}

socialRouter.post('/party/join', async (req, res) => {
  const id = uuid(req.body?.id), me = await myId(req);
  const leader = (await first(pool, partyLeader(id)))?.leader_character_id;
  if (!leader) throw new GameError('Không tìm thấy tổ đội', 404);
  await withCharacters([me, leader], async (_chars, client) => {
    if (await first(client, partyOf(me))) throw new GameError('Hãy rời tổ đội hiện tại trước', 409);
    const party = await first(client, partyLeader(id).forUpdate());
    const invite = await first(client, qb.selectFrom('party_invites').select('party_id').where('party_id', '=', id).where('invitee_id', '=', me));
    if (party?.leader_character_id !== leader || !invite) throw new GameError('Cần lời mời của đội trưởng', 403);
    await assertCanContact(me, leader, client);
    if ((await run(client, partyMembers(id))).length >= PARTY_LIMIT) throw new GameError('Đội đã đầy');
    await run(client, qb.insertInto('party_members').values({ party_id: id, character_id: me }));
    await run(client, dropInvites(me));
  });
  await onlineCharacters.get(me)?.reload();
  res.json({ ok: true });
});

socialRouter.post('/party/decline', async (req, res) => {
  await withMyCharacter(req, async (c, client) => {
    await run(client, dropInvites(c.id).where('party_id', '=', uuid(req.body?.id)));
  });
  res.json({ ok: true });
});

socialRouter.post('/party/leave', async (req, res) => {
  await leaveParty(await myId(req));
  res.json({ ok: true });
});
