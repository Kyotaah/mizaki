-- MIZAKI Phase 2.5: shared, privacy-aware activity presence.
-- All reads/writes go through the authenticated Cloudflare Worker. Browser clients
-- cannot query these tables directly, so visibility rules have one enforcement point.

begin;

create table if not exists public.activity_presence_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  visibility text not null default 'friends'
    check (visibility in ('everyone', 'friends', 'nobody')),
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_presence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_key text not null
    check (source_key in ('manual', 'android-usage', 'mochy', 'game-sdk')),
  activity_key text not null
    check (activity_key ~ '^[A-Za-z0-9._:-]{1,64}$'),
  activity_type text not null
    check (activity_type in ('game', 'app', 'music', 'custom')),
  app_id text not null default ''
    check (char_length(app_id) <= 128),
  app_name text not null
    check (char_length(app_name) between 1 and 100),
  details text not null default ''
    check (char_length(details) <= 180),
  state text not null default ''
    check (char_length(state) <= 120),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint activity_presence_source_activity_unique
    unique (user_id, source_key, activity_key)
);

create index if not exists activity_presence_user_updated_idx
  on public.activity_presence (user_id, updated_at desc);
create index if not exists activity_presence_expiry_idx
  on public.activity_presence (expires_at);

alter table public.activity_presence_settings enable row level security;
alter table public.activity_presence enable row level security;

-- The Worker uses the service role after authenticating the member's JWT.
-- No direct anon/authenticated table access: a profile viewer must pass the
-- same visibility check regardless of whether they use Web or Android.
revoke all privileges on table
  public.activity_presence_settings,
  public.activity_presence
from anon, authenticated;

grant all privileges on table
  public.activity_presence_settings,
  public.activity_presence
to service_role;

commit;
