-- MIZAKI one-to-one direct messages
begin;

create table if not exists public.dm_conversations (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  is_group boolean not null default false check (is_group = false),
  created_at timestamptz not null default now()
);
create table if not exists public.dm_participants (
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (conversation_id, user_id)
);
create index if not exists dm_participants_user_idx on public.dm_participants(user_id, conversation_id);
create table if not exists public.dm_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 2000),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index if not exists dm_messages_conversation_idx on public.dm_messages(conversation_id, id desc);

create or replace function public.is_dm_participant(p_conversation uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.dm_participants p
    where p.conversation_id = p_conversation and p.user_id = auth.uid()
  );
$$;
revoke all on function public.is_dm_participant(uuid) from public, anon;
grant execute on function public.is_dm_participant(uuid) to authenticated;

alter table public.dm_conversations enable row level security;
alter table public.dm_participants enable row level security;
alter table public.dm_messages enable row level security;
revoke all privileges on table public.dm_conversations, public.dm_participants, public.dm_messages from anon, authenticated;
grant select on public.dm_conversations, public.dm_participants, public.dm_messages to authenticated;
grant insert (conversation_id, author_id, content) on public.dm_messages to authenticated;
grant update (content) on public.dm_messages to authenticated;
grant delete on public.dm_messages to authenticated;

drop policy if exists "dm_conversations_select" on public.dm_conversations;
create policy "dm_conversations_select" on public.dm_conversations for select to authenticated
  using (public.is_dm_participant(id));
drop policy if exists "dm_participants_select" on public.dm_participants;
create policy "dm_participants_select" on public.dm_participants for select to authenticated
  using (public.is_dm_participant(conversation_id));
drop policy if exists "dm_messages_select" on public.dm_messages;
create policy "dm_messages_select" on public.dm_messages for select to authenticated
  using (public.is_dm_participant(conversation_id));
drop policy if exists "dm_messages_insert" on public.dm_messages;
create policy "dm_messages_insert" on public.dm_messages for insert to authenticated
  with check (author_id = auth.uid() and public.is_dm_participant(conversation_id));
drop policy if exists "dm_messages_update" on public.dm_messages;
create policy "dm_messages_update" on public.dm_messages for update to authenticated
  using (author_id = auth.uid() and public.is_dm_participant(conversation_id))
  with check (author_id = auth.uid() and public.is_dm_participant(conversation_id));
drop policy if exists "dm_messages_delete" on public.dm_messages;
create policy "dm_messages_delete" on public.dm_messages for delete to authenticated
  using (author_id = auth.uid() and public.is_dm_participant(conversation_id));

create or replace function public.create_direct_message(p_user uuid)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_conversation uuid;
begin
  if v_me is null then raise exception 'Please sign in first.' using errcode = '28000'; end if;
  if p_user is null or p_user = v_me then raise exception 'Choose another member to message.' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'That member could not be found.' using errcode = 'P0001';
  end if;
  select c.id into v_conversation from public.dm_conversations c
  where c.is_group = false
    and exists (select 1 from public.dm_participants p where p.conversation_id = c.id and p.user_id = v_me)
    and exists (select 1 from public.dm_participants p where p.conversation_id = c.id and p.user_id = p_user)
    and (select count(*) from public.dm_participants p where p.conversation_id = c.id) = 2
  order by c.created_at desc limit 1;
  if v_conversation is not null then return v_conversation; end if;
  insert into public.dm_conversations (created_by) values (v_me) returning id into v_conversation;
  insert into public.dm_participants (conversation_id, user_id)
    values (v_conversation, v_me), (v_conversation, p_user);
  return v_conversation;
end;
$$;
revoke all on function public.create_direct_message(uuid) from public, anon;
grant execute on function public.create_direct_message(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
       and schemaname = 'public' and tablename = 'dm_messages') then
    alter publication supabase_realtime add table public.dm_messages;
  end if;
end $$;
commit;
