-- MIZAKI Mochy Music Rich Presence
-- Secure one-time companion pairing, private device credentials, and visibility-aware profile presence.
-- Apply in Supabase SQL Editor. Safe to run again.

begin;

create table if not exists public.mochy_presence_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  visibility text not null default 'friends'
    check (visibility in ('everyone', 'friends', 'nobody')),
  updated_at timestamptz not null default now()
);

create table if not exists public.mochy_bridge_pairings (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists mochy_bridge_pairings_user_idx
  on public.mochy_bridge_pairings (user_id, expires_at desc);
create index if not exists mochy_bridge_pairings_expiry_idx
  on public.mochy_bridge_pairings (expires_at)
  where consumed_at is null;

create table if not exists public.mochy_bridge_devices (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  device_name text not null default 'Android device'
    check (char_length(device_name) between 1 and 48),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.mochy_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  track_title text not null check (char_length(track_title) between 1 and 180),
  artist text not null default '' check (char_length(artist) <= 180),
  album text not null default '' check (char_length(album) <= 180),
  playback_state text not null check (playback_state in ('playing', 'paused', 'buffering')),
  duration_ms bigint not null default 0 check (duration_ms between 0 and 86400000),
  position_ms bigint not null default 0 check (position_ms between 0 and 86400000),
  artwork_url text,
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists mochy_presence_expiry_idx
  on public.mochy_presence (expires_at);

alter table public.mochy_presence_settings enable row level security;
alter table public.mochy_bridge_pairings enable row level security;
alter table public.mochy_bridge_devices enable row level security;
alter table public.mochy_presence enable row level security;

revoke all privileges on table
  public.mochy_presence_settings,
  public.mochy_bridge_pairings,
  public.mochy_bridge_devices,
  public.mochy_presence
from anon, authenticated;

grant select on table public.mochy_presence to anon, authenticated;

-- Service-role-only tables: neither browser clients nor anonymous visitors can read credentials or pairing hashes.
drop policy if exists "mochy_presence_settings_server_only" on public.mochy_presence_settings;
drop policy if exists "mochy_bridge_pairings_server_only" on public.mochy_bridge_pairings;
drop policy if exists "mochy_bridge_devices_server_only" on public.mochy_bridge_devices;
drop policy if exists "mochy_presence_visible_to_owner_friends_or_everyone" on public.mochy_presence;

create or replace function public.can_view_mochy_presence(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.uid() = p_user_id
    or exists (
      select 1
      from public.mochy_presence_settings s
      where s.user_id = p_user_id
        and s.enabled = true
        and (
          s.visibility = 'everyone'
          or (
            s.visibility = 'friends'
            and auth.uid() is not null
            and exists (
              select 1
              from public.friendships f
              where f.status = 'accepted'
                and (
                  (f.requester_id = auth.uid() and f.addressee_id = p_user_id)
                  or (f.addressee_id = auth.uid() and f.requester_id = p_user_id)
                )
            )
          )
        )
    );
$$;

revoke all on function public.can_view_mochy_presence(uuid) from public;
grant execute on function public.can_view_mochy_presence(uuid) to anon, authenticated;

create policy "mochy_presence_visible_to_owner_friends_or_everyone"
  on public.mochy_presence for select to anon, authenticated
  using (
    expires_at > now()
    and public.can_view_mochy_presence(user_id)
  );

commit;
