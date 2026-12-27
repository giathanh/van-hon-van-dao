import { containsBannedWord } from './text-filter.js';
import { Router } from 'express';
import { pool } from './db.js';
import { authMiddleware } from './auth.js';
import { GUILD_HEIR } from './account-deletion.js';
import { GameError, myCharacterId, onlineCharacters, periodStamps, spendStones, takeItem, text, tx, uuid, withCharacters, withMyCharacter } from './character.js';
import { SECTS } from './sects.js';

export const socialRouter: Router = Router();
socialRouter.use(authMiddleware);
const SECT_TASKS_PER_DAY = 20;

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
    takeItem(c, 'Linh Thảo', 2);
    c.state.sectTasks = { day, count: tasks.count + 1 };
    c.state.sectContribution = (c.state.sectContribution || 0) + 20;
    c.spirit_stones += 25;
    const rank = c.state.sectContribution >= 100 ? 'Chân truyền' : c.state.sectContribution >= 40 ? 'Nội môn' : 'Ngoại môn';
    return { contribution: c.state.sectContribution, rank, spiritStones: c.spirit_stones };
  }));
});

// Guild
socialRouter.get('/guilds', async (_req, res) => {
  const r = await pool.query('select * from guilds order by level desc, fund desc limit 100');
  res.json({ guilds: r.rows });
});
socialRouter.post('/guild/create', async (req, res) => {
  const name = text(req.body?.name, 'Tên bang', 24, 2);
  if (containsBannedWord(name)) throw new GameError('Tên bang chứa từ cấm');
  const guild = await withMyCharacter(req, async (c, client) => {
    if (c.state.guildId) throw new GameError('Hãy rời bang hiện tại trước');
    if ((await client.query('select id from guilds where name=$1', [name])).rows[0]) throw new GameError('Tên bang đã có người dùng', 409);
    spendStones(c, 50);
    const r = await client.query('insert into guilds(name,leader_character_id) values($1,$2) returning *', [name, c.id]);
    c.state.guildId = r.rows[0].id;
    return r.rows[0];
  });
  res.status(201).json({ guild });
});
socialRouter.post('/guild/join', async (req, res) => {
  const id = uuid(req.body?.id);
  res.json(await withMyCharacter(req, async (c, client) => {
    if (c.state.guildId && c.state.guildId !== id) throw new GameError('Hãy rời bang hiện tại trước');
    // The share lock keeps the guild from being closed under a player who is joining it.
    const guild = (await client.query('select * from guilds where id=$1 for share', [id])).rows[0];
    if (!guild) throw new GameError('Không tìm thấy bang', 404);
    c.state.guildId = id;
    return { guild };
  }));
});
socialRouter.post('/guild/contribute', async (req, res) => {
  const guild = await withMyCharacter(req, async (c, client) => {
    if (!c.state.guildId) throw new GameError('Chưa vào bang');
    spendStones(c, 20);
    const guild = (await client.query('update guilds set fund=fund+20, level=1+((fund+20)/200) where id=$1 returning *', [c.state.guildId])).rows[0];
    if (!guild) throw new GameError('Không tìm thấy bang', 404);
    return guild;
  });
  // A new level raises the bonus of every member, not only of the one who paid for it.
  if (guild.fund % 200 < 20) {
    await Promise.all([...onlineCharacters.values()].filter(p => p.contacts.guildId === guild.id).map(p => p.reload()));
  }
  res.json({ guild });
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

// Party: one per character, five members at most.
socialRouter.get('/parties', async (_req, res) => {
  const r = await pool.query(`select p.id, array_agg(c.name) as members from parties p
    join party_members pm on pm.party_id=p.id join characters c on c.id=pm.character_id group by p.id limit 100`);
  res.json({ parties: r.rows });
});
const inParty = 'select party_id from party_members where character_id=$1';
socialRouter.post('/party/create', async (req, res) => {
  const { party, charId } = await withMyCharacter(req, async (c, client) => {
    if ((await client.query(inParty, [c.id])).rows[0]) throw new GameError('Hãy rời tổ đội hiện tại trước', 409);
    const r = await client.query('insert into parties(leader_character_id) values($1) returning *', [c.id]);
    await client.query('insert into party_members(party_id,character_id) values($1,$2)', [r.rows[0].id, c.id]);
    return { party: r.rows[0], charId: c.id };
  });
  await onlineCharacters.get(charId)?.reload();
  res.status(201).json({ party });
});
socialRouter.post('/party/join', async (req, res) => {
  const id = uuid(req.body?.id);
  const memberIds = await withMyCharacter(req, async (c, client) => {
    if ((await client.query(inParty, [c.id])).rows[0]) throw new GameError('Hãy rời tổ đội hiện tại trước', 409);
    // Locking the party row keeps the member count correct while several players join.
    if (!(await client.query('select id from parties where id=$1 for update', [id])).rows[0]) throw new GameError('Không tìm thấy tổ đội', 404);
    const members = await client.query('select character_id from party_members where party_id=$1', [id]);
    if (members.rows.length >= 5) throw new GameError('Tổ đội đã đủ 5 người');
    await client.query('insert into party_members(party_id,character_id) values($1,$2)', [id, c.id]);
    return [...members.rows.map((r: any) => r.character_id), c.id];
  });
  for (const mid of memberIds) await onlineCharacters.get(mid)?.reload();
  res.json({ ok: true });
});
socialRouter.post('/party/leave', async (req, res) => {
  const me = await myCharacterId((req as any).userId);
  await tx(async (client) => {
    const mine = (await client.query(inParty, [me])).rows[0];
    if (!mine) throw new GameError('Bạn không ở trong tổ đội');
    await client.query('select id from parties where id=$1 for update', [mine.party_id]);
    await client.query('delete from party_members where party_id=$1 and character_id=$2', [mine.party_id, me]);
    const left = await client.query('select character_id from party_members where party_id=$1', [mine.party_id]);
    if (left.rows.length) await client.query('update parties set leader_character_id=$1 where id=$2 and leader_character_id=$3', [left.rows[0].character_id, mine.party_id, me]);
    else await client.query('delete from parties where id=$1', [mine.party_id]);
  });
  await onlineCharacters.get(me)?.reload();
  res.json({ ok: true });
});
