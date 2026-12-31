import { inParty, leaveParty } from './party.js';
import { containsBannedWord } from './text-filter.js';
import { assertCanContact } from './moderation.js';
import { Router, type Request } from 'express';
import { pool } from './db.js';
import { authMiddleware } from './auth.js';
import { GUILD_HEIR } from './account-deletion.js';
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
  const target = (await pool.query('select id from characters where name=$1', [name])).rows[0]?.id as string | undefined;
  if (!target) throw new GameError('Không tìm thấy nhân vật', 404);
  if (target === me) throw new GameError('Không thể chọn chính mình');
  return { me, target };
}

const guildSize = "select count(*)::int as size from characters where state->>'guildId'=$1";
socialRouter.get('/guilds', async (req, res) => {
  const me = await myId(req);
  const mine = (await pool.query(`select g.* from guilds g join characters c on c.state->>'guildId'=g.id::text where c.id=$1`, [me])).rows[0];
  if (!mine) {
    const { rows } = await pool.query(`select g.id, g.name, g.level, g.fund,
      (select count(*)::int from characters where state->>'guildId'=g.id::text) as size,
      exists(select 1 from guild_applications where guild_id=g.id and applicant_id=$1) as pending
      from guilds g order by level desc, fund desc, g.name limit 100`, [me]);
    return res.json({ guilds: rows, limit: GUILD_LIMIT });
  }
  const members = await pool.query("select id,name from characters where state->>'guildId'=$1 order by name", [mine.id]);
  const leader = mine.leader_character_id === me;
  const applications = leader ? (await pool.query(`select c.id,c.name from guild_applications a join characters c on c.id=a.applicant_id
    join guilds g on g.id=a.guild_id where g.id=$1 and g.leader_character_id=$2 order by c.name`, [mine.id, me])).rows.map(person) : [];
  res.json({ mine, leader, week: periodStamps().weekly, limit: GUILD_LIMIT, applications,
    members: members.rows.map(c => ({ ...person(c), leader: c.id === mine.leader_character_id })) });
});
socialRouter.post('/guild/create', async (req, res) => {
  const name = text(req.body?.name, 'Tên bang', 24, 2);
  if (containsBannedWord(name)) throw new GameError('Tên bang chứa từ cấm');
  const guild = await withMyCharacter(req, async (c, client) => {
    if (c.state.guildId) throw new GameError('Hãy rời bang hiện tại trước');
    if ((await client.query('select id from guilds where name=$1', [name])).rows[0]) throw new GameError('Tên bang đã có người dùng', 409);
    spendStones(c, 50);
    const r = await client.query('insert into guilds(name,leader_character_id) values($1,$2) returning *', [name, c.id]);
    await client.query('delete from guild_applications where applicant_id=$1', [c.id]);
    c.state.guildId = r.rows[0].id;
    return r.rows[0];
  });
  res.status(201).json({ guild });
});
socialRouter.post('/guild/join', async (req, res) => {
  const id = uuid(req.body?.id), me = await myId(req);
  const leader = (await pool.query('select leader_character_id from guilds where id=$1', [id])).rows[0]?.leader_character_id;
  if (!leader) throw new GameError('Không tìm thấy bang', 404);
  await withCharacters([me, leader], async (chars, client) => {
    if (chars.get(me)!.state.guildId) throw new GameError('Hãy rời bang hiện tại trước');
    const guild = (await client.query('select leader_character_id from guilds where id=$1 for update', [id])).rows[0];
    if (!guild) throw new GameError('Không tìm thấy bang', 404);
    if (guild.leader_character_id !== leader) throw new GameError('Bang đã đổi chủ, hãy thử lại', 409);
    await assertCanContact(me, leader, client);
    if ((await client.query(guildSize, [id])).rows[0].size >= GUILD_LIMIT) throw new GameError('Bang đã đầy');
    await client.query('insert into guild_applications(guild_id,applicant_id) values($1,$2) on conflict do nothing', [id, me]);
  });
  res.json({ message: 'Đã gửi đơn xin vào bang' });
});

