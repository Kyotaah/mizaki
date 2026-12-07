-- MIZAKI chat reactions
-- Additive migration: reactions are tied to server messages and are always scoped to members.
begin;

create table if not exists public.message_reactions (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.messages(id) on delete cascade,
  server_id uuid not null references public.servers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create index if not exists message_reactions_server_message_idx
  on public.message_reactions (server_id, message_id);

alter table public.message_reactions enable row level security;
revoke all privileges on table public.message_reactions from anon, authenticated;
grant select on public.message_reactions to authenticated;

drop policy if exists "message_reactions_select" on public.message_reactions;
create policy "message_reactions_select" on public.message_reactions
  for select to authenticated
  using (public.is_server_member(server_id));

create or replace function public.toggle_message_reaction(p_message bigint, p_emoji text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_server uuid;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  if p_emoji is null or char_length(p_emoji) < 1 or char_length(p_emoji) > 16 then
    raise exception 'Invalid reaction.' using errcode = '22023';
  end if;

  select m.server_id into v_server
  from public.messages m
  where m.id = p_message;

  if v_server is null or not public.is_server_member(v_server) then
    raise exception 'Message not found.' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.message_reactions r
    where r.message_id = p_message and r.user_id = v_uid and r.emoji = p_emoji
  ) then
    delete from public.message_reactions
    where message_id = p_message and user_id = v_uid and emoji = p_emoji;
    return false;
  end if;

  insert into public.message_reactions (message_id, server_id, user_id, emoji)
  values (p_message, v_server, v_uid, p_emoji)
  on conflict (message_id, user_id, emoji) do nothing;
  return true;
end;
$$;

revoke all on function public.toggle_message_reaction(bigint, text) from public, anon;
grant execute on function public.toggle_message_reaction(bigint, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'message_reactions'
     ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;

commit;
