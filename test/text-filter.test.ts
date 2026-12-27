import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Client } from '@colyseus/sdk';
import { boot, waitFor } from './helpers.ts';
import { containsBannedWord } from '../src/server/text-filter.ts';

const { post, player, close, ws } = await boot();
after(close);

test('character creation rejects banned words repeatedly but accepts substrings', async () => {
  const { data: { token } } = await post('/api/auth/guest');
  const create = (name: string) => post('/api/auth/character', token, { name, gender: 'nam', weapon: 'Kiếm' });
  for (const name of ['ĐỊT', 'đ ị t', 'Địt_Mẹ', '_địt_', 'Chó_Đẻ', 'địt1']) {
    const result = await create(name);
    assert.equal(result.status, 400);
    assert.match(result.data.error, /từ cấm/);
  }
  const accepted = await create('Account');
  assert.equal(accepted.status, 201);
  assert.equal(accepted.data.character.name, 'Account');
});

test('guild creation rejects banned words without charging the player and accepts substrings', async () => {
  const leader = await player({ spirit_stones: 50 });
  for (const name of ['Bang DM', 'Bang d.m', 'Bang_DM']) {
    const result = await leader.post('/api/social/guild/create', { name });
    assert.equal(result.status, 400);
    assert.match(result.data.error, /từ cấm/);
  }
  assert.equal((await leader.me()).spirit_stones, 50);
  const accepted = await leader.post('/api/social/guild/create', { name: 'Bang Account' });
  assert.equal(accepted.status, 201);
  assert.equal(accepted.data.guild.name, 'Bang Account');
});

test('mail masks whole banned words in the send response and recipient inbox', async () => {
  const sender = await player();
  const recipient = await player();
  const body = 'Account, my_account, đ ị t! D.M, _địt_ và chó đẻ.';
  const expected = 'Account, my_account, ***! ***, _***_ và ***.';
  const sent = await sender.post('/api/extras/mail/send', { to: recipient.name, body });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.mail.body, expected);
  const inbox = await recipient.get('/api/extras/mail');
  assert.equal(inbox.status, 200);
  assert.equal(inbox.data.mails[0].body, expected);
});

test('digits do not hide banned words but units and labels stay valid', () => {
  for (const bad of ['địt1', '1địt', 'đm2', '99 fuck99', 'chó đẻ 2', 'cc', 'D.M']) assert.ok(containsBannedWord(bad), bad);
  for (const good of ['50cc', 'CC2', '10cl', '5dm', 'Account1']) assert.ok(!containsBannedWord(good), good);
});

test('ordinary words with "phò" are allowed while the insult is not', async () => {
  for (const good of ['Phò Mã', 'phò tá', 'Phò_Mã', 'Tiểu Phò Mã 2']) assert.ok(!containsBannedWord(good), good);
  for (const bad of ['phò', 'Con Phò', 'phò mãi', 'phò mã phò']) assert.ok(containsBannedWord(bad), bad);
  const { data: { token } } = await post('/api/auth/guest');
  const made = await post('/api/auth/character', token, { name: 'Phò Mã', gender: 'nam', weapon: 'Kiếm' });
  assert.equal(made.status, 201);
});

test('guests with a banned name join under the default name', async () => {
  const joinedName = async (name: string) => {
    const room = await new Client(ws).joinOrCreate<any>('world', { name });
    try {
      return (await waitFor(() => room.state.players?.get(room.sessionId), 'guest in state') as any).name;
    } finally { await room.leave(); }
  };
  assert.equal(await joinedName('Lữ khách'), 'Khách Lữ khách');
  // The last two only become banned words once normalized, or once "!" is stripped.
  for (const name of ['Địt_Mẹ', 'địt'.normalize('NFD'), 'đ!ị!t']) assert.equal(await joinedName(name), 'Khách Đạo hữu', name);
});
