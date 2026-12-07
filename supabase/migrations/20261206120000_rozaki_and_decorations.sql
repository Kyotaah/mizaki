-- MIZAKI: Rozaki economy + avatar decorations
-- Date: 2026-12-06
--
-- SAFE FOR THE EXISTING PRODUCTION DATABASE.
--   * Additive only: new tables, one new nullable column on profiles, new functions.
--   * Runs inside a single transaction. If any statement fails, nothing is applied.
--   * Re-runnable: every statement is idempotent.
--
-- How to apply: Supabase Dashboard > SQL Editor > paste this whole file > Run.
-- (Paste the file's CONTENTS, not its path.)
--
-- What it adds
--   Rozaki is MIZAKI's play currency. It has no cash value and cannot be bought.
--   Members earn it and spend it on avatar decorations.
--
--   Ways to earn (all counted here, on the server, so a browser cannot fake them):
--     welcome gift ........... 100, once, plus a catch-up for achievements/Roblox already earned
--     messages ............... 1 per message, 2 on weekends (Asia/Manila time)
--                              spam guards: one paid message per 8 s, 200 paid messages a day,
--                              and the server needs at least 2 members
--     achievements ........... by rarity (Common 25 ... Mythical 1000), once per achievement
--     Roblox verification .... 150, once
--     daily check-in ......... 20 + 5 per streak day (streak counts up to 7)
--
--   Everything a member can do goes through four functions: get_wallet(), claim_daily(),
--   buy_decoration() and equip_decoration(). Nobody can write balances or ownership directly.
--
-- To hand out Rozaki yourself (SQL Editor only, never from the website):
--   select public.rozaki_credit('<user uuid>', 500, 'grant', gen_random_uuid()::text, 'Event prize');
--
-- Free-tier notes: a handful of small tables, no extensions, no paid features.

begin;

-- ---------------------------------------------------------------------------
-- 1. Rules in one place (pure functions, easy to read and to test)
-- ---------------------------------------------------------------------------

-- The calendar day that counts for weekends and check-ins. Change the zone here to move it.
create or replace function public.rozaki_local_day(p_at timestamptz default now())
returns date
language sql
stable
as $$
  select (p_at at time zone 'Asia/Manila')::date;
$$;

create or replace function public.rozaki_is_weekend(p_at timestamptz default now())
returns boolean
language sql
stable
as $$
  select extract(isodow from (p_at at time zone 'Asia/Manila')) in (6, 7);
$$;

create or replace function public.rozaki_message_reward(p_at timestamptz default now())
returns integer
language sql
stable
as $$
  select case when public.rozaki_is_weekend(p_at) then 2 else 1 end;
$$;

create or replace function public.rozaki_achievement_reward(p_rarity text)
returns integer
language sql
immutable
as $$
  select case lower(coalesce(p_rarity, ''))
    when 'common'    then 25
    when 'uncommon'  then 50
    when 'rare'      then 100
    when 'epic'      then 200
    when 'legendary' then 500
    when 'mythical'  then 1000
    when 'secret'    then 300
    when 'limited'   then 300
    else 25
  end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------

-- The shop catalogue. Art lives in the app; prices live here so they cannot be edited
-- from a browser. Change a price with a plain UPDATE in the SQL Editor.
create table if not exists public.decorations (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  kind text not null check (kind in ('static', 'animated')),
  price integer not null check (price > 0),
  sort_order integer not null default 0,
  is_active boolean not null default true
);

create table if not exists public.wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  lifetime_earned bigint not null default 0 check (lifetime_earned >= 0),
  streak integer not null default 0 check (streak >= 0),
  last_checkin date,
  msg_day date,
  msg_count integer not null default 0 check (msg_count >= 0),
  last_msg_reward_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per event. Message rewards are summed into one row per day so the
-- ledger stays small on the free database.
create table if not exists public.rozaki_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount bigint not null check (amount <> 0),
  kind text not null check (kind in ('welcome', 'message', 'achievement', 'daily', 'roblox', 'purchase', 'grant')),
  ref text not null default '',
  note text not null default '' check (char_length(note) <= 120),
  balance_after bigint not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists rozaki_ledger_user_idx on public.rozaki_ledger (user_id, id desc);

-- "Once" rewards (an achievement, the Roblox bonus, one check-in per day) can never be paid twice.
create unique index if not exists rozaki_ledger_once_idx
  on public.rozaki_ledger (user_id, kind, ref) where ref <> '';

create table if not exists public.user_decorations (
  user_id uuid not null references auth.users(id) on delete cascade,
  decoration_id text not null references public.decorations(id) on delete cascade,
  price_paid integer not null default 0,
  acquired_at timestamptz not null default now(),
  primary key (user_id, decoration_id)
);

-- Which decoration a member is wearing. Public like the rest of the profile, but NOT
-- writable by clients: it is only set by equip_decoration(), which checks ownership.
alter table public.profiles
  add column if not exists decoration_id text references public.decorations(id) on delete set null;

-- ---------------------------------------------------------------------------
-- 3. Catalogue (10 static + 20 animated). Existing rows are left alone so a price
--    you changed by hand survives a re-run.
-- ---------------------------------------------------------------------------

insert into public.decorations (id, kind, price, sort_order) values
  ('halo-ring',      'static',   150,  1),
  ('stud-ring',      'static',   200,  2),
  ('tick-bezel',     'static',   200,  3),
  ('laurel',         'static',   300,  4),
  ('petal-bloom',    'static',   300,  5),
  ('cat-ears',       'static',   350,  6),
  ('mizaki-stars',   'static',   400,  7),
  ('feather-wings',  'static',   450,  8),
  ('regal-crown',    'static',   500,  9),
  ('ember-horns',    'static',   500, 10),

  ('orbit-dot',      'animated',  600, 11),
  ('dash-spin',      'animated',  650, 12),
  ('pulse-aura',     'animated',  700, 13),
  ('neon-breathe',   'animated',  750, 14),
  ('twin-comets',    'animated',  900, 15),
  ('sparkle-drift',  'animated',  900, 16),
  ('petal-drift',    'animated',  950, 17),
  ('radar-sweep',    'animated', 1000, 18),
  ('cog-turn',       'animated', 1000, 19),
  ('prism-spin',     'animated', 1200, 20),
  ('frost-shards',   'animated', 1200, 21),
  ('ember-rise',     'animated', 1300, 22),
  ('bubble-float',   'animated', 1300, 23),
  ('saturn-ring',    'animated', 1500, 24),
  ('lightning-arc',  'animated', 1500, 25),
  ('glitch-frame',   'animated', 1600, 26),
  ('aurora-veil',    'animated', 1800, 27),
  ('flame-ring',     'animated', 1900, 28),
  ('vortex',         'animated', 2200, 29),
  ('eclipse',        'animated', 2500, 30)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Internal money functions (never callable from a browser)
-- ---------------------------------------------------------------------------

-- Adds Rozaki to a wallet and records it. Returns the new balance, or NULL when this exact
-- reward was already paid. p_accumulate = true adds to an existing ledger line instead
-- (used for the per-day message total).
create or replace function public.rozaki_credit(
  p_user uuid,
  p_amount bigint,
  p_kind text,
  p_ref text default '',
  p_note text default '',
  p_accumulate boolean default false
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line bigint;
  v_balance bigint;
begin
  if p_user is null or p_amount is null or p_amount <= 0 then
    return null;
  end if;

  perform public.rozaki_ensure_wallet(p_user);

  if p_accumulate then
    insert into public.rozaki_ledger (user_id, amount, kind, ref, note)
    values (p_user, p_amount, p_kind, coalesce(p_ref, ''), coalesce(p_note, ''))
    on conflict (user_id, kind, ref) where ref <> ''
    do update set amount = public.rozaki_ledger.amount + excluded.amount, created_at = now()
    returning id into v_line;
  else
    insert into public.rozaki_ledger (user_id, amount, kind, ref, note)
    values (p_user, p_amount, p_kind, coalesce(p_ref, ''), coalesce(p_note, ''))
    on conflict (user_id, kind, ref) where ref <> ''
    do nothing
    returning id into v_line;

    if v_line is null then
      return null;
    end if;
  end if;

  update public.wallets
  set balance = balance + p_amount,
      lifetime_earned = lifetime_earned + p_amount,
      updated_at = now()
  where user_id = p_user
  returning balance into v_balance;

  update public.rozaki_ledger set balance_after = v_balance where id = v_line;
  return v_balance;
end;
$$;

-- Creates the wallet the first time it is needed, with the welcome gift and a catch-up
-- for everything the member earned before Rozaki existed.
create or replace function public.rozaki_ensure_wallet(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created uuid;
begin
  insert into public.wallets (user_id) values (p_user)
  on conflict (user_id) do nothing
  returning user_id into v_created;

  if v_created is null then
    return;
  end if;

  perform public.rozaki_credit(p_user, 100, 'welcome', 'welcome', 'Welcome gift');

  perform public.rozaki_credit(
    ua.user_id,
    public.rozaki_achievement_reward(d.rarity),
    'achievement',
    ua.achievement_id::text,
    left(d.name, 100)
  )
  from public.user_achievements ua
  join public.achievement_definitions d on d.id = ua.achievement_id
  where ua.user_id = p_user;

  if exists (select 1 from public.profiles p where p.id = p_user and p.roblox_verified_at is not null) then
    perform public.rozaki_credit(p_user, 150, 'roblox', 'roblox', 'Roblox account verified');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Earning triggers. A reward bug must never block chatting or awarding, so each
--    trigger swallows its own errors (and logs a warning).
-- ---------------------------------------------------------------------------

create or replace function public.messages_rozaki_reward()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := public.rozaki_local_day(new.created_at);
  v_wallet public.wallets%rowtype;
  v_count integer;
begin
  if char_length(btrim(new.content)) < 2 then
    return new;
  end if;

  -- A server with a single member cannot be used to farm Rozaki alone.
  select count(*) into v_count
  from (select 1 from public.server_members m where m.server_id = new.server_id limit 2) s;
  if v_count < 2 then
    return new;
  end if;

  perform public.rozaki_ensure_wallet(new.author_id);

  select * into v_wallet from public.wallets where user_id = new.author_id for update;

  if v_wallet.last_msg_reward_at is not null
     and new.created_at < v_wallet.last_msg_reward_at + interval '8 seconds' then
    return new;
  end if;

  v_count := case when v_wallet.msg_day = v_day then v_wallet.msg_count else 0 end;
  if v_count >= 200 then
    return new;
  end if;

  update public.wallets
  set msg_day = v_day, msg_count = v_count + 1, last_msg_reward_at = new.created_at
  where user_id = new.author_id;

  perform public.rozaki_credit(
    new.author_id, public.rozaki_message_reward(new.created_at), 'message', v_day::text, 'Chat messages', true
  );

  return new;
exception when others then
  raise warning 'messages_rozaki_reward: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists messages_rozaki_reward on public.messages;
create trigger messages_rozaki_reward
  after insert on public.messages
  for each row execute function public.messages_rozaki_reward();

create or replace function public.user_achievements_rozaki_reward()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_def public.achievement_definitions%rowtype;
begin
  select * into v_def from public.achievement_definitions where id = new.achievement_id;
  if not found then
    return new;
  end if;

  perform public.rozaki_credit(
    new.user_id,
    public.rozaki_achievement_reward(v_def.rarity),
    'achievement',
    new.achievement_id::text,
    left(v_def.name, 100)
  );
  return new;
exception when others then
  raise warning 'user_achievements_rozaki_reward: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists user_achievements_rozaki_reward on public.user_achievements;
create trigger user_achievements_rozaki_reward
  after insert on public.user_achievements
  for each row execute function public.user_achievements_rozaki_reward();

create or replace function public.profiles_rozaki_roblox()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.rozaki_credit(new.id, 150, 'roblox', 'roblox', 'Roblox account verified');
  return new;
exception when others then
  raise warning 'profiles_rozaki_roblox: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists profiles_rozaki_roblox on public.profiles;
create trigger profiles_rozaki_roblox
  after update of roblox_verified_at on public.profiles
  for each row
  when (old.roblox_verified_at is null and new.roblox_verified_at is not null)
  execute function public.profiles_rozaki_roblox();

-- ---------------------------------------------------------------------------
-- 6. Functions members can call
-- ---------------------------------------------------------------------------

create or replace function public.get_wallet()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := public.rozaki_local_day();
  v_wallet public.wallets%rowtype;
  v_next integer;
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  perform public.rozaki_ensure_wallet(v_uid);
  select * into v_wallet from public.wallets where user_id = v_uid;

  v_next := case when v_wallet.last_checkin = v_day - 1 then v_wallet.streak + 1 else 1 end;

  return jsonb_build_object(
    'balance', v_wallet.balance,
    'lifetime_earned', v_wallet.lifetime_earned,
    'streak', case when v_wallet.last_checkin >= v_day - 1 then v_wallet.streak else 0 end,
    'can_claim', v_wallet.last_checkin is distinct from v_day,
    'next_claim', 20 + 5 * least(v_next, 7),
    'weekend_boost', public.rozaki_is_weekend(),
    'message_reward', public.rozaki_message_reward(),
    'messages_today', case when v_wallet.msg_day = v_day then v_wallet.msg_count else 0 end,
    'messages_cap', 200
  );
end;
$$;

create or replace function public.claim_daily()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := public.rozaki_local_day();
  v_wallet public.wallets%rowtype;
  v_streak integer;
  v_amount integer;
  v_balance bigint;
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  perform public.rozaki_ensure_wallet(v_uid);
  select * into v_wallet from public.wallets where user_id = v_uid for update;

  if v_wallet.last_checkin = v_day then
    raise exception 'You already checked in today. Come back tomorrow.' using errcode = 'P0001';
  end if;

  v_streak := case when v_wallet.last_checkin = v_day - 1 then v_wallet.streak + 1 else 1 end;
  v_amount := 20 + 5 * least(v_streak, 7);

  v_balance := public.rozaki_credit(
    v_uid, v_amount, 'daily', v_day::text, 'Daily check-in, day ' || v_streak
  );
  if v_balance is null then
    raise exception 'You already checked in today. Come back tomorrow.' using errcode = 'P0001';
  end if;

  update public.wallets set streak = v_streak, last_checkin = v_day where user_id = v_uid;

  return jsonb_build_object('amount', v_amount, 'streak', v_streak, 'balance', v_balance);
end;
$$;

create or replace function public.buy_decoration(p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item public.decorations%rowtype;
  v_balance bigint;
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  select * into v_item from public.decorations where id = p_id and is_active;
  if not found then
    raise exception 'That decoration is not available.' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.user_decorations u where u.user_id = v_uid and u.decoration_id = p_id) then
    raise exception 'You already own this decoration.' using errcode = 'P0001';
  end if;

  perform public.rozaki_ensure_wallet(v_uid);

  -- One atomic statement: the balance can never go below zero, even with two taps at once.
  update public.wallets
  set balance = balance - v_item.price, updated_at = now()
  where user_id = v_uid and balance >= v_item.price
  returning balance into v_balance;

  if v_balance is null then
    raise exception 'Not enough Rozaki yet.' using errcode = 'P0001';
  end if;

  insert into public.user_decorations (user_id, decoration_id, price_paid)
  values (v_uid, p_id, v_item.price);

  insert into public.rozaki_ledger (user_id, amount, kind, ref, note, balance_after)
  values (v_uid, -v_item.price, 'purchase', p_id, 'Bought a decoration', v_balance);

  return jsonb_build_object('balance', v_balance, 'decoration_id', p_id);
end;
$$;

-- Pass NULL to take the decoration off.
create or replace function public.equip_decoration(p_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  if p_id is not null and not exists (
    select 1 from public.user_decorations u where u.user_id = v_uid and u.decoration_id = p_id
  ) then
    raise exception 'You do not own that decoration yet.' using errcode = 'P0001';
  end if;

  update public.profiles set decoration_id = p_id where id = v_uid;
  return p_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Row-level security and privileges
-- ---------------------------------------------------------------------------

alter table public.decorations enable row level security;
alter table public.wallets enable row level security;
alter table public.rozaki_ledger enable row level security;
alter table public.user_decorations enable row level security;

revoke all privileges on table
  public.decorations, public.wallets, public.rozaki_ledger, public.user_decorations
from anon, authenticated;

grant select on public.decorations to anon, authenticated;
grant select on public.wallets to authenticated;
grant select on public.rozaki_ledger to authenticated;
grant select on public.user_decorations to authenticated;

drop policy if exists "decorations_select" on public.decorations;
create policy "decorations_select" on public.decorations for select to anon, authenticated
  using (is_active);

drop policy if exists "wallets_select_own" on public.wallets;
create policy "wallets_select_own" on public.wallets for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "rozaki_ledger_select_own" on public.rozaki_ledger;
create policy "rozaki_ledger_select_own" on public.rozaki_ledger for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "user_decorations_select_own" on public.user_decorations;
create policy "user_decorations_select_own" on public.user_decorations for select to authenticated
  using (user_id = auth.uid());

-- profiles.decoration_id is deliberately absent from the column grants made earlier,
-- so a browser cannot write it. Everyone can still read it (profiles are public).

-- Internal helpers: no browser access at all.
revoke all on function public.rozaki_credit(uuid, bigint, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.rozaki_ensure_wallet(uuid) from public, anon, authenticated;
revoke all on function public.messages_rozaki_reward() from public, anon, authenticated;
revoke all on function public.user_achievements_rozaki_reward() from public, anon, authenticated;
revoke all on function public.profiles_rozaki_roblox() from public, anon, authenticated;

-- Member-facing functions: signed-in members only.
revoke all on function public.get_wallet() from public, anon;
revoke all on function public.claim_daily() from public, anon;
revoke all on function public.buy_decoration(text) from public, anon;
revoke all on function public.equip_decoration(text) from public, anon;
grant execute on function public.get_wallet() to authenticated;
grant execute on function public.claim_daily() to authenticated;
grant execute on function public.buy_decoration(text) to authenticated;
grant execute on function public.equip_decoration(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. REALTIME: let the balance chip update the moment Rozaki arrives
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'wallets'
     ) then
    alter publication supabase_realtime add table public.wallets;
  end if;
end $$;

commit;