for (const action of ['approve', 'reject', 'kick', 'transfer']) {
  socialRouter.post('/guild/' + action, async (req, res) => {
    const { me, target } = await pair(req);
    const id = uuid(req.body?.id);
    await withCharacters([me, target], async (chars, client) => {
      const guild = (await client.query('select leader_character_id from guilds where id=$1 for update', [id])).rows[0];
      if (chars.get(me)!.state.guildId !== id || guild?.leader_character_id !== me) throw new GameError('Chỉ bang chủ được quản lý bang', 403);
      const member = chars.get(target)!;
      if (action === 'approve' || action === 'reject') {
        const removed = await client.query('delete from guild_applications where guild_id=$1 and applicant_id=$2', [id, target]);
        if (!removed.rowCount) throw new GameError('Đơn không còn hiệu lực', 409);
        if (action === 'reject') return;
        await assertCanContact(me, target, client);
        if (member.state.guildId) throw new GameError('Người này đã có bang');
        if ((await client.query(guildSize, [id])).rows[0].size >= GUILD_LIMIT) throw new GameError('Bang đã đầy');
        member.state.guildId = id;
        await client.query('delete from guild_applications where applicant_id=$1', [target]);
        return;
      }
      if (member.state.guildId !== id) throw new GameError('Người này không thuộc bang');
      if (action === 'kick') member.state.guildId = null;
      else {
        await assertCanContact(me, target, client);
        await client.query('update guilds set leader_character_id=$2 where id=$1', [id, target]);
      }
    });
    res.json({ ok: true });
  });
}
socialRouter.post('/guild/contribute', async (req, res) => {
  const guild = await withMyCharacter(req, async (c, client) => {
    if (!c.state.guildId) throw new GameError('Chưa vào bang');
    spendStones(c, 20);
    const { weekly } = periodStamps();
    const guild = (await client.query(`update guilds set fund=fund+20, level=1+((fund+20)/200),
      ritual_week=$2, ritual_count=case when ritual_week=$2 then ritual_count+1 else 1 end
      where id=$1 returning *`, [c.state.guildId, weekly])).rows[0];
    c.state.ritualGift = { week: weekly, guild: c.state.guildId };
    if (!guild) throw new GameError('Không tìm thấy bang', 404);
    return guild;
  });
  // A new level raises the bonus of every member, not only of the one who paid for it.
  if (guild.fund % 200 < 20) {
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
    const done = await client.query('select id from guilds where id=$1 and ritual_week=$2 and ritual_count>=$3 for update', [guildId, weekly, RITUAL_GOAL]);
    if (!done.rowCount) throw new GameError('Tụ Linh Trận chưa hoàn thành');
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
    const led = (await pool.query('select id from guilds where leader_character_id=$1', [me])).rows[0];
    const heir = led && (await pool.query(GUILD_HEIR, [led.id, me])).rows[0];
    return withCharacters(heir ? [me, heir.id] : [me], async (chars, client) => {
      const c = chars.get(me)!, id = c.state.guildId;
      const guild = id && (await client.query('select leader_character_id from guilds where id=$1 for update', [id])).rows[0];
      if (guild?.leader_character_id === me) {
        const next = (await client.query(GUILD_HEIR, [id, me])).rows[0];
        if (next && !chars.has(next.id)) return false;
        if (next) await client.query('update guilds set leader_character_id=$2 where id=$1', [id, next.id]);
        else await client.query('delete from guilds where id=$1', [id]);
      }
      c.state.guildId = null;
      return true;
    });
  };
  while (!(await leave()));
  res.json({ ok: true });
});

