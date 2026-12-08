-- MIZAKI Settings, Profile Studio and account-change safeguards.
-- Additive migration for the existing production database.

begin;

alter table public.profiles
  add column if not exists profile_appearance jsonb not null default '{}'::jsonb,
  add column if not exists email_changed_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_profile_appearance_object'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_profile_appearance_object
      check (jsonb_typeof(profile_appearance) = 'object');
  end if;
end;
$$;

-- Username changes must pass through the Worker, which verifies the current password.
-- This blocks direct browser/PostgREST updates to username.
create or replace function public.guard_profile_username_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.username is distinct from old.username
     and coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Username changes must be verified by MIZAKI.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_username_requires_reauthentication on public.profiles;
create trigger profiles_username_requires_reauthentication
before update of username on public.profiles
for each row execute function public.guard_profile_username_change();

-- Enforce the 30-day cooldown at the Auth database boundary, not in the UI.
create or replace function public.enforce_email_change_cooldown()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last_change timestamptz;
begin
  if new.email is distinct from old.email then
    select email_changed_at
      into v_last_change
      from public.profiles
      where id = new.id
      for update;

    if v_last_change is not null
       and now() - v_last_change < interval '30 days' then
      raise exception 'Email changes are available once every 30 days.'
        using errcode = '22023';
    end if;

    update public.profiles
      set email_changed_at = now(),
          updated_at = now()
      where id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists mizaki_email_change_cooldown on auth.users;
create trigger mizaki_email_change_cooldown
before update of email on auth.users
for each row execute function public.enforce_email_change_cooldown();

-- A conservative text safety filter for public profile fields.
-- This is only one layer; it is not an image/GIF classifier.
create or replace function public.reject_explicit_profile_text()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_text text;
begin
  v_text := coalesce(new.display_name, '') || ' ' || coalesce(new.bio, '');

  if v_text ~* E'\\m(porn|hentai|nudes?|nudity|nsfw|lewd|ecchi|rule.?34|xxx|onlyfans|blowjob|handjob|cumshot|deepthroat|orgasm|sexual[ -]?content|rape[ -]?fantasy)\\M' then
    raise exception 'This profile text is not allowed on MIZAKI.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_reject_explicit_text on public.profiles;
create trigger profiles_reject_explicit_text
before insert or update of display_name, bio on public.profiles
for each row execute function public.reject_explicit_profile_text();


-- Avatar/banner files stay private in a review bucket until an Owner/Admin approves them.
create table if not exists public.profile_media_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  media_type text not null check (media_type in ('avatar', 'banner')),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists profile_media_reviews_pending_idx
  on public.profile_media_reviews (status, created_at)
  where status = 'pending';

alter table public.profile_media_reviews enable row level security;
revoke all privileges on table public.profile_media_reviews from anon, authenticated;
grant all privileges on table public.profile_media_reviews to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-media-review',
  'profile-media-review',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- All new profile media must go through the Worker and the private review queue.
drop policy if exists "MIZAKI media upload own" on storage.objects;
drop policy if exists "MIZAKI media review uploads only" on storage.objects;
create policy "MIZAKI media review uploads only"
  on storage.objects for insert to authenticated
  with check (false);

create or replace function public.guard_profile_media_publication()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Direct profile inserts with a public media URL are blocked as well as updates.
  if tg_op = 'INSERT' then
    if (new.avatar_url is not null or new.banner_url is not null)
       and coalesce(auth.role(), '') <> 'service_role'
       and current_user not in ('postgres', 'supabase_admin') then
      raise exception 'Profile media must be approved by MIZAKI before publishing.'
        using errcode = '42501';
    end if;
  elsif (
    (new.avatar_url is distinct from old.avatar_url and new.avatar_url is not null)
    or
    (new.banner_url is distinct from old.banner_url and new.banner_url is not null)
  )
  and coalesce(auth.role(), '') <> 'service_role'
  and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Profile media must be approved by MIZAKI before publishing.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_media_requires_review on public.profiles;
drop trigger if exists profiles_media_insert_requires_review on public.profiles;
create trigger profiles_media_insert_requires_review
before insert on public.profiles
for each row execute function public.guard_profile_media_publication();
create trigger profiles_media_requires_review
before update of avatar_url, banner_url on public.profiles
for each row execute function public.guard_profile_media_publication();

commit;
