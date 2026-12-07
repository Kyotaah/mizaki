-- MIZAKI: Roblox profile showcase (Roblox badges, game badges, last game, Roblox Plus sign)
-- Date: 2026-12-07
--
-- SAFE FOR THE EXISTING PRODUCTION DATABASE.
--   * Additive only: one new table and one new column on profiles.
--   * Runs inside a single transaction. If any statement fails, nothing is applied.
--   * Re-runnable: every statement is idempotent.
--
-- How to apply: Supabase Dashboard > SQL Editor > paste this whole file > Run.
-- (Paste the file's CONTENTS, not its path.)
--
-- What it adds
--   roblox_showcase ..... One row per linked member: a saved copy of what Roblox said about
--                         their account (Roblox badges, recent game badges, account age).
--                         Only the Worker writes it, with the service key. Everyone can read
--                         it, the same as profiles, so a profile never waits on Roblox.
--                         A row is only visible while the member is still linked to the
--                         same Roblox account it was fetched for.
--   profiles.roblox_plus  A switch members flip themselves to show a "Roblox Plus" sign.
--                         Roblox does not let apps check Plus, so this is self-reported and
--                         the app labels it that way.
--
-- Free-tier notes: one small table, no extensions, no paid features.

begin;

-- ---------------------------------------------------------------------------
-- 1. Roblox Plus sign (self-reported)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists roblox_plus boolean not null default false;

-- Members may change only this one new column. Everything Roblox-related that proves
-- ownership (roblox_user_id and friends) stays writable by the Worker only.
grant update (roblox_plus) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Saved Roblox showcase
-- ---------------------------------------------------------------------------

create table if not exists public.roblox_showcase (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  roblox_user_id bigint not null,
  data           jsonb not null default '{}'::jsonb,
  fetched_at     timestamptz not null default now(),
  constraint roblox_showcase_data_is_object check (jsonb_typeof(data) = 'object'),
  -- A guard against a bug filling the table, not a limit anyone should reach.
  constraint roblox_showcase_data_size check (pg_column_size(data) < 100000)
);

alter table public.roblox_showcase enable row level security;

revoke all on table public.roblox_showcase from anon, authenticated;
grant select on table public.roblox_showcase to anon, authenticated;
grant all on table public.roblox_showcase to service_role;

drop policy if exists "roblox_showcase_select" on public.roblox_showcase;
create policy "roblox_showcase_select" on public.roblox_showcase
  for select to anon, authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = roblox_showcase.user_id
        and p.roblox_user_id = roblox_showcase.roblox_user_id
    )
  );

commit;
