-- MIZAKI: security hardening + chat core (servers, channels, roles, messages)
-- Date: 2026-12-04
--
-- SAFE FOR THE EXISTING PRODUCTION DATABASE.
--   * Additive only: no tables are dropped, no rows are deleted or rewritten.
--   * Runs inside a single transaction. If any statement fails, nothing is applied.
--   * Re-runnable: every statement is idempotent.
--
-- How to apply: Supabase Dashboard > SQL Editor > paste this whole file > Run.
--
-- Free-tier notes:
--   * Everything here fits the Supabase free plan (Postgres, RLS, Realtime).
--   * Realtime "postgres_changes" is used for live messages. No paid add-ons.

begin;

-- ---------------------------------------------------------------------------
-- 1. SECURITY: stop clients from writing server-controlled profile columns
-- ---------------------------------------------------------------------------
-- Before this migration, any signed-in user could PATCH their own profile row and
-- set roblox_user_id / roblox_username / roblox_verified_at to ANY Roblox account,
-- skipping verification (and then collecting that account's badge achievements).
-- Only the Worker (service role) may write those columns. Column-level privileges
-- are enforced by Postgres itself, on top of row-level security.

revoke insert, update on table public.profiles from authenticated;

grant insert (id, username, display_name, bio, avatar_url, banner_url)
  on table public.profiles to authenticated;

-- "id" is listed because supabase-js upsert() emits "ON CONFLICT ... SET id = ...".
-- The existing RLS policy (auth.uid() = id) still prevents changing it to anyone else's.
grant update (id, username, display_name, bio, avatar_url, banner_url, updated_at)
  on table public.profiles to authenticated;

-- Column used by the Worker's scheduled Roblox badge sweep to work through users
-- in small batches (free Workers plans allow only a few outbound requests per run).
alter table public.profiles
  add column if not exists roblox_badges_checked_at timestamptz;

create index if not exists profiles_roblox_sweep_idx
  on public.profiles (roblox_badges_checked_at asc nulls first)
  where roblox_user_id is not null;

-- ---------------------------------------------------------------------------
-- 2. SECURITY: verification records are created by the Worker only
-- ---------------------------------------------------------------------------
-- Before this migration a user could INSERT their own verification row with an
-- empty code for someone else's Roblox ID. The confirm step checks that the code
-- appears in the Roblox profile description, and "" is contained in every string.
-- The frontend never touches this table directly (it uses /api/roblox/verification/*).

revoke all privileges on table public.roblox_link_verifications from anon, authenticated;

drop policy if exists "Create own Roblox verification" on public.roblox_link_verifications;
drop policy if exists "Delete own Roblox verification" on public.roblox_link_verifications;
drop policy if exists "Read own Roblox verification" on public.roblox_link_verifications;

-- Defense in depth: codes must look like the ones the Worker generates.
-- NOT VALID = enforced for new rows without scanning or failing on old rows.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'roblox_link_verifications_code_format'
      and conrelid = 'public.roblox_link_verifications'::regclass
  ) then
    alter table public.roblox_link_verifications
      add constraint roblox_link_verifications_code_format
      check (verification_code ~ '^MIZAKI-[0-9A-F]{12}$') not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. CHAT: tables
-- ---------------------------------------------------------------------------

create table if not exists public.servers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 40),
  description text not null default '' check (char_length(description) <= 200),
  icon_url text,
  owner_id uuid not null references auth.users(id) on delete cascade,
  is_public boolean not null default true,
  invite_code text not null unique
    default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  created_at timestamptz not null default now()
);

create index if not exists servers_owner_idx on public.servers (owner_id);
create index if not exists servers_public_idx on public.servers (created_at desc) where is_public;

create table if not exists public.server_roles (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 24),
  color text not null default '#9ca3af' check (color ~ '^#[0-9a-fA-F]{6}$'),
  position integer not null default 0 check (position between 0 and 1000),
  is_default boolean not null default false,
  can_manage_channels boolean not null default false,
  can_manage_members boolean not null default false,
  can_manage_roles boolean not null default false,
  can_delete_messages boolean not null default false,
  can_manage_server boolean not null default false,
  created_at timestamptz not null default now(),
  unique (server_id, name)
);

create unique index if not exists server_roles_one_default_idx
  on public.server_roles (server_id) where is_default;

create table if not exists public.server_members (
  server_id uuid not null references public.servers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid references public.server_roles(id) on delete set null,
  joined_at timestamptz not null default now(),
  primary key (server_id, user_id)
);

create index if not exists server_members_user_idx on public.server_members (user_id);

create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.servers(id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9][a-z0-9-]{0,29}$'),
  topic text not null default '' check (char_length(topic) <= 120),
  kind text not null default 'text' check (kind in ('text')),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (server_id, name)
);

create index if not exists channels_server_idx on public.channels (server_id, position);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  channel_id uuid not null references public.channels(id) on delete cascade,
  server_id uuid not null references public.servers(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 2000),
  reply_to bigint references public.messages(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);

create index if not exists messages_channel_idx on public.messages (channel_id, id desc);
create index if not exists messages_author_recent_idx on public.messages (author_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. CHAT: helper functions (SECURITY DEFINER so policies never recurse)
-- ---------------------------------------------------------------------------

create or replace function public.is_server_member(p_server uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.server_members m
    where m.server_id = p_server and m.user_id = auth.uid()
  );
$$;

create or replace function public.server_owner(p_server uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.owner_id from public.servers s where s.id = p_server;
$$;

create or replace function public.has_server_perm(p_server uuid, p_perm text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  -- The server owner implicitly has every permission.
  if public.server_owner(p_server) = auth.uid() then
    return true;
  end if;

  return exists (
    select 1
    from public.server_members m
    join public.server_roles r on r.id = m.role_id
    where m.server_id = p_server
      and m.user_id = auth.uid()
      and case p_perm
        when 'manage_channels' then r.can_manage_channels
        when 'manage_members'  then r.can_manage_members
        when 'manage_roles'    then r.can_manage_roles
        when 'delete_messages' then r.can_delete_messages
        when 'manage_server'   then r.can_manage_server
        else false
      end
  );
end;
$$;

-- Rank used for "who outranks whom". The owner outranks everyone; everybody else
-- ranks by the position of their role (no role counts as 0, like the default role).
create or replace function public.member_rank(p_server uuid, p_user uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case
    when s.owner_id = p_user then 2147483647
    else coalesce((
      select r.position
      from public.server_members m
      join public.server_roles r on r.id = m.role_id
      where m.server_id = p_server and m.user_id = p_user
    ), 0)
  end
  from public.servers s
  where s.id = p_server;
$$;

revoke all on function public.is_server_member(uuid) from public, anon;
revoke all on function public.server_owner(uuid) from public, anon;
revoke all on function public.has_server_perm(uuid, text) from public, anon;
revoke all on function public.member_rank(uuid, uuid) from public, anon;
grant execute on function public.is_server_member(uuid) to authenticated;
grant execute on function public.server_owner(uuid) to authenticated;
grant execute on function public.has_server_perm(uuid, text) to authenticated;
grant execute on function public.member_rank(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. CHAT: triggers
-- ---------------------------------------------------------------------------

-- Messages: derive server_id from the channel (never trust the client), and apply
-- a light anti-spam limit so one user cannot flood the free-tier database.
create or replace function public.messages_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_server uuid;
begin
  select c.server_id into v_server from public.channels c where c.id = new.channel_id;

  if v_server is null then
    raise exception 'Channel not found.' using errcode = 'P0001';
  end if;

  new.server_id := v_server;
  new.content := btrim(new.content);
  new.created_at := now();
  new.edited_at := null;

  if exists (
    select 1 from public.messages m
    where m.author_id = new.author_id
      and m.created_at > now() - interval '700 milliseconds'
  ) then
    raise exception 'You are sending messages too quickly.' using errcode = 'P0001';
  end if;

  -- A reply must point at a message in the same channel.
  if new.reply_to is not null and not exists (
    select 1 from public.messages r
    where r.id = new.reply_to and r.channel_id = new.channel_id
  ) then
    new.reply_to := null;
  end if;

  return new;
end;
$$;

drop trigger if exists messages_before_insert on public.messages;
create trigger messages_before_insert
  before insert on public.messages
  for each row execute function public.messages_before_insert();

create or replace function public.messages_before_update()
returns trigger
language plpgsql
as $$
begin
  new.content := btrim(new.content);
  if new.content is distinct from old.content then
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;

drop trigger if exists messages_before_update on public.messages;
create trigger messages_before_update
  before update on public.messages
  for each row execute function public.messages_before_update();

-- Roles: the default role cannot be deleted (it is what new members receive).
create or replace function public.server_roles_protect_default()
returns trigger
language plpgsql
as $$
begin
  if old.is_default then
    raise exception 'The default role cannot be deleted.' using errcode = 'P0001';
  end if;
  return old;
end;
$$;

drop trigger if exists server_roles_protect_default on public.server_roles;
create trigger server_roles_protect_default
  before delete on public.server_roles
  for each row execute function public.server_roles_protect_default();

-- Roles: nobody can create, edit or delete a role ranked at or above their own, and
-- nobody can hand out a permission they do not hold. The owner is exempt, and so are
-- trusted back-end calls (service role / SQL editor), which have no signed-in user.
create or replace function public.server_roles_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_server uuid := coalesce(new.server_id, old.server_id);
  v_rank integer;
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_perm text;
begin
  if v_actor is null or v_actor = public.server_owner(v_server) then
    return coalesce(new, old);
  end if;

  v_rank := public.member_rank(v_server, v_actor);

  if tg_op in ('UPDATE', 'DELETE') and old.position >= v_rank then
    raise exception 'You can only change roles ranked below your own.' using errcode = 'P0001';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  if new.position >= v_rank then
    raise exception 'Roles must be ranked below your own.' using errcode = 'P0001';
  end if;

  foreach v_perm in array array['manage_channels', 'manage_members', 'manage_roles',
                                'delete_messages', 'manage_server'] loop
    if coalesce((to_jsonb(new) ->> ('can_' || v_perm))::boolean, false)
       and not coalesce((v_old ->> ('can_' || v_perm))::boolean, false)
       and not public.has_server_perm(v_server, v_perm) then
      raise exception 'You cannot give out a permission you do not have.' using errcode = 'P0001';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists server_roles_guard on public.server_roles;
create trigger server_roles_guard
  before insert or update or delete on public.server_roles
  for each row execute function public.server_roles_guard();

-- Members: role changes follow the same ranking. You can only change someone ranked
-- below you, and only to a role ranked below you. The owner's role is fixed.
create or replace function public.server_members_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_owner uuid := public.server_owner(old.server_id);
  v_rank integer;
begin
  if v_actor is null or new.role_id is not distinct from old.role_id then
    return new;
  end if;

  if old.user_id = v_owner then
    raise exception 'The owner''s role cannot be changed.' using errcode = 'P0001';
  end if;

  if v_actor = v_owner then
    return new;
  end if;

  v_rank := public.member_rank(old.server_id, v_actor);

  if public.member_rank(old.server_id, old.user_id) >= v_rank then
    raise exception 'You can only change roles of members ranked below you.' using errcode = 'P0001';
  end if;

  if coalesce((select r.position from public.server_roles r where r.id = new.role_id), 0) >= v_rank then
    raise exception 'You can only assign roles ranked below your own.' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists server_members_before_update on public.server_members;
create trigger server_members_before_update
  before update on public.server_members
  for each row execute function public.server_members_before_update();

-- ---------------------------------------------------------------------------
-- 6. CHAT: row-level security
-- ---------------------------------------------------------------------------

alter table public.servers enable row level security;
alter table public.server_roles enable row level security;
alter table public.server_members enable row level security;
alter table public.channels enable row level security;
alter table public.messages enable row level security;

revoke all privileges on table
  public.servers, public.server_roles, public.server_members,
  public.channels, public.messages
from anon, authenticated;

-- servers
grant select on public.servers to authenticated;
grant update (name, description, icon_url, is_public) on public.servers to authenticated;
grant delete on public.servers to authenticated;

drop policy if exists "servers_select" on public.servers;
create policy "servers_select" on public.servers for select to authenticated
  using (is_public or owner_id = auth.uid() or public.is_server_member(id));

drop policy if exists "servers_update" on public.servers;
create policy "servers_update" on public.servers for update to authenticated
  using (public.has_server_perm(id, 'manage_server'))
  with check (public.has_server_perm(id, 'manage_server'));

drop policy if exists "servers_delete" on public.servers;
create policy "servers_delete" on public.servers for delete to authenticated
  using (owner_id = auth.uid());

-- server_roles
grant select on public.server_roles to authenticated;
grant insert (server_id, name, color, position, can_manage_channels, can_manage_members,
              can_manage_roles, can_delete_messages, can_manage_server)
  on public.server_roles to authenticated;
grant update (name, color, position, can_manage_channels, can_manage_members,
              can_manage_roles, can_delete_messages, can_manage_server)
  on public.server_roles to authenticated;
grant delete on public.server_roles to authenticated;

drop policy if exists "server_roles_select" on public.server_roles;
create policy "server_roles_select" on public.server_roles for select to authenticated
  using (public.is_server_member(server_id) or public.server_owner(server_id) = auth.uid());

drop policy if exists "server_roles_insert" on public.server_roles;
create policy "server_roles_insert" on public.server_roles for insert to authenticated
  with check (public.has_server_perm(server_id, 'manage_roles') and is_default = false);

drop policy if exists "server_roles_update" on public.server_roles;
create policy "server_roles_update" on public.server_roles for update to authenticated
  using (public.has_server_perm(server_id, 'manage_roles'))
  with check (public.has_server_perm(server_id, 'manage_roles'));

drop policy if exists "server_roles_delete" on public.server_roles;
create policy "server_roles_delete" on public.server_roles for delete to authenticated
  using (public.has_server_perm(server_id, 'manage_roles'));

-- server_members (joining happens through join_server()/create_server() only)
grant select on public.server_members to authenticated;
grant update (role_id) on public.server_members to authenticated;
grant delete on public.server_members to authenticated;

drop policy if exists "server_members_select" on public.server_members;
create policy "server_members_select" on public.server_members for select to authenticated
  using (public.is_server_member(server_id));

drop policy if exists "server_members_update" on public.server_members;
create policy "server_members_update" on public.server_members for update to authenticated
  using (public.has_server_perm(server_id, 'manage_roles'))
  with check (
    public.has_server_perm(server_id, 'manage_roles')
    and (
      role_id is null
      or exists (
        select 1 from public.server_roles r
        where r.id = role_id and r.server_id = server_members.server_id
      )
    )
  );

drop policy if exists "server_members_delete" on public.server_members;
create policy "server_members_delete" on public.server_members for delete to authenticated
  using (
    user_id <> public.server_owner(server_id)
    and (
      user_id = auth.uid()
      or (
        public.has_server_perm(server_id, 'manage_members')
        and public.member_rank(server_id, auth.uid()) > public.member_rank(server_id, user_id)
      )
    )
  );

-- channels
grant select on public.channels to authenticated;
grant insert (server_id, name, topic, position) on public.channels to authenticated;
grant update (name, topic, position) on public.channels to authenticated;
grant delete on public.channels to authenticated;

drop policy if exists "channels_select" on public.channels;
create policy "channels_select" on public.channels for select to authenticated
  using (public.is_server_member(server_id));

drop policy if exists "channels_insert" on public.channels;
create policy "channels_insert" on public.channels for insert to authenticated
  with check (public.has_server_perm(server_id, 'manage_channels'));

drop policy if exists "channels_update" on public.channels;
create policy "channels_update" on public.channels for update to authenticated
  using (public.has_server_perm(server_id, 'manage_channels'))
  with check (public.has_server_perm(server_id, 'manage_channels'));

drop policy if exists "channels_delete" on public.channels;
create policy "channels_delete" on public.channels for delete to authenticated
  using (public.has_server_perm(server_id, 'manage_channels'));

-- messages
grant select on public.messages to authenticated;
grant insert (channel_id, author_id, content, reply_to) on public.messages to authenticated;
grant update (content) on public.messages to authenticated;
grant delete on public.messages to authenticated;

drop policy if exists "messages_select" on public.messages;
create policy "messages_select" on public.messages for select to authenticated
  using (public.is_server_member(server_id));

drop policy if exists "messages_insert" on public.messages;
create policy "messages_insert" on public.messages for insert to authenticated
  with check (author_id = auth.uid() and public.is_server_member(server_id));

drop policy if exists "messages_update" on public.messages;
create policy "messages_update" on public.messages for update to authenticated
  using (author_id = auth.uid() and public.is_server_member(server_id))
  with check (author_id = auth.uid() and public.is_server_member(server_id));

drop policy if exists "messages_delete" on public.messages;
create policy "messages_delete" on public.messages for delete to authenticated
  using (
    author_id = auth.uid()
    or public.has_server_perm(server_id, 'delete_messages')
  );

-- ---------------------------------------------------------------------------
-- 7. CHAT: RPCs (the only way to create or join a server)
-- ---------------------------------------------------------------------------

create or replace function public.create_server(
  p_name text,
  p_description text default '',
  p_is_public boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_server uuid;
  v_owner_role uuid;
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  if (select count(*) from public.servers where owner_id = v_uid) >= 5 then
    raise exception 'You can own up to 5 servers.' using errcode = 'P0001';
  end if;

  insert into public.servers (name, description, owner_id, is_public)
  values (btrim(p_name), coalesce(btrim(p_description), ''), v_uid, coalesce(p_is_public, true))
  returning id into v_server;

  insert into public.server_roles (server_id, name, color, position, is_default)
  values (v_server, 'Member', '#9ca3af', 0, true);

  insert into public.server_roles
    (server_id, name, color, position, can_manage_members, can_delete_messages)
  values (v_server, 'Moderator', '#78b7ff', 1, true, true);

  insert into public.server_roles
    (server_id, name, color, position, can_manage_channels, can_manage_members,
     can_manage_roles, can_delete_messages, can_manage_server)
  values (v_server, 'Admin', '#b8a2ff', 2, true, true, true, true, true);

  insert into public.server_roles
    (server_id, name, color, position, can_manage_channels, can_manage_members,
     can_manage_roles, can_delete_messages, can_manage_server)
  values (v_server, 'Owner', '#f0ad76', 3, true, true, true, true, true)
  returning id into v_owner_role;

  insert into public.server_members (server_id, user_id, role_id)
  values (v_server, v_uid, v_owner_role);

  insert into public.channels (server_id, name, topic, position) values
    (v_server, 'general', 'Say hello and meet the community.', 0),
    (v_server, 'game-talk', 'Games, updates and what you are playing.', 1);

  return v_server;
end;
$$;

create or replace function public.join_server(p_invite text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_server uuid;
  v_role uuid;
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  select s.id into v_server
  from public.servers s
  where s.invite_code = lower(btrim(p_invite));

  if v_server is null then
    raise exception 'That invite is not valid.' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.server_members m where m.server_id = v_server and m.user_id = v_uid
  ) then
    return v_server;
  end if;

  if (select count(*) from public.server_members where user_id = v_uid) >= 50 then
    raise exception 'You can join up to 50 servers.' using errcode = 'P0001';
  end if;

  select r.id into v_role
  from public.server_roles r
  where r.server_id = v_server and r.is_default;

  insert into public.server_members (server_id, user_id, role_id)
  values (v_server, v_uid, v_role);

  return v_server;
end;
$$;

create or replace function public.rotate_invite_code(p_server uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
begin
  if not public.has_server_perm(p_server, 'manage_server') then
    raise exception 'You do not have permission to do that.' using errcode = '42501';
  end if;

  update public.servers set invite_code = v_code where id = p_server;
  return v_code;
end;
$$;

revoke all on function public.create_server(text, text, boolean) from public, anon;
revoke all on function public.join_server(text) from public, anon;
revoke all on function public.rotate_invite_code(uuid) from public, anon;
grant execute on function public.create_server(text, text, boolean) to authenticated;
grant execute on function public.join_server(text) to authenticated;
grant execute on function public.rotate_invite_code(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. REALTIME: broadcast new/edited/deleted messages (respects RLS)
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'messages'
     ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

commit;
