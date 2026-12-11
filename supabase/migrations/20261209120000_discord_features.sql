-- MIZAKI: the rest of the everyday Discord features
-- Additive and idempotent. Adds, all enforced in the database:
--   pinned messages, @mention + reply notifications, message search,
--   server nicknames, slowmode, member timeouts, a moderation audit log,
--   online / idle / do not disturb / invisible status + custom status,
--   and "Seen" receipts for direct messages (with a privacy switch).
-- Typing indicators and who-is-online use Supabase Realtime channels, so they need no tables.

begin;

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------

alter table public.server_members
  add column if not exists nickname text,
  add column if not exists timed_out_until timestamptz;

alter table public.server_members drop constraint if exists server_members_nickname_check;
alter table public.server_members
  add constraint server_members_nickname_check
  check (nickname is null or char_length(btrim(nickname)) between 1 and 32);

alter table public.channels
  add column if not exists slowmode_seconds integer not null default 0;

alter table public.channels drop constraint if exists channels_slowmode_check;
alter table public.channels
  add constraint channels_slowmode_check check (slowmode_seconds between 0 and 21600);

alter table public.profiles
  add column if not exists status text not null default 'online',
  add column if not exists custom_status text not null default '',
  add column if not exists read_receipts boolean not null default true;

alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles
  add constraint profiles_status_check check (status in ('online', 'idle', 'dnd', 'invisible'));

alter table public.profiles drop constraint if exists profiles_custom_status_check;
alter table public.profiles
  add constraint profiles_custom_status_check check (char_length(custom_status) <= 80);

-- When someone last opened a conversation while read receipts were switched on.
-- It is only ever written while the switch is on, so it can be shown to the other person safely.
alter table public.dm_participants
  add column if not exists seen_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Audit log (written only by triggers and RPCs below, read by server managers)
-- ---------------------------------------------------------------------------

create table if not exists public.server_audit_log (
  id bigint generated always as identity primary key,
  server_id uuid not null references public.servers(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 3 and 40),
  target_user uuid references auth.users(id) on delete set null,
  target_label text not null default '' check (char_length(target_label) <= 80),
  detail text not null default '' check (char_length(detail) <= 200),
  created_at timestamptz not null default now()
);

create index if not exists server_audit_log_server_idx
  on public.server_audit_log (server_id, id desc);

alter table public.server_audit_log enable row level security;
revoke all privileges on table public.server_audit_log from anon, authenticated;
grant select on public.server_audit_log to authenticated;

drop policy if exists "server_audit_log_select" on public.server_audit_log;
create policy "server_audit_log_select" on public.server_audit_log for select to authenticated
  using (public.has_server_perm(server_id, 'manage_server'));

