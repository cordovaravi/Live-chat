-- LiveChat initial schema.
-- Money is stored in paise (1 coin = ₹1 = 100 paise). Balances are always derived
-- from ledger_entries; nothing edits a balance directly.

create extension if not exists pgcrypto;

-- ---------- Better Auth tables (names/columns as Better Auth expects) ----------
create table "user" (
  "id" text primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null default false,
  "image" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table "session" (
  "id" text primary key,
  "expiresAt" timestamptz not null,
  "token" text not null unique,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "user"("id") on delete cascade
);
create index session_user_idx on "session"("userId");

create table "account" (
  "id" text primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "user"("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index account_user_idx on "account"("userId");

create table "verification" (
  "id" text primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index verification_identifier_idx on "verification"("identifier");

-- ---------- Profiles ----------
create table profiles (
  user_id text primary key references "user"("id") on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_url text,
  bio text not null default '' check (char_length(bio) <= 500),
  main_game text,
  is_creator boolean not null default false,
  role text not null default 'user' check (role in ('user', 'admin')),
  age_confirmed_at timestamptz,
  banned_at timestamptz,
  overlay_key text not null unique default encode(gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now()
);

create table games (
  slug text primary key,
  name text not null,
  sort int not null default 100
);
insert into games (slug, name, sort) values
  ('bgmi', 'BGMI', 1),
  ('free-fire', 'Free Fire', 2),
  ('valorant', 'Valorant', 3),
  ('gta-v', 'GTA V', 4),
  ('minecraft', 'Minecraft', 5),
  ('cod-mobile', 'Call of Duty: Mobile', 6),
  ('chess', 'Chess', 7),
  ('just-chatting', 'Just Chatting', 99);

create table follows (
  follower_id text not null references "user"("id") on delete cascade,
  creator_id text not null references "user"("id") on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, creator_id),
  check (follower_id <> creator_id)
);
create index follows_creator_idx on follows(creator_id);

-- ---------- Streams ----------
create table streams (
  id uuid primary key default gen_random_uuid(),
  creator_id text not null references "user"("id") on delete cascade,
  room_name text not null,
  title text not null check (char_length(title) between 1 and 120),
  game_slug text references games(slug),
  tags text[] not null default '{}',
  language text not null default 'en',
  source text not null default 'browser' check (source in ('browser', 'obs')),
  status text not null default 'live' check (status in ('live', 'ended')),
  slow_mode_seconds int not null default 0,
  followers_only boolean not null default false,
  viewer_count int not null default 0,
  peak_viewers int not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index streams_one_live_per_creator on streams(creator_id) where status = 'live';
create index streams_live_idx on streams(status, viewer_count desc);

-- One reusable OBS ingest per creator (stream key stays the same between streams).
create table ingresses (
  creator_id text primary key references "user"("id") on delete cascade,
  ingress_id text not null,
  kind text not null check (kind in ('rtmp', 'whip')),
  url text not null,
  stream_key text not null,
  created_at timestamptz not null default now()
);

-- Timeouts and bans, per stream (until = null means for the rest of the stream).
create table stream_bans (
  stream_id uuid not null references streams(id) on delete cascade,
  user_id text not null references "user"("id") on delete cascade,
  until timestamptz,
  created_by text not null,
  created_at timestamptz not null default now(),
  primary key (stream_id, user_id)
);

-- ---------- Ledger (double entry, paise) ----------
create table ledger_accounts (
  id bigserial primary key,
  owner_id text references "user"("id"),
  kind text not null check (kind in ('wallet', 'earnings', 'platform_sales', 'platform_revenue', 'platform_payouts')),
  unique nulls not distinct (owner_id, kind)
);
insert into ledger_accounts (owner_id, kind) values
  (null, 'platform_sales'), (null, 'platform_revenue'), (null, 'platform_payouts');

create table ledger_txns (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  idempotency_key text not null unique,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table ledger_entries (
  id bigserial primary key,
  txn_id uuid not null references ledger_txns(id),
  account_id bigint not null references ledger_accounts(id),
  amount_paise bigint not null check (amount_paise <> 0),
  available_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index ledger_entries_account_idx on ledger_entries(account_id, available_at);

-- Every transaction must balance to zero. Checked at commit.
create function ledger_txn_balanced() returns trigger language plpgsql as $$
begin
  if (select coalesce(sum(amount_paise), 0) from ledger_entries where txn_id = new.txn_id) <> 0 then
    raise exception 'ledger txn % does not balance', new.txn_id;
  end if;
  return null;
end $$;
create constraint trigger ledger_entries_balanced
  after insert on ledger_entries deferrable initially deferred
  for each row execute function ledger_txn_balanced();

-- Ledger rows are append-only.
create function ledger_no_change() returns trigger language plpgsql as $$
begin raise exception 'ledger is append-only'; end $$;
create trigger ledger_entries_no_update before update or delete on ledger_entries
  for each row execute function ledger_no_change();

-- ---------- Coin purchases ----------
create table coin_orders (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"("id"),
  pack_id text not null,
  coins int not null check (coins > 0),
  amount_paise int not null check (amount_paise > 0),
  razorpay_order_id text not null unique,
  razorpay_payment_id text,
  status text not null default 'created' check (status in ('created', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

-- ---------- Gifts and Superchats (money events, kept for the ledger) ----------
create table gifts (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references streams(id),
  sender_id text not null references "user"("id"),
  creator_id text not null references "user"("id"),
  kind text not null check (kind in ('gift', 'superchat')),
  gift_code text,
  coins int not null check (coins > 0),
  message text check (char_length(message) <= 200),
  txn_id uuid not null references ledger_txns(id),
  created_at timestamptz not null default now()
);
create index gifts_creator_idx on gifts(creator_id, created_at desc);

-- ---------- Private shows ----------
create table private_shows (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references streams(id) on delete cascade,
  creator_id text not null references "user"("id"),
  room_name text not null unique,
  mode text not null check (mode in ('text', 'voice', 'video')),
  pricing text not null check (pricing in ('per_minute', 'per_seat')),
  price_coins int not null check (price_coins between 1 and 10000),
  max_seats int not null check (max_seats between 1 and 8),
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index private_shows_one_open_per_stream on private_shows(stream_id) where status = 'open';

create table private_show_seats (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references private_shows(id) on delete cascade,
  user_id text not null references "user"("id"),
  status text not null default 'active' check (status in ('active', 'left', 'removed', 'ended', 'out_of_coins')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  paid_until timestamptz not null default now(),
  minutes_charged int not null default 0,
  coins_spent int not null default 0
);
create unique index seats_one_active on private_show_seats(show_id, user_id) where status = 'active';

-- ---------- Creator KYC and payouts ----------
create table kyc (
  user_id text primary key references "user"("id") on delete cascade,
  legal_name text not null,
  pan_encrypted text not null,
  pan_last4 text not null,
  method text not null check (method in ('upi', 'bank')),
  vpa text,
  bank_account_encrypted text,
  bank_last4 text,
  ifsc text,
  razorpayx_contact_id text,
  razorpayx_fund_account_id text,
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table payouts (
  id uuid primary key default gen_random_uuid(),
  creator_id text not null references "user"("id"),
  amount_paise bigint not null check (amount_paise > 0),
  status text not null default 'requested'
    check (status in ('requested', 'processing', 'processed', 'failed', 'rejected', 'reversed')),
  razorpayx_payout_id text unique,
  failure_reason text,
  reviewed_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payouts_status_idx on payouts(status, created_at);

-- ---------- Moderation ----------
create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id text not null references "user"("id"),
  stream_id uuid references streams(id),
  show_id uuid references private_shows(id),
  target_user_id text not null references "user"("id"),
  message_text text check (char_length(message_text) <= 500),
  reason text not null check (char_length(reason) between 1 and 300),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now()
);
create index reports_status_idx on reports(status, created_at);

-- Webhook de-duplication.
create table webhook_events (
  id text primary key,
  source text not null,
  received_at timestamptz not null default now()
);

create table schema_migrations (name text primary key, applied_at timestamptz not null default now());
