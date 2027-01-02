create extension if not exists pgcrypto;
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text unique, password_hash text, is_guest boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null unique, gender text not null, weapon text not null,
  map text not null default 'village', x double precision not null default 800, y double precision not null default 620,
  realm text not null default 'Khai Hồn', layer int not null default 1,
  cultivation bigint not null default 0, spirit_stones bigint not null default 50 check (spirit_stones >= 0),
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists guilds (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  leader_character_id uuid references characters(id), level int not null default 1, fund bigint not null default 0 check (fund >= 0)
);
create table if not exists market_listings (
  id uuid primary key default gen_random_uuid(), seller_character_id uuid references characters(id),
  item_name text not null, price bigint not null, sold_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists auctions (
  id uuid primary key default gen_random_uuid(), seller_character_id uuid references characters(id),
  item_name text not null, current_bid bigint not null, highest_bidder_id uuid references characters(id),
  closed_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists mails (
  id uuid primary key default gen_random_uuid(), from_name text not null, to_name text not null,
  body text not null, spirit_stones bigint not null default 0, claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_characters_user on characters(user_id);
create index if not exists idx_mails_to on mails(to_name);
create table if not exists trades (
  id uuid primary key default gen_random_uuid(),
  seller_character_id uuid references characters(id), buyer_name text not null,
  item_name text not null, price bigint not null, status text not null default 'pending',
  created_at timestamptz not null default now()
);
create table if not exists parties (
  id uuid primary key default gen_random_uuid(),
  leader_character_id uuid references characters(id),
  created_at timestamptz not null default now()
);
create table if not exists party_members (
  party_id uuid references parties(id) on delete cascade,
  character_id uuid references characters(id),
  primary key (party_id, character_id)
);
-- The server runs this whole file at every start, so later changes are added below as idempotent statements.
alter table market_listings add column if not exists cancelled_at timestamptz;
alter table auctions add column if not exists ends_at timestamptz;
create index if not exists idx_market_open on market_listings(created_at) where sold_at is null and cancelled_at is null;
create index if not exists idx_auctions_open on auctions(ends_at) where closed_at is null;
create index if not exists idx_trades_buyer on trades(buyer_name) where status = 'pending';
create index if not exists idx_party_members_character on party_members(character_id);

-- The former village coordinates now overlap the western hunting ground.
-- Change defaults and move existing villagers together, once, even on concurrent boots.
do $$
begin
  lock table characters in share row exclusive mode;
  if exists (select 1 from information_schema.columns
             where table_schema = current_schema() and table_name = 'characters'
             and column_name = 'x' and column_default = '800') then
    update characters set x = 2200, y = 986 where map = 'village';
    alter table characters alter column x set default 2200, alter column y set default 986;
  end if;
end $$;

-- Existing state.friends entries remain private saved names, never implied consent.
create table if not exists friendships (
  sender_id uuid not null references characters(id) on delete cascade,
  receiver_id uuid not null references characters(id) on delete cascade,
  accepted boolean not null default false,
  check (sender_id <> receiver_id)
);
create unique index if not exists idx_friendships_pair
  on friendships(least(sender_id, receiver_id), greatest(sender_id, receiver_id));
create index if not exists idx_friendships_sender on friendships(sender_id);
create index if not exists idx_friendships_receiver on friendships(receiver_id);

-- Moderation. Admins are appointed by the operator: update users set is_admin=true where email='...';
alter table users add column if not exists is_admin boolean not null default false;
alter table users add column if not exists banned_at timestamptz;
alter table users add column if not exists muted_until timestamptz;
create table if not exists blocks (
  blocker_id uuid not null references characters(id) on delete cascade,
  blocked_id uuid not null references characters(id) on delete cascade,
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists idx_blocks_blocked on blocks(blocked_id);
-- Names are copied so reports and the log stay readable after a character is gone.
create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references characters(id) on delete set null, target_id uuid references characters(id) on delete set null,
  reporter_name text not null, target_name text not null, reason text not null, detail text not null default '',
  chat jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(), resolved_at timestamptz
);
create index if not exists idx_reports_reporter on reports(reporter_id, created_at);
create index if not exists idx_reports_open on reports(created_at) where resolved_at is null;
create table if not exists moderation_log (
  id bigint generated always as identity primary key,
  admin_user_id uuid references users(id) on delete set null, action text not null,
  target_character_id uuid references characters(id) on delete set null, target_name text not null,
  note text not null default '', until_at timestamptz, created_at timestamptz not null default now()
);

-- Server metrics (issue #239): one row per day, and the Linh Thạch each transaction created (+) or destroyed (-).
create table if not exists server_days (
  day date primary key,
  peak_online int not null default 0,
  save_errors int not null default 0,
  api_requests bigint not null default 0,
  api_errors bigint not null default 0,
  api_ms_total bigint not null default 0,
  api_ms_max int not null default 0,
  api_slow bigint not null default 0
);
create table if not exists stone_flow (day date not null, txid bigint not null, net bigint not null, primary key (day, txid));
create table if not exists stone_days (day date primary key, created bigint not null default 0, spent bigint not null default 0);

-- Stones live in characters, unclaimed mails and open bids. Summing every change of one transaction cancels
-- out what only moves between them, and leaves what was created or destroyed (market tax included).
create or replace function record_stones(delta bigint) returns void language plpgsql as $$
begin
  if delta = 0 then return; end if;
  insert into stone_flow(day, txid, net) values ((now() at time zone 'Asia/Ho_Chi_Minh')::date, txid_current(), delta)
    on conflict (day, txid) do update set net = stone_flow.net + excluded.net;
end $$;

create or replace function character_stones() returns trigger language plpgsql as $$
begin
  perform record_stones((case when tg_op = 'DELETE' then 0 else new.spirit_stones end)
    - (case when tg_op = 'INSERT' then 0 else old.spirit_stones end));
  return null;
end $$;
create or replace function mail_stones() returns trigger language plpgsql as $$
begin
  perform record_stones((case when tg_op = 'DELETE' then 0 when new.claimed_at is null then new.spirit_stones else 0 end)
    - (case when tg_op = 'INSERT' then 0 when old.claimed_at is null then old.spirit_stones else 0 end));
  return null;
end $$;
create or replace function auction_stones() returns trigger language plpgsql as $$
begin
  perform record_stones(
    (case when tg_op = 'DELETE' then 0 when new.closed_at is null and new.highest_bidder_id is not null then new.current_bid else 0 end)
    - (case when tg_op = 'INSERT' then 0 when old.closed_at is null and old.highest_bidder_id is not null then old.current_bid else 0 end));
  return null;
end $$;
create or replace trigger trg_character_stones after insert or update of spirit_stones or delete on characters
  for each row execute function character_stones();
create or replace trigger trg_mail_stones after insert or update or delete on mails
  for each row execute function mail_stones();
create or replace trigger trg_auction_stones after insert or update or delete on auctions
  for each row execute function auction_stones();

-- Raised on every password change; a login token signed with an older number is refused.
alter table users add column if not exists token_version int not null default 0;
-- Password reset links, only the hash of each token. A delivered mail retires the account's older links.
create table if not exists password_resets (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists idx_password_resets_user on password_resets(user_id);

-- Self-service account deletion: the account is removed once this moment has passed, unless it is cleared first.
alter table users add column if not exists delete_after timestamptz;
create index if not exists idx_users_delete_after on users(delete_after) where delete_after is not null;

-- A hit must commit even while a pill transaction holds the character row FOR UPDATE.
-- A foreign key here would wait on that same row.
create table if not exists damage_checkpoints (
  character_id uuid primary key,
  hit_id uuid not null,
  applied_pill uuid,
  hp integer not null check (hp >= 0),
  mp integer not null check (mp >= 0),
  last_combat_at bigint not null
);

-- Leaders used to leave without a successor: hand those guilds on, and close the ones nobody is in.
update guilds g set leader_character_id = (
  select m.id from characters m join users u on u.id = m.user_id where m.state->>'guildId' = g.id::text
  order by u.delete_after is not null, m.created_at, m.id limit 1
) where g.leader_character_id is null;
delete from guilds where leader_character_id is null;

-- Both sending limits look up what a character sent lately.
create index if not exists idx_mails_from on mails(from_name, created_at);

create index if not exists idx_characters_guild on characters ((state->>'guildId'));
create table if not exists guild_applications (
  guild_id uuid references guilds(id) on delete cascade,
  applicant_id uuid references characters(id) on delete cascade,
  primary key (guild_id, applicant_id)
);
create index if not exists idx_guild_applicant on guild_applications(applicant_id);
create table if not exists party_invites (
  party_id uuid references parties(id) on delete cascade,
  invitee_id uuid references characters(id) on delete cascade,
  primary key (party_id, invitee_id)
);
create index if not exists idx_party_invitee on party_invites(invitee_id);

-- One row per appearance of the world boss that ended in a kill (`turn`: when it came, ms on the world clock), written
-- before anybody is paid: after a restart the same appearance neither comes back nor pays again.
create table if not exists world_boss_kills (
  turn bigint primary key,
  kill_id uuid not null,
  killed_at timestamptz not null default now()
);

-- When the player proved they can read the mailbox. Null for every account made before this existed: those have to confirm as well.
alter table users add column if not exists email_verified_at timestamptz;
-- Links that confirm an email, only the hash of each token. A delivered mail retires the account's older links.
create table if not exists email_verifications (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists idx_email_verifications_user on email_verifications(user_id);

-- Only unacknowledged notices survive a logout. Deleting the character discards its inbox.
create table if not exists economy_notices (
  id bigint generated always as identity primary key,
  character_id uuid not null references characters(id) on delete cascade,
  text text not null
);
create index if not exists idx_economy_notices_owner on economy_notices(character_id, id);

-- Trial tower: the highest floor a character cleared in each season ('YYYY-MM', Vietnam time) and when.
create table if not exists tower_records (
  character_id uuid not null references characters(id) on delete cascade,
  season text not null,
  floor int not null,
  reached_at timestamptz not null default now(),
  primary key (character_id, season)
);
create index if not exists idx_tower_season on tower_records(season, floor desc, reached_at);

-- Only this record identifies the managed account, never its public name or email.
create table if not exists test_demo (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references users(id) on delete cascade,
  character_id uuid not null references characters(id) on delete cascade);

-- One row per thunderstorm whose rare beast was killed (`turn`: when the storm broke, ms on the world clock), written before
-- anybody is paid: after a restart the beast neither comes back in that storm nor pays again.
create table if not exists storm_beast_kills (
  turn bigint primary key,
  kill_id uuid not null,
  killed_at timestamptz not null default now()
);
-- Who has picked the midnight herb of which night. Written in the transaction that hands out the herbs.
create table if not exists night_herb_picks (
  turn bigint not null,
  character_id uuid not null references characters(id) on delete cascade,
  primary key (turn, character_id)
);

-- The one server-wide announcement of the admins. A new one replaces the row; removing it keeps the row,
-- so that created_at still limits how often one is sent.
create table if not exists server_announcement (
  singleton boolean primary key default true check (singleton),
  id uuid not null,
  kind text not null,
  text text not null,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  removed_at timestamptz
);

-- The admins' switch for the public donate page. No row means the page is open.
create table if not exists donate_page (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null
);

-- Raised on every room join; a reloading tab compares it to its own number so it never takes the character back from a newer session.
alter table characters add column if not exists session_seq int not null default 0;

-- New player onboarding (issue #238): 0..5 while active, 6 when completed or skipped.
-- Defaults to 6 so existing characters and direct/demo inserts never see the tutorial; only character creation starts at 0.
alter table characters add column if not exists onboarding_step smallint not null default 6 check (onboarding_step between 0 and 6);

-- Player progress and play time (issue #432), shown as totals only on the admin overview.
-- One row the first time a character reaches a milestone. reached_at is null when it was reached before this was recorded.
create table if not exists character_milestones (
  character_id uuid not null references characters(id) on delete cascade,
  milestone text not null,
  reached_at timestamptz default now(),
  primary key (character_id, milestone)
);
-- Connected time per character and Vietnam day, and how much of it the auto-farm was on.
create table if not exists play_days (
  character_id uuid not null references characters(id) on delete cascade,
  day date not null,
  ms bigint not null default 0,
  auto_ms bigint not null default 0,
  primary key (character_id, day)
);
create index if not exists idx_play_days_day on play_days(day);

-- Everything a character row proves was reached: its realm, the tutorial steps and the story chapters behind it.
create or replace function milestones_of(realm text, step int, state jsonb) returns setof text language sql immutable as $$
  select 'realm:' || realm
  union all select 'step:' || n from generate_series(1, step) n
  union all select 'chapter:' || n from generate_series(1,
    case when jsonb_typeof(state->'story'->'chapter') = 'number'
      then least((state->'story'->>'chapter')::numeric, 100)::int - 1 else 0 end) n
$$;
-- A trigger, so that every way of writing a character records its milestones without a query of its own.
create or replace function record_milestones() returns trigger language plpgsql as $$
begin
  insert into character_milestones(character_id, milestone) select new.id, m from milestones_of(new.realm, new.onboarding_step, new.state) m
    on conflict do nothing;
  return null;
end $$;
create or replace trigger trg_character_milestones_new after insert on characters
  for each row execute function record_milestones();
create or replace trigger trg_character_milestones after update of realm, onboarding_step, state on characters
  for each row when (old.realm is distinct from new.realm or old.onboarding_step is distinct from new.onboarding_step
    or old.state->'story' is distinct from new.state->'story')
  execute function record_milestones();
-- Characters from before the triggers: what they already have, with no date.
insert into character_milestones(character_id, milestone, reached_at)
  select c.id, m, null from characters c, lateral milestones_of(c.realm, c.onboarding_step, c.state) m
  on conflict do nothing;

-- Old listings are single items. An open listing always has units left.
alter table market_listings add column if not exists quantity integer not null default 1
  check (quantity > 0 or (quantity = 0 and sold_at is not null));

-- Only the five most recent unit prices are needed. No player identifiers.
create table if not exists market_prices (
  item_name text primary key,
  prices integer[] not null
);

-- Tụ Linh Trận reuses ordinary guild contributions. Reset on first contribution of a week.
alter table guilds add column if not exists ritual_week text;
alter table guilds add column if not exists ritual_count integer not null default 0;

-- #402. The server converts legacy rows in one transaction before accepting connections.
alter table characters alter column realm set default 'Khai Hồn';
create table if not exists realm_backup_402 (
  character_id uuid primary key references characters(id) on delete cascade,
  old_realm text not null, old_layer integer not null, old_cultivation bigint not null,
  new_realm text not null, new_layer integer not null
);

-- #629. New rows get time-ordered ids (PostgreSQL 18+), old rows keep theirs.
-- Not for users, characters, guilds or parties: these ids would tell when an account or a group was created.
alter table mails alter column id set default uuidv7();
alter table reports alter column id set default uuidv7();
alter table market_listings alter column id set default uuidv7();
alter table auctions alter column id set default uuidv7();
alter table trades alter column id set default uuidv7();
