// Linh Thạch leaves an account only from Ngưng Hồn on or with a confirmed email, and nobody receives more than 10,000 a day by mail and trade.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { MAIL_ENV, boot, waitFor } from './helpers.ts';

const { brevo, pool, post, get, player, newcomer, totalStones, close } = await boot();
after(close);
const herbs = (n: number) => ({ inventory: { 'Linh Thảo': n } });
type Player = Awaited<ReturnType<typeof player>>;
const NEEDS = /Ngưng Hồn hoặc gắn và xác nhận email/;

/** Every way to hand Linh Thạch to another player, each ready to be tried by `from`. */
const paths: Record<string, (from: Player, to: Player) => Promise<{ status: number; data: any }>> = {
  mail: (from, to) => from.post('/api/extras/mail/send', { to: to.name, body: 'quà', stones: 50 }),
  trade: async (from, to) => {
    const { data } = await to.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: from.name, price: 50 });
    return from.post('/api/economy/trade/accept', { id: data.trade.id });
  },
  market: async (from, to) => {
    const { data } = await to.post('/api/economy/market/list', { item: 'Linh Thảo', price: 50 });
    return from.post('/api/economy/market/buy', { id: data.listing.id });
  },
  auction: async (from, to) => {
    const { data } = await to.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 10 });
    return from.post('/api/economy/auction/bid', { id: data.auction.id, amount: 50 });
  },
};

/** An account with an email that was never confirmed, as every one made before confirming existed. */
async function unconfirmed(set: Record<string, unknown> = { spirit_stones: 250 }) {
  const p = await player(set);
  await pool.query('update users set email_verified_at=null where id=$1', [(await p.me()).user_id]);
  return p;
}
const LINK = /https:\/\/play\.example\.test\/#verify=([\w-]+)/;
const linksTo = (email: string) => brevo.mails.filter((m) => m.to === email).map((m) => m.text.match(LINK)?.[1]).filter((t) => t !== undefined);
const confirm = (token: string) => post('/api/auth/verify-email', undefined, { token });

for (const [name, give] of Object.entries(paths)) {
  test(`${name}: an unconfirmed email is refused with the reason, also for older accounts`, async () => {
    const [main, alt] = [await player({ spirit_stones: 0 }, herbs(5)), await unconfirmed()];
    const r = await give(alt, main);
    assert.equal(r.status, 403, JSON.stringify(r));
    assert.match(r.data.error, /xác nhận email/);
    assert.deepEqual([(await alt.me()).spirit_stones, (await main.me()).spirit_stones], [250, 0]);
  });

  test(`${name}: while the server cannot send mail only the realm counts`, async () => {
    const main = await player({ spirit_stones: 0 }, herbs(9));
    const [low, confirmed, high] = [await unconfirmed(), await player({ spirit_stones: 250 }), await unconfirmed({ spirit_stones: 250, realm: 'Ngưng Hồn' })];
    delete process.env.BREVO_API_KEY;
    try {
      for (const from of [low, confirmed]) {
        const r = await give(from, main);
        assert.equal(r.status, 403, JSON.stringify(r));
        assert.match(r.data.error, /chưa bật gửi email/);
      }
      assert.ok((await give(high, main)).status < 300);
    } finally { Object.assign(process.env, MAIL_ENV); }
  });
  test(`${name}: a new account is refused with the reason and keeps its Linh Thạch`, async () => {
    const [main, alt] = [await player({ spirit_stones: 0 }, herbs(5)), await newcomer({ spirit_stones: 250 })];
    const r = await give(alt, main);
    assert.equal(r.status, 403, JSON.stringify(r));
    assert.match(r.data.error, NEEDS);
    assert.deepEqual([(await alt.me()).spirit_stones, (await main.me()).spirit_stones], [250, 0]);
    assert.equal((await pool.query('select 1 from mails where from_name=$1', [alt.name])).rowCount, 0);
  });

  test(`${name}: Ngưng Hồn or a confirmed email is enough`, async () => {
    const main = await player({ spirit_stones: 0 }, herbs(5));
    for (const from of [await newcomer({ spirit_stones: 250, realm: 'Ngưng Hồn' }), await player({ spirit_stones: 250 })]) {
      const r = await give(from, main);
      assert.ok(r.status < 300, JSON.stringify(r));
      assert.equal((await from.me()).spirit_stones, 200);
    }
  });
}

test('a new account may still write, take a free item, and give once its linked email is confirmed', async () => {
  const [a, b] = [await newcomer({ spirit_stones: 100 }), await player({}, herbs(1))];
  assert.equal((await a.post('/api/extras/mail/send', { to: b.name, body: 'chào' })).status, 201);
  const { data } = await b.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: a.name, price: 0 });
  assert.equal((await a.post('/api/economy/trade/accept', { id: data.trade.id })).status, 200);
  assert.equal((await paths.mail(a, b)).status, 403);
  assert.equal((await a.post('/api/auth/upgrade', { email: 'linked@example.test', password: 'long enough 1' })).status, 200);
  assert.equal((await paths.mail(a, b)).status, 403, 'linked is not confirmed');
  const link = await waitFor(() => linksTo('linked@example.test')[0], 'the mail');
  assert.equal((await a.get('/api/auth/character')).data.emailVerified, false);
  assert.deepEqual((await Promise.all([confirm(link), confirm(link)])).map((r) => r.status).sort(), [200, 400], 'single use, also for two requests at once');
  assert.equal((await a.get('/api/auth/character')).data.emailVerified, true);
  assert.equal((await paths.mail(a, b)).status, 201);
  assert.equal((await a.post('/api/auth/verify-email/send')).status, 400, 'nothing left to confirm');
});

