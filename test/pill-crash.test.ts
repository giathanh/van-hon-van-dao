import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';

test('crashes preserve lethal and nonlethal damage and return an interrupted pill exactly once', async t => {
  const { player, pool, close } = await boot();
  const pill = 'Hồi Xuân Đan';
  // Just out of sight (340 px) of Thủ Sơn Khôi Lỗi at (350, 650), which bites for 10 once somebody comes nearer.
  const EDGE = { map: 'sect', x: 350, y: 1000 };
  const b = await player(EDGE, {
    inventory: { [pill]: 1 }, vitals: { hp: 5, mp: 10, lastCombatAt: Date.now() },
  });
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = (socket.address() as { port: number }).port;
  socket.close();
  await once(socket, 'close');
  const base = '127.0.0.1:' + port;
  const entry = resolve(process.env.TEST_DIST || 'dist-server', 'index.js');
  let server: ReturnType<typeof spawn> | undefined;
  async function stop() {
    if (!server || server.exitCode !== null || server.signalCode !== null) return;
    const exited = once(server, 'exit');
    server.kill('SIGKILL');
    await exited;
  }
  t.after(async () => { await stop(); await close(); });
  async function restart() {
    await stop();
    server = spawn(process.execPath, [entry], {
      env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'ignore', 'inherit'],
    });
    await waitFor(() => fetch('http://' + base + '/health').then(r => r.ok, () => false), 'child server ready', 10000);
  }
  async function enter(token: string) {
    const room = await new Client('ws://' + base).joinOrCreate('world', { token });
    room.reconnection.enabled = false;
    room.onMessage('*', () => {});
    const self = () => room.state?.players?.get(room.sessionId);
    await waitFor(self, 'player joined the child server');
    return { room, self };
  }
  type Hero = Awaited<ReturnType<typeof enter>>;
  const walkIntoBite = (who: Hero, bitten: () => boolean, label: string) => waitFor(() => {
    who.room.send('move', { x: EDGE.x, y: EDGE.y - 80 });
    return bitten();
  }, label, 15000);
  const use = () => fetch('http://' + base + '/api/life/alchemy/use', {
    method: 'POST', headers: { authorization: 'Bearer ' + b.token, 'content-type': 'application/json' },
    body: JSON.stringify({ pill }),
  });

  await restart();
  const victim = await enter(b.token);
  // Pause first the deduction, then the next update that sees the committed deduction.
  await pool.query(`
    create function pause_pill_save() returns trigger language plpgsql as $$
      begin
        if old.state #>> '{inventory,Hồi Xuân Đan}' = '0' then
          perform pg_advisory_xact_lock(205, 2);
        elsif new.state #>> '{inventory,Hồi Xuân Đan}' = '0' then
          perform pg_advisory_xact_lock(205, 1);
        end if;
        return new;
      end;
    $$;
    create trigger pause_pill_save before update on characters for each row execute function pause_pill_save();
  `);
  const gate = await pool.connect();
  const blocked = (step: number) => waitFor(async () => (await gate.query(`
    select 1 from pg_locks where locktype = 'advisory' and not granted
      and classid = 205 and objid = $1 and pg_backend_pid() = any(pg_blocking_pids(pid))
  `, [step])).rowCount, 'blocked pill update ' + step);
  try {
    await gate.query('select pg_advisory_lock(205, 1), pg_advisory_lock(205, 2)');
    const request = use().catch(() => undefined); // SIGKILL can close the socket before a response.
    await blocked(1);
    await walkIntoBite(victim, () => victim.self().hp === 0, 'lethal hit before commit');
    await gate.query('select pg_advisory_unlock(205, 1)');
    await blocked(2);
    const reserved = (await b.me()).state;
    assert.equal(reserved.inventory[pill], 0);
    assert.equal(reserved.vitals.pillReserved, true);
    await stop();
    await request;
  } finally {
    gate.release(true);
    await pool.query('drop trigger pause_pill_save on characters; drop function pause_pill_save()');
  }

  for (let i = 0; i < 2; i++) {
    await restart();
    const state = (await b.me()).state;
    assert.equal(state.inventory[pill], 1);
    assert.equal(state.vitals.pillId, undefined);
    assert.equal(state.vitals.pillReserved, undefined);
    const recovered = await enter(b.token);
    assert.equal(recovered.self().hp, 0, 'the lethal hit survived the crash');
    await waitFor(() => recovered.self().hp > 0, 'normal revival after restart');
    assert.equal(recovered.self().map, 'village');
    assert.equal(recovered.self().hp, 1);
    assert.ok(recovered.self().mp < recovered.self().maxMp);
  }
  assert.equal((await use()).status, 200);
  await restart();
  const healed = await enter(b.token);
  assert.equal(healed.self().hp, healed.self().maxHp);
  assert.equal(healed.self().mp, healed.self().maxMp);
  assert.equal((await b.me()).state.inventory[pill], 0);

  await t.test('a hit after live healing prevents a second refund on recovery', async () => {
    const pillId = crypto.randomUUID();
    const c = await player({}, { inventory: { [pill]: 0 }, vitals: { hp: 40, mp: 10, pillId, pillReserved: true } });
    await pool.query(`insert into damage_checkpoints(character_id,hit_id,hp,mp,last_combat_at,applied_pill)
      values ($1,gen_random_uuid(),119,80,$2,$3)`, [(await c.me()).id, Date.now(), pillId]);
    await restart();
    const back = await enter(c.token);
    assert.equal(back.self().hp, 119);
    assert.equal((await c.me()).state.inventory[pill], 0);
    await back.room.leave();
  });

  await t.test('a hit taken without a pill clears the receipt of an older one', async () => {
    const e = await player(EDGE);
    const target = await enter(e.token);
    const fullHp = target.self().maxHp, { id } = await e.me();
    await pool.query(`insert into damage_checkpoints(character_id,hit_id,hp,mp,last_combat_at,applied_pill)
      values ($1,gen_random_uuid(),1,1,1,gen_random_uuid())`, [id]);
    await walkIntoBite(target, () => target.self().hp < fullHp, 'hit over an old checkpoint');
    const row = (await pool.query('select hp, applied_pill from damage_checkpoints where character_id=$1', [id])).rows[0];
    assert.ok(row.hp > 1, 'the checkpoint was written again');
    assert.equal(row.applied_pill, null);
    await target.room.leave();
  });

  await t.test('a hit visible to the client survives an immediate SIGKILL without logout', async () => {
    const d = await player(EDGE);
    const target = await enter(d.token);
    const fullHp = target.self().maxHp;
    assert.equal(target.self().hp, fullHp);
    // Sequence increments survive rollback, so only the first checkpoint attempt fails.
    await pool.query(`
      create sequence hit_attempt;
      create function fail_first_hit() returns trigger language plpgsql as $$
        begin
          if nextval('hit_attempt') = 1 then raise exception 'temporary checkpoint failure'; end if;
          return new;
        end;
      $$;
      create trigger fail_first_hit before insert on damage_checkpoints
        for each row execute function fail_first_hit();
    `);
    await walkIntoBite(target, () => target.self().hp < fullHp, 'nonlethal hit');
    const woundedHp = target.self().hp;
    await restart();
    assert.ok(woundedHp > 0);
    assert.equal(Number((await pool.query('select last_value from hit_attempt')).rows[0].last_value), 2);
    const recovered = await enter(d.token);
    assert.equal(recovered.self().hp, woundedHp);
  });
});
