-- Tip menu, tip goals, supporter levels and leaderboards.

alter table gifts drop constraint gifts_kind_check;
alter table gifts add constraint gifts_kind_check check (kind in ('gift', 'superchat', 'tip_menu'));
alter table gifts add column tip_menu_item_id uuid;

-- Creator's tip menu: fixed-price requests ("pick my next weapon", "play one round with you").
create table tip_menu_items (
  id uuid primary key default gen_random_uuid(),
  creator_id text not null references "user"("id") on delete cascade,
  label text not null check (char_length(label) between 1 and 60),
  coins int not null check (coins between 1 and 50000),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index tip_menu_creator_idx on tip_menu_items(creator_id) where active;

-- One goal at a time per stream, with a progress bar on stream and on the OBS overlay.
create table tip_goals (
  id uuid primary key default gen_random_uuid(),
  stream_id uuid not null references streams(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 80),
  target_coins int not null check (target_coins between 10 and 1000000),
  raised_coins int not null default 0,
  status text not null default 'active' check (status in ('active', 'reached', 'cleared')),
  created_at timestamptz not null default now(),
  reached_at timestamptz
);
create unique index tip_goals_one_active on tip_goals(stream_id) where status = 'active';

-- Lifetime coins a viewer has spent on creators. A counter for levels, not a balance.
alter table profiles add column spent_coins bigint not null default 0;

-- Leaderboards read spends by creator from the ledger.
create index ledger_txns_creator_idx on ledger_txns ((meta->>'creator_id'), created_at);

-- Last time the worker saw the creator publishing; streams with no publisher for a while are ended.
alter table streams add column publisher_seen_at timestamptz not null default now();
