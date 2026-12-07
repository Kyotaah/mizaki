-- MIZAKI private-message interactions: replies and reactions.
-- All message reads/writes remain scoped to participants by RLS and server-side checks.
begin;

alter table public.dm_messages
  add column if not exists reply_to bigint references public.dm_messages(id) on delete set null;

grant insert (conversation_id, author_id, content, reply_to)
  on public.dm_messages to authenticated;

create or replace function public.dm_messages_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reply_to is not null and not exists (
    select 1 from public.dm_messages r
    where r.id = new.reply_to and r.conversation_id = new.conversation_id
  ) then
    new.reply_to := null;
  end if;
  return new;
end;
$$;

drop trigger if exists dm_messages_before_insert on public.dm_messages;
create trigger dm_messages_before_insert
  before insert on public.dm_messages
  for each row execute function public.dm_messages_before_insert();

create or replace function public.dm_messages_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.content is distinct from old.content then
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end;
$$;

drop trigger if exists dm_messages_before_update on public.dm_messages;
create trigger dm_messages_before_update
  before update on public.dm_messages
  for each row execute function public.dm_messages_before_update();

create table if not exists public.dm_message_reactions (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.dm_messages(id) on delete cascade,
  conversation_id uuid not null references public.dm_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create index if not exists dm_message_reactions_conversation_message_idx
  on public.dm_message_reactions (conversation_id, message_id);

alter table public.dm_message_reactions enable row level security;
revoke all privileges on table public.dm_message_reactions from anon, authenticated;
grant select on public.dm_message_reactions to authenticated;

drop policy if exists "dm_message_reactions_select" on public.dm_message_reactions;
create policy "dm_message_reactions_select" on public.dm_message_reactions
  for select to authenticated
  using (public.is_dm_participant(conversation_id));

create or replace function public.toggle_dm_message_reaction(p_message bigint, p_emoji text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conversation uuid;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  if p_emoji is null or char_length(p_emoji) < 1 or char_length(p_emoji) > 16 then
    raise exception 'Invalid reaction.' using errcode = '22023';
  end if;

  select m.conversation_id into v_conversation
  from public.dm_messages m
  where m.id = p_message;

  if v_conversation is null or not public.is_dm_participant(v_conversation) then
    raise exception 'Message not found.' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.dm_message_reactions r
    where r.message_id = p_message and r.user_id = v_uid and r.emoji = p_emoji
  ) then
    delete from public.dm_message_reactions
    where message_id = p_message and user_id = v_uid and emoji = p_emoji;
    return false;
  end if;

  insert into public.dm_message_reactions (message_id, conversation_id, user_id, emoji)
  values (p_message, v_conversation, v_uid, p_emoji)
  on conflict (message_id, user_id, emoji) do nothing;
  return true;
end;
$$;

revoke all on function public.toggle_dm_message_reaction(bigint, text) from public, anon;
grant execute on function public.toggle_dm_message_reaction(bigint, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'dm_message_reactions'
     ) then
    alter publication supabase_realtime add table public.dm_message_reactions;
  end if;
end $$;

commit;
