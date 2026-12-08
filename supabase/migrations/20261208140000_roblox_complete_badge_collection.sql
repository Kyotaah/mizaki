-- MIZAKI: complete Roblox game-badge collection with resumable pagination
-- Date: 2026-12-08
--
-- Additive only. Badge records and scan cursors live outside roblox_showcase so large
-- inventories never inflate the profile's compact JSON snapshot.

begin;

create table if not exists public.roblox_game_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  roblox_user_id bigint not null,
  badge_id bigint not null,
  awarded_at timestamptz,
  name text,
  description text,
  icon_url text,
  universe_id bigint,
  game_name text,
  place_id bigint,
  game_icon_url text,
  win_rate_percentage double precision,
  detail_status text not null default 'pending'
    check (detail_status in ('pending', 'ready', 'unavailable')),
  updated_at timestamptz not null default now(),
  primary key (user_id, roblox_user_id, badge_id),
  constraint roblox_game_badges_win_rate_range
    check (win_rate_percentage is null or (win_rate_percentage >= 0 and win_rate_percentage <= 100))
);

create index if not exists roblox_game_badges_game_idx
  on public.roblox_game_badges (user_id, roblox_user_id, universe_id, game_name);
create index if not exists roblox_game_badges_awarded_idx
  on public.roblox_game_badges (user_id, roblox_user_id, awarded_at desc);
create index if not exists roblox_game_badges_name_idx
  on public.roblox_game_badges (user_id, roblox_user_id, name);

alter table public.roblox_game_badges enable row level security;
revoke all on table public.roblox_game_badges from anon, authenticated;
grant select on table public.roblox_game_badges to anon, authenticated;
grant all on table public.roblox_game_badges to service_role;

drop policy if exists "roblox_game_badges_select" on public.roblox_game_badges;
create policy "roblox_game_badges_select" on public.roblox_game_badges
  for select to anon, authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = roblox_game_badges.user_id
        and p.roblox_user_id = roblox_game_badges.roblox_user_id
    )
  );

create table if not exists public.roblox_badge_scans (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  roblox_user_id bigint not null,
  next_page_token text,
  inventory_complete boolean not null default false,
  scanned_count bigint not null default 0,
  details_complete boolean not null default false,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.roblox_badge_scans enable row level security;
revoke all on table public.roblox_badge_scans from anon, authenticated;
grant select on table public.roblox_badge_scans to anon, authenticated;
grant all on table public.roblox_badge_scans to service_role;

drop policy if exists "roblox_badge_scans_select" on public.roblox_badge_scans;
create policy "roblox_badge_scans_select" on public.roblox_badge_scans
  for select to anon, authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = roblox_badge_scans.user_id
        and p.roblox_user_id = roblox_badge_scans.roblox_user_id
    )
  );

commit;