test('registering sends the link, and an expired or retired one is refused until a new mail is asked for', async () => {
  const email = 'signup@example.test';
  const { data: { token } } = await post('/api/auth/register', undefined, { email, password: 'long enough 1' });
  const first = await waitFor(() => linksTo(email)[0], 'the mail');
  await pool.query("update email_verifications set expires_at=now() - interval '1 second'");
  const late = await confirm(first);
  assert.equal(late.status, 400);
  assert.match(late.data.error, /hết hạn/);
  assert.equal((await get('/api/auth/character', token)).data.emailVerified, false, 'it still signs in');

  const resend = () => post('/api/auth/verify-email/send', token);
  assert.equal((await resend()).status, 200);
  assert.equal((await resend()).status, 200);
  const [, second, third] = linksTo(email);
  assert.equal((await confirm(second)).status, 400, 'a newer mail retires the older link');
  brevo.down = true;
  const log = console.error; console.error = () => {};
  try { assert.equal((await resend()).status, 502, 'a mail that never left is not reported as sent'); }
  finally { brevo.down = false; console.error = log; }
  assert.equal((await resend()).status, 429);
  assert.equal((await confirm(third)).status, 200, 'the last delivered link still works');
});

test('a link cannot be asked for without an email, a login or a mail service', async () => {
  const guest = await newcomer(), old = await unconfirmed();
  assert.equal((await guest.post('/api/auth/verify-email/send')).status, 400);
  assert.equal((await post('/api/auth/verify-email/send')).status, 401);
  assert.equal((await confirm('')).status, 400);
  delete process.env.BREVO_API_KEY;
  try { assert.equal((await old.post('/api/auth/verify-email/send')).status, 503); }
  finally { Object.assign(process.env, MAIL_ENV); }
});

test('mail and trade share the daily limit of the receiver, sales do not count', async () => {
  const main = await player({ spirit_stones: 0 }, herbs(9));
  const [a, b] = [await player({ spirit_stones: 50_000 }), await player({ spirit_stones: 50_000 })];
  const mail = (from: Player, stones: number) => from.post('/api/extras/mail/send', { to: main.name, body: 'x', stones });
  const offer = async (price: number) => (await main.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: b.name, price })).data.trade.id;
  const accept = (id: string) => b.post('/api/economy/trade/accept', { id });

  assert.equal((await mail(a, 9_000)).status, 201);
  const big = await offer(2_000), small = await offer(1_000);
  const refused = await accept(big);
  assert.equal(refused.status, 400);
  assert.match(refused.data.error, /tối đa 10000 Linh Thạch mỗi ngày.*còn nhận được 1000/);
  assert.equal((await b.me()).spirit_stones, 50_000);
  assert.equal((await accept(small)).status, 200); // 950 after the tax
  assert.equal((await mail(b, 51)).status, 400);
  assert.equal((await b.me()).spirit_stones, 49_000);
  assert.equal((await mail(b, 50)).status, 201);

  const { data } = await main.post('/api/economy/market/list', { item: 'Linh Thảo', price: 20_000 });
  assert.equal((await b.post('/api/economy/market/buy', { id: data.listing.id })).status, 200);
  const { data: { auction } } = await main.post('/api/economy/auction/create', { item: 'Linh Thảo', startPrice: 10 });
  assert.equal((await b.post('/api/economy/auction/bid', { id: auction.id, amount: 20_000 })).status, 200);
  assert.equal((await main.post('/api/economy/auction/close', { id: auction.id })).status, 200);
  assert.equal((await main.me()).spirit_stones, 950 + 19_000 + 19_000);

  // Everything already sent can be claimed, and the next day starts over.
  for (const m of (await main.get('/api/extras/mail')).data.mails) assert.equal((await main.post('/api/extras/mail/claim', { id: m.id })).status, 200);
  assert.equal((await main.me()).spirit_stones, 38_950 + 9_050);
  await pool.query(`update characters set state = jsonb_set(state, '{received,day}', '"2000-01-01"') where name=$1`, [main.name]);
  assert.equal((await mail(b, 100)).status, 201);
});

test('parallel senders cannot push the receiver over the limit', async () => {
  const main = await player({ spirit_stones: 0 });
  const senders = await Promise.all([1, 2, 3, 4].map(() => player({ spirit_stones: 5_000 })));
  const before = await totalStones();
  const rs = await Promise.all(senders.map((s) => s.post('/api/extras/mail/send', { to: main.name, body: 'x', stones: 4_000 })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 201, 400, 400]);
  assert.equal(await totalStones(), before - 8_000);
});

test('a private offer nobody could accept is refused and the item stays', async () => {
  const [a, b] = [await player({}, herbs(1)), await player()];
  assert.equal((await a.post('/api/economy/trade/offer', { item: 'Linh Thảo', to: b.name, price: 20_000 })).status, 400);
  assert.equal((await a.me()).state.inventory['Linh Thảo'], 1);
});