-- Internal helper: nobody calls this directly. It also keeps the log small (90 days).
create or replace function public.audit_write(
  p_server uuid,
  p_action text,
  p_target_user uuid default null,
  p_target_label text default '',
  p_detail text default ''
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- No signed-in actor (system work) or the server is already gone (cascade delete): nothing to log.
  if auth.uid() is null or not exists (select 1 from public.servers s where s.id = p_server) then
    return;
  end if;

  -- The default roles and channel made while a server is being created are not news.
  if p_action in ('role_create', 'channel_create')
     and exists (select 1 from public.servers s where s.id = p_server and s.created_at > now() - interval '10 seconds') then
    return;
  end if;

  insert into public.server_audit_log (server_id, actor_id, action, target_user, target_label, detail)
  values (
    p_server,
    auth.uid(),
    p_action,
    (select u.id from auth.users u where u.id = p_target_user),
    left(coalesce(p_target_label, ''), 80),
    left(coalesce(p_detail, ''), 200)
  );

  delete from public.server_audit_log
   where server_id = p_server and created_at < now() - interval '90 days';
end;
$$;
revoke all on function public.audit_write(uuid, text, uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Pinned messages
-- ---------------------------------------------------------------------------

create table if not exists public.message_pins (
  message_id bigint primary key references public.messages(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  server_id uuid not null references public.servers(id) on delete cascade,
  pinned_by uuid references auth.users(id) on delete set null,
  pinned_at timestamptz not null default now()
);

create index if not exists message_pins_channel_idx on public.message_pins (channel_id, pinned_at desc);

alter table public.message_pins enable row level security;
revoke all privileges on table public.message_pins from anon, authenticated;
grant select on public.message_pins to authenticated;

drop policy if exists "message_pins_select" on public.message_pins;
create policy "message_pins_select" on public.message_pins for select to authenticated
  using (public.is_server_member(server_id));

create or replace function public.set_message_pin(p_message bigint, p_pinned boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_msg public.messages%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  select * into v_msg from public.messages m where m.id = p_message;
  if not found or not public.is_server_member(v_msg.server_id) then
    raise exception 'Message not found.' using errcode = 'P0001';
  end if;

  if not public.has_server_perm(v_msg.server_id, 'delete_messages') then
    raise exception 'You need the delete messages permission to pin.' using errcode = '42501';
  end if;

  if coalesce(p_pinned, true) then
    if exists (select 1 from public.message_pins p where p.message_id = p_message) then
      return;
    end if;
    if (select count(*) from public.message_pins p where p.channel_id = v_msg.channel_id) >= 50 then
      raise exception 'This channel already has 50 pinned messages. Unpin one first.' using errcode = 'P0001';
    end if;
    insert into public.message_pins (message_id, channel_id, server_id, pinned_by)
    values (v_msg.id, v_msg.channel_id, v_msg.server_id, auth.uid());
    perform public.audit_write(v_msg.server_id, 'message_pin', v_msg.author_id, '', left(v_msg.content, 80));
  else
    delete from public.message_pins p where p.message_id = p_message;
    if found then
      perform public.audit_write(v_msg.server_id, 'message_unpin', v_msg.author_id, '', left(v_msg.content, 80));
    end if;
  end if;
end;
$$;
revoke all on function public.set_message_pin(bigint, boolean) from public, anon;
grant execute on function public.set_message_pin(bigint, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Nicknames
-- ---------------------------------------------------------------------------

create or replace function public.set_member_nickname(p_server uuid, p_user uuid, p_nickname text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_nick text := nullif(btrim(coalesce(p_nickname, '')), '');
begin
  if v_actor is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;
  if not public.is_server_member(p_server) then
    raise exception 'Join this server first.' using errcode = '42501';
  end if;
  if v_nick is not null and char_length(v_nick) > 32 then
    raise exception 'Nicknames can be up to 32 characters.' using errcode = '22023';
  end if;

  if p_user is distinct from v_actor then
    if not public.has_server_perm(p_server, 'manage_members') then
      raise exception 'You need the manage members permission to change other nicknames.' using errcode = '42501';
    end if;
    if public.server_owner(p_server) <> v_actor
       and public.member_rank(p_server, p_user) >= public.member_rank(p_server, v_actor) then
      raise exception 'You can only change nicknames of members ranked below you.' using errcode = '42501';
    end if;
  end if;

  update public.server_members m set nickname = v_nick
   where m.server_id = p_server and m.user_id = p_user;
  if not found then
    raise exception 'That person is not in this server.' using errcode = 'P0001';
  end if;

  if p_user is distinct from v_actor then
    perform public.audit_write(p_server, 'nickname_change', p_user, coalesce(v_nick, ''), '');
  end if;
end;
$$;
revoke all on function public.set_member_nickname(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_nickname(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Slowmode
-- ---------------------------------------------------------------------------

create or replace function public.set_channel_slowmode(p_channel uuid, p_seconds integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_server uuid;
  v_name text;
begin
  select c.server_id, c.name into v_server, v_name from public.channels c where c.id = p_channel;
  if v_server is null or not public.has_server_perm(v_server, 'manage_channels') then
    raise exception 'You need the manage channels permission.' using errcode = '42501';
  end if;
  if p_seconds is null or p_seconds < 0 or p_seconds > 21600 then
    raise exception 'Slowmode can be 0 to 21600 seconds.' using errcode = '22023';
  end if;

  update public.channels set slowmode_seconds = p_seconds where id = p_channel;
  perform public.audit_write(v_server, 'slowmode_change', null, '#' || v_name,
    case when p_seconds = 0 then 'off' else p_seconds::text || 's' end);
end;
$$;
revoke all on function public.set_channel_slowmode(uuid, integer) from public, anon;
grant execute on function public.set_channel_slowmode(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Timeouts
-- ---------------------------------------------------------------------------

create or replace function public.timeout_member(p_server uuid, p_user uuid, p_minutes integer)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_until timestamptz;
begin
  if v_actor is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;
  if not public.has_server_perm(p_server, 'manage_members') then
    raise exception 'You need the manage members permission.' using errcode = '42501';
  end if;
  if p_user = v_actor then
    raise exception 'You cannot time yourself out.' using errcode = 'P0001';
  end if;
  if p_user = public.server_owner(p_server) then
    raise exception 'The server owner cannot be timed out.' using errcode = '42501';
  end if;
  if public.server_owner(p_server) <> v_actor
     and public.member_rank(p_server, p_user) >= public.member_rank(p_server, v_actor) then
    raise exception 'You can only time out members ranked below you.' using errcode = '42501';
  end if;
  if p_minutes is null or p_minutes < 0 or p_minutes > 40320 then
    raise exception 'A timeout can last up to 28 days.' using errcode = '22023';
  end if;

  v_until := case when p_minutes = 0 then null else now() + make_interval(mins => p_minutes) end;

  update public.server_members m set timed_out_until = v_until
   where m.server_id = p_server and m.user_id = p_user;
  if not found then
    raise exception 'That person is not in this server.' using errcode = 'P0001';
  end if;

  perform public.audit_write(p_server,
    case when v_until is null then 'timeout_remove' else 'timeout_add' end,
    p_user, '', case when v_until is null then '' else p_minutes::text || ' min' end);
  return v_until;
end;
$$;
revoke all on function public.timeout_member(uuid, uuid, integer) from public, anon;
grant execute on function public.timeout_member(uuid, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Enforce timeouts and slowmode when a message is sent
--    Runs after messages_before_insert (which sets server_id) and before attachment checks.
-- ---------------------------------------------------------------------------

create or replace function public.messages_enforce_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_until timestamptz;
  v_slow integer;
  v_last timestamptz;
  v_wait integer;
begin
  select m.timed_out_until into v_until
    from public.server_members m
   where m.server_id = new.server_id and m.user_id = new.author_id;

  if v_until is not null and v_until > now() then
    raise exception 'You are timed out and cannot send messages right now.' using errcode = '42501';
  end if;

  select c.slowmode_seconds into v_slow from public.channels c where c.id = new.channel_id;

  if coalesce(v_slow, 0) > 0
     and not (
       public.server_owner(new.server_id) = new.author_id
       or public.has_server_perm(new.server_id, 'manage_channels')
       or public.has_server_perm(new.server_id, 'delete_messages')
     ) then
    select max(m.created_at) into v_last
      from public.messages m
     where m.channel_id = new.channel_id and m.author_id = new.author_id;

    if v_last is not null and v_last > now() - make_interval(secs => v_slow) then
      v_wait := greatest(1, ceil(extract(epoch from (v_last + make_interval(secs => v_slow) - now())))::integer);
      raise exception 'Slowmode is on. You can send another message in % seconds.', v_wait
        using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists messages_enforce_limits on public.messages;
create trigger messages_enforce_limits
  before insert on public.messages
  for each row execute function public.messages_enforce_limits();

-- ---------------------------------------------------------------------------
-- 8. Notifications: @mentions, @everyone and replies
-- ---------------------------------------------------------------------------

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('mention', 'reply', 'everyone')),
  server_id uuid not null references public.servers(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  message_id bigint not null references public.messages(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  preview text not null default '' check (char_length(preview) <= 140),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, message_id)
);

create index if not exists notifications_user_idx on public.notifications (user_id, id desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
revoke all privileges on table public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;

drop policy if exists "notifications_select" on public.notifications;
create policy "notifications_select" on public.notifications for select to authenticated
  using (user_id = auth.uid());

create or replace function public.messages_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_preview text := left(regexp_replace(new.content, '\s+', ' ', 'g'), 140);
  v_reply_author uuid;
begin
  -- @username mentions (up to 20 people per message), only people who are in this server.
  insert into public.notifications (user_id, kind, server_id, channel_id, message_id, actor_id, preview)
  select distinct p.id, 'mention', new.server_id, new.channel_id, new.id, new.author_id, v_preview
    from (
      select distinct lower(t[1]) as uname
        from regexp_matches(new.content, '(?:^|[^A-Za-z0-9_])@([A-Za-z0-9_]{3,24})', 'g') as t
       limit 20
    ) names
    join public.profiles p on lower(p.username) = names.uname
    join public.server_members sm on sm.server_id = new.server_id and sm.user_id = p.id
   where p.id <> new.author_id
  on conflict (user_id, message_id) do nothing;

  -- @everyone, only for people who can manage the server (capped at 500 members).
  if new.content ~* '(^|[^A-Za-z0-9_])@everyone([^A-Za-z0-9_]|$)'
     and (public.server_owner(new.server_id) = new.author_id
          or public.has_server_perm(new.server_id, 'manage_server')) then
    insert into public.notifications (user_id, kind, server_id, channel_id, message_id, actor_id, preview)
    select sm.user_id, 'everyone', new.server_id, new.channel_id, new.id, new.author_id, v_preview
      from public.server_members sm
     where sm.server_id = new.server_id and sm.user_id <> new.author_id
     limit 500
    on conflict (user_id, message_id) do nothing;
  end if;

  -- Replies tell the author of the message being answered.
  if new.reply_to is not null then
    select r.author_id into v_reply_author from public.messages r where r.id = new.reply_to;
    if v_reply_author is not null and v_reply_author <> new.author_id then
      insert into public.notifications (user_id, kind, server_id, channel_id, message_id, actor_id, preview)
      select v_reply_author, 'reply', new.server_id, new.channel_id, new.id, new.author_id, v_preview
       where exists (select 1 from public.server_members sm
                      where sm.server_id = new.server_id and sm.user_id = v_reply_author)
      on conflict (user_id, message_id) do nothing;
    end if;
  end if;

  return null;
end;
$$;

drop trigger if exists messages_notify on public.messages;
create trigger messages_notify
  after insert on public.messages
  for each row execute function public.messages_notify();

-- Marks some (or all) of my notifications as read, and tidies up anything older than 60 days.
create or replace function public.mark_notifications_read(p_ids bigint[] default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  update public.notifications n set read_at = now()
   where n.user_id = auth.uid() and n.read_at is null
     and (p_ids is null or n.id = any (p_ids));

  delete from public.notifications n
   where n.user_id = auth.uid() and n.created_at < now() - interval '60 days';
end;
$$;
revoke all on function public.mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Search
-- ---------------------------------------------------------------------------

do $$
begin
  begin
    create extension if not exists pg_trgm;
    set local search_path = public, extensions;
    create index if not exists messages_content_trgm_idx
      on public.messages using gin (content gin_trgm_ops);
  exception when others then
    raise notice 'Skipping the search speed-up index (pg_trgm unavailable): %', sqlerrm;
  end;
end $$;

-- Runs with the caller's rights, so the existing messages policy limits results to servers
-- the caller is in.
create or replace function public.search_messages(
  p_server uuid,
  p_query text default '',
  p_channel uuid default null,
  p_author uuid default null,
  p_has text default null,
  p_before bigint default null,
  p_limit integer default 25
) returns setof public.messages
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_pattern text;
begin
  if char_length(v_query) > 100 then
    raise exception 'Search for up to 100 characters.' using errcode = '22023';
  end if;
  if v_query = '' and p_author is null and p_has is null then
    return;
  end if;
  if p_has is not null and p_has not in ('file', 'link') then
    raise exception 'Unknown filter.' using errcode = '22023';
  end if;

  v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
    select m.*
      from public.messages m
     where m.server_id = p_server
       and (p_channel is null or m.channel_id = p_channel)
       and (p_author is null or m.author_id = p_author)
       and (v_query = '' or m.content ilike v_pattern)
       and (p_has is distinct from 'file' or jsonb_array_length(m.attachments) > 0)
       and (p_has is distinct from 'link' or m.content ~* 'https?://')
       and (p_before is null or m.id < p_before)
     order by m.id desc
     limit least(greatest(coalesce(p_limit, 25), 1), 50);
end;
$$;
revoke all on function public.search_messages(uuid, text, uuid, uuid, text, bigint, integer) from public, anon;
grant execute on function public.search_messages(uuid, text, uuid, uuid, text, bigint, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Status, custom status and read receipts
-- ---------------------------------------------------------------------------

-- Every argument is optional; leave one out (null) to keep it as it is. An empty custom
-- status clears it.
create or replace function public.set_my_status(
  p_status text default null,
  p_custom text default null,
  p_read_receipts boolean default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;
  if p_status is not null and p_status not in ('online', 'idle', 'dnd', 'invisible') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  if p_custom is not null and char_length(btrim(p_custom)) > 80 then
    raise exception 'Custom status can be up to 80 characters.' using errcode = '22023';
  end if;

  update public.profiles p
     set status = coalesce(p_status, p.status),
         custom_status = coalesce(btrim(p_custom), p.custom_status),
         read_receipts = coalesce(p_read_receipts, p.read_receipts)
   where p.id = auth.uid();
end;
$$;
revoke all on function public.set_my_status(text, text, boolean) from public, anon;
grant execute on function public.set_my_status(text, text, boolean) to authenticated;

-- Replaces the earlier version: also records "seen" for the other person, but only while
-- my read receipts are on.
create or replace function public.mark_dm_read(p_conversation uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_receipts boolean;
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;
  select coalesce(p.read_receipts, true) into v_receipts from public.profiles p where p.id = auth.uid();
  update public.dm_participants
     set last_read_at = greatest(coalesce(last_read_at, joined_at), now()),
         seen_at = case when coalesce(v_receipts, true) then now() else seen_at end
   where conversation_id = p_conversation and user_id = auth.uid();
end;
$$;
revoke all on function public.mark_dm_read(uuid) from public, anon;
grant execute on function public.mark_dm_read(uuid) to authenticated;

-- When the other person last opened this conversation. Returns nothing unless both of us
-- have read receipts on (the same rule Instagram uses).
create or replace function public.dm_peer_seen(p_conversation uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select p.seen_at
    from public.dm_participants p
   where p.conversation_id = p_conversation
     and p.user_id <> auth.uid()
     and auth.uid() is not null
     and public.is_dm_participant(p_conversation)
     and coalesce((select me.read_receipts from public.profiles me where me.id = auth.uid()), true)
   limit 1;
$$;
revoke all on function public.dm_peer_seen(uuid) from public, anon;
grant execute on function public.dm_peer_seen(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 11. Audit triggers for everyday moderation
-- ---------------------------------------------------------------------------

create or replace function public.audit_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if auth.uid() is not null and auth.uid() <> old.user_id then
      perform public.audit_write(old.server_id, 'member_kick', old.user_id, '', '');
    end if;
    return old;
  end if;

  if new.role_id is distinct from old.role_id then
    perform public.audit_write(new.server_id, 'member_role', new.user_id,
      coalesce((select r.name from public.server_roles r where r.id = new.role_id), 'No role'), '');
  end if;
  return new;
end;
$$;

drop trigger if exists audit_members_delete on public.server_members;
create trigger audit_members_delete
  after delete on public.server_members
  for each row execute function public.audit_members();

drop trigger if exists audit_members_update on public.server_members;
create trigger audit_members_update
  after update of role_id on public.server_members
  for each row execute function public.audit_members();

create or replace function public.audit_channels()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.audit_write(new.server_id, 'channel_create', null, '#' || new.name, '');
    return new;
  elsif tg_op = 'DELETE' then
    perform public.audit_write(old.server_id, 'channel_delete', null, '#' || old.name, '');
    return old;
  end if;

  if new.name is distinct from old.name or new.topic is distinct from old.topic then
    perform public.audit_write(new.server_id, 'channel_update', null, '#' || new.name,
      case when new.name is distinct from old.name then 'renamed from #' || old.name else 'topic changed' end);
  end if;
  return new;
end;
$$;

drop trigger if exists audit_channels on public.channels;
create trigger audit_channels
  after insert or delete or update of name, topic on public.channels
  for each row execute function public.audit_channels();

create or replace function public.audit_roles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.audit_write(new.server_id, 'role_create', null, new.name, '');
    return new;
  elsif tg_op = 'DELETE' then
    perform public.audit_write(old.server_id, 'role_delete', null, old.name, '');
    return old;
  end if;
  perform public.audit_write(new.server_id, 'role_update', null, new.name, '');
  return new;
end;
$$;

drop trigger if exists audit_roles on public.server_roles;
create trigger audit_roles
  after insert or update or delete on public.server_roles
  for each row execute function public.audit_roles();

-- Only deletes that a moderator made on someone else's message are worth logging.
create or replace function public.audit_message_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() <> old.author_id then
    perform public.audit_write(old.server_id, 'message_delete', old.author_id, '', left(old.content, 80));
  end if;
  return old;
end;
$$;

drop trigger if exists audit_message_delete on public.messages;
create trigger audit_message_delete
  after delete on public.messages
  for each row execute function public.audit_message_delete();

create or replace function public.audit_server_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.name is distinct from old.name or new.description is distinct from old.description
     or new.icon_url is distinct from old.icon_url or new.is_public is distinct from old.is_public then
    perform public.audit_write(new.id, 'server_update', null, new.name, '');
  end if;
  return new;
end;
$$;

drop trigger if exists audit_server_update on public.servers;
create trigger audit_server_update
  after update on public.servers
  for each row execute function public.audit_server_update();

-- ---------------------------------------------------------------------------
-- 12. Realtime
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['message_pins', 'notifications', 'dm_participants', 'server_members', 'channels']
    loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

commit;
