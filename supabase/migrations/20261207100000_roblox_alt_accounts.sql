-- MIZAKI: verified Roblox alternative accounts and main-account switching.
-- Safe/additive for the existing production database.

begin;

alter table public.roblox_link_verifications
  add column if not exists account_type text not null default 'main';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'roblox_link_verifications_account_type_check'
      and conrelid = 'public.roblox_link_verifications'::regclass
  ) then
    alter table public.roblox_link_verifications
      add constraint roblox_link_verifications_account_type_check
      check (account_type in ('main', 'alt')) not valid;
  end if;
end $$;

create table if not exists public.roblox_alt_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  roblox_user_id bigint not null unique,
  roblox_username text not null,
  roblox_verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, roblox_user_id)
);

create index if not exists roblox_alt_accounts_user_idx
  on public.roblox_alt_accounts (user_id, created_at);

alter table public.roblox_alt_accounts enable row level security;
revoke all on table public.roblox_alt_accounts from anon, authenticated;
grant select on table public.roblox_alt_accounts to anon, authenticated;
grant all on table public.roblox_alt_accounts to service_role;
drop policy if exists "Public can view verified Roblox alt accounts" on public.roblox_alt_accounts;
create policy "Public can view verified Roblox alt accounts"
  on public.roblox_alt_accounts for select to anon, authenticated using (true);

create or replace function public.guard_roblox_alt_not_main()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.roblox_user_id::text, 0));
  if exists (
    select 1 from public.profiles p where p.roblox_user_id = new.roblox_user_id
  ) then
    raise exception 'That Roblox account is already linked as a main account.' using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists roblox_alt_accounts_not_main on public.roblox_alt_accounts;
create trigger roblox_alt_accounts_not_main
  before insert or update of roblox_user_id on public.roblox_alt_accounts
  for each row execute function public.guard_roblox_alt_not_main();

create or replace function public.guard_roblox_main_not_alt()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.roblox_user_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.roblox_user_id::text, 0));
    if exists (
      select 1 from public.roblox_alt_accounts a
      where a.roblox_user_id = new.roblox_user_id
    ) then
      raise exception 'That Roblox account is already linked as an alternative account.' using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_roblox_not_alt on public.profiles;
create trigger profiles_roblox_not_alt
  before insert or update of roblox_user_id on public.profiles
  for each row execute function public.guard_roblox_main_not_alt();

-- The Worker calls this only after verifying the Roblox profile description code.
-- Promoting an alt preserves the previous main account as an alt in the same transaction.
create or replace function public.set_roblox_main_account(
  p_user_id uuid,
  p_roblox_user_id bigint,
  p_roblox_username text,
  p_verified_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old_id bigint;
  v_old_username text;
  v_old_verified_at timestamptz;
begin
  if p_user_id is null or p_roblox_user_id is null or p_roblox_user_id <= 0 then
    raise exception 'Invalid Roblox account.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_roblox_user_id::text, 0));

  if exists (
    select 1 from public.profiles
    where roblox_user_id = p_roblox_user_id and id <> p_user_id
  ) or exists (
    select 1 from public.roblox_alt_accounts
    where roblox_user_id = p_roblox_user_id and user_id <> p_user_id
  ) then
    raise exception 'That Roblox account is already linked to another MIZAKI member.' using errcode = '23505';
  end if;

  select roblox_user_id, roblox_username, roblox_verified_at
    into v_old_id, v_old_username, v_old_verified_at
  from public.profiles where id = p_user_id for update;

  if not found then
    raise exception 'MIZAKI profile not found.' using errcode = 'P0002';
  end if;

  -- A main-account change may move the previous main into the alt list.
  -- Count all alts except the account being promoted, which is removed below.
  if v_old_id is not null and v_old_id <> p_roblox_user_id
     and (
       select count(*) from public.roblox_alt_accounts
       where user_id = p_user_id and roblox_user_id <> p_roblox_user_id
     ) >= 10 then
    raise exception 'Remove an alternative account before changing your main account; the limit is 10.' using errcode = 'P0001';
  end if;

  -- Remove the promoted account from the alt list before changing the profile row.
  delete from public.roblox_alt_accounts
  where user_id = p_user_id and roblox_user_id = p_roblox_user_id;

  update public.profiles
  set roblox_user_id = p_roblox_user_id,
      roblox_username = p_roblox_username,
      roblox_verified_at = coalesce(p_verified_at, now()),
      roblox_badges_checked_at = null
  where id = p_user_id;

  if v_old_id is not null and v_old_id <> p_roblox_user_id then
    insert into public.roblox_alt_accounts
      (user_id, roblox_user_id, roblox_username, roblox_verified_at)
    values
      (p_user_id, v_old_id, coalesce(v_old_username, 'Roblox Player'), coalesce(v_old_verified_at, now()))
    on conflict (roblox_user_id) do nothing;
  end if;
end;
$$;

revoke all on function public.set_roblox_main_account(uuid, bigint, text, timestamptz) from public, anon, authenticated;
grant execute on function public.set_roblox_main_account(uuid, bigint, text, timestamptz) to service_role;

commit;
