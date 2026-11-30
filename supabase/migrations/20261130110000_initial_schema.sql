-- MIZAKI initial schema baseline
-- Snapshot date: 2026-11-30
--
-- IMPORTANT:
-- This file describes the audited schema for a FRESH Supabase project.
-- DO NOT run it against the existing populated production project.
-- It is not a production reconciliation migration and does not restore data.
-- Storage buckets are inserted only if absent; review bucket settings separately
-- when provisioning a new project.

begin;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid not null,
  username text not null,
  display_name text not null default 'MIZAKI Player',
  bio text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  banner_url text,
  roblox_user_id bigint,
  roblox_username text,
  roblox_verified_at timestamptz,
  constraint profiles_pkey primary key (id),
  constraint profiles_id_fkey foreign key (id)
    references auth.users(id) on delete cascade,
  constraint profiles_username_key unique (username),
  constraint profiles_username_check
    check (char_length(username) between 3 and 24),
  constraint profiles_display_name_check
    check (char_length(display_name) <= 32),
  constraint profiles_bio_check
    check (char_length(bio) <= 160)
);

create table public.achievement_admins (
  user_id uuid not null,
  role text not null,
  created_at timestamptz not null default now(),
  constraint achievement_admins_pkey primary key (user_id),
  constraint achievement_admins_user_id_fkey foreign key (user_id)
    references auth.users(id) on delete cascade,
  constraint achievement_admins_role_check
    check (role in ('owner', 'admin'))
);

create table public.achievement_definitions (
  id uuid not null default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text not null default '',
  category text not null default 'Community',
  rarity text not null default 'Common',
  icon text not null default '🏆',
  requirement_type text not null default 'manual',
  requirement_value jsonb not null default '{}'::jsonb,
  award_mode text not null default 'automatic',
  is_secret boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint achievement_definitions_pkey primary key (id),
  constraint achievement_definitions_slug_key unique (slug),
  constraint achievement_definitions_created_by_fkey foreign key (created_by)
    references auth.users(id) on delete set null,
  constraint achievement_definitions_award_mode_check
    check (award_mode in ('automatic', 'manual')),
  constraint achievement_definitions_rarity_check
    check (rarity in ('Common', 'Rare', 'Epic', 'Legendary', 'Limited'))
);

create table public.achievement_progress (
  user_id uuid not null,
  achievement_id uuid not null,
  current_value bigint not null default 0,
  updated_at timestamptz not null default now(),
  constraint achievement_progress_pkey primary key (user_id, achievement_id),
  constraint achievement_progress_user_id_fkey foreign key (user_id)
    references auth.users(id) on delete cascade,
  constraint achievement_progress_achievement_id_fkey foreign key (achievement_id)
    references public.achievement_definitions(id) on delete cascade,
  constraint achievement_progress_current_value_check
    check (current_value >= 0)
);

create table public.roblox_link_verifications (
  user_id uuid not null,
  roblox_user_id bigint not null,
  roblox_username text not null,
  verification_code text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint roblox_link_verifications_pkey primary key (user_id),
  constraint roblox_link_verifications_user_id_fkey foreign key (user_id)
    references auth.users(id) on delete cascade
);

create table public.user_achievements (
  user_id uuid not null,
  achievement_id uuid not null,
  unlocked_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  constraint user_achievements_pkey primary key (user_id, achievement_id),
  constraint user_achievements_user_id_fkey foreign key (user_id)
    references auth.users(id) on delete cascade,
  constraint user_achievements_achievement_id_fkey foreign key (achievement_id)
    references public.achievement_definitions(id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Indexes (matching the audited live database, including the existing
-- profiles_username_idx index even though profiles_username_key also indexes
-- username; redundancy is intentionally preserved in this baseline snapshot).
-- ---------------------------------------------------------------------------

create index achievement_definitions_category_idx
  on public.achievement_definitions using btree (category);

create index achievement_progress_user_idx
  on public.achievement_progress using btree (user_id);

create unique index profiles_roblox_user_id_unique
  on public.profiles using btree (roblox_user_id)
  where roblox_user_id is not null;

create index profiles_username_idx
  on public.profiles using btree (username);

create index user_achievements_user_idx
  on public.user_achievements using btree (user_id);

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.achievement_admins enable row level security;
alter table public.achievement_definitions enable row level security;
alter table public.achievement_progress enable row level security;
alter table public.roblox_link_verifications enable row level security;
alter table public.user_achievements enable row level security;

create policy "Profiles are viewable by everyone"
  on public.profiles for select to public
  using (true);

create policy "Users can insert their own profile"
  on public.profiles for insert to public
  with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update to public
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Read public achievement definitions"
  on public.achievement_definitions for select to anon, authenticated
  using (is_active = true and is_secret = false);

create policy "Read own achievement progress"
  on public.achievement_progress for select to authenticated
  using (auth.uid() = user_id);

create policy "Create own Roblox verification"
  on public.roblox_link_verifications for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Delete own Roblox verification"
  on public.roblox_link_verifications for delete to authenticated
  using (auth.uid() = user_id);

create policy "Read own Roblox verification"
  on public.roblox_link_verifications for select to authenticated
  using (auth.uid() = user_id);

create policy "Read earned achievements"
  on public.user_achievements for select to anon, authenticated
  using (true);

-- achievement_admins intentionally has no client-facing RLS policies.
-- Trusted server-side operations must use the appropriately protected service role.

-- ---------------------------------------------------------------------------
-- Table privileges
-- ---------------------------------------------------------------------------

revoke all privileges on table
  public.profiles,
  public.achievement_admins,
  public.achievement_definitions,
  public.achievement_progress,
  public.roblox_link_verifications,
  public.user_achievements
from anon, authenticated;

grant select on table public.profiles to anon;
grant select, insert, update on table public.profiles to authenticated;

grant select on table public.achievement_definitions to anon, authenticated;
grant select on table public.achievement_progress to authenticated;
grant select on table public.roblox_link_verifications to authenticated;
grant insert, delete on table public.roblox_link_verifications to authenticated;
grant select on table public.user_achievements to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage buckets and object policies
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('admin-media', 'admin-media', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-media',
  'profile-media',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
on conflict (id) do nothing;

create policy "MIZAKI media upload own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-media'
    and (storage.foldername(name))[1] = (auth.uid())::text
  );

create policy "MIZAKI media delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-media'
    and (storage.foldername(name))[1] = (auth.uid())::text
  );

commit;