// Party
const partySize = 'select 1 from party_members where party_id=$1';
socialRouter.get('/parties', async (req, res) => {
  const me = await myId(req);
  const { rows } = await pool.query(`select p.id as party_id, p.leader_character_id, c.id, c.name from parties p
    join party_members m on m.party_id=p.id join characters c on c.id=m.character_id
    where p.id=(${inParty}) order by c.name`, [me]);
  if (rows.length) return res.json({ id: rows[0].party_id, limit: PARTY_LIMIT, leader: rows[0].leader_character_id === me,
    members: rows.map(c => ({ ...person(c), leader: c.id === c.leader_character_id })) });
  const invites = await pool.query(`select p.id, c.name from party_invites i join parties p on p.id=i.party_id
    join characters c on c.id=p.leader_character_id where i.invitee_id=$1 order by c.name`, [me]);
  res.json({ invites: invites.rows, limit: PARTY_LIMIT });
});
socialRouter.post('/party/create', async (req, res) => {
  const { party, charId } = await withMyCharacter(req, async (c, client) => {
    if ((await client.query(inParty, [c.id])).rows[0]) throw new GameError('Hãy rời tổ đội hiện tại trước', 409);
    const r = await client.query('insert into parties(leader_character_id) values($1) returning *', [c.id]);
    await client.query('insert into party_members(party_id,character_id) values($1,$2)', [r.rows[0].id, c.id]);
    await client.query('delete from party_invites where invitee_id=$1', [c.id]);
    return { party: r.rows[0], charId: c.id };
  });
  await onlineCharacters.get(charId)?.reload();
  res.status(201).json({ party });
});

for (const action of ['invite', 'kick']) {
  socialRouter.post('/party/' + action, async (req, res) => {
    const { me, target } = await pair(req);
    await withCharacters([me, target], async (_chars, client) => {
      const id = (await client.query(inParty, [me])).rows[0]?.party_id;
      const party = id && (await client.query('select leader_character_id from parties where id=$1 for update', [id])).rows[0];
      if (party?.leader_character_id !== me) throw new GameError('Chỉ đội trưởng được quản lý đội', 403);
      if (action === 'kick') {
        const removed = await client.query('delete from party_members where party_id=$1 and character_id=$2', [id, target]);
        if (!removed.rowCount) throw new GameError('Người này không thuộc đội');
      } else {
        await assertCanContact(me, target, client);
        if ((await client.query(inParty, [target])).rows.length) throw new GameError('Người này đã có đội');
        if ((await client.query(partySize, [id])).rows.length >= PARTY_LIMIT) throw new GameError('Đội đã đầy');
        await client.query('insert into party_invites(party_id,invitee_id) values($1,$2) on conflict do nothing', [id, target]);
      }
    });
    if (action === 'kick') await onlineCharacters.get(target)?.reload();
    res.json({ message: action === 'invite' ? 'Đã gửi lời mời' : 'Đã đưa thành viên ra khỏi đội' });
  });
}

socialRouter.post('/party/join', async (req, res) => {
  const id = uuid(req.body?.id), me = await myId(req);
  const leader = (await pool.query('select leader_character_id from parties where id=$1', [id])).rows[0]?.leader_character_id;
  if (!leader) throw new GameError('Không tìm thấy tổ đội', 404);
  await withCharacters([me, leader], async (_chars, client) => {
    if ((await client.query(inParty, [me])).rows.length) throw new GameError('Hãy rời tổ đội hiện tại trước', 409);
    const party = (await client.query('select leader_character_id from parties where id=$1 for update', [id])).rows[0];
    const invite = await client.query('select 1 from party_invites where party_id=$1 and invitee_id=$2', [id, me]);
    if (party?.leader_character_id !== leader || !invite.rows.length) throw new GameError('Cần lời mời của đội trưởng', 403);
    await assertCanContact(me, leader, client);
    if ((await client.query(partySize, [id])).rows.length >= PARTY_LIMIT) throw new GameError('Đội đã đầy');
    await client.query('insert into party_members(party_id,character_id) values($1,$2)', [id, me]);
    await client.query('delete from party_invites where invitee_id=$1', [me]);
  });
  await onlineCharacters.get(me)?.reload();
  res.json({ ok: true });
});

socialRouter.post('/party/decline', async (req, res) => {
  await withMyCharacter(req, async (c, client) => {
    await client.query('delete from party_invites where party_id=$1 and invitee_id=$2', [uuid(req.body?.id), c.id]);
  });
  res.json({ ok: true });
});

socialRouter.post('/party/leave', async (req, res) => {
  await leaveParty(await myId(req));
  res.json({ ok: true });
});
