-- MIZAKI: unread direct messages
-- Additive and idempotent. Lets each member mark a conversation as read and ask how many
-- messages are waiting. Uses the existing dm_participants.last_read_at column.

begin;

-- Messages that already exist count as read, so nobody opens the app to a pile of old "unread".
update public.dm_participants set last_read_at = now() where last_read_at is null;

-- Marks one of my conversations as read up to now. Only ever moves forward.
create or replace function public.mark_dm_read(p_conversation uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;
  update public.dm_participants
     set last_read_at = greatest(coalesce(last_read_at, joined_at), now())
   where conversation_id = p_conversation and user_id = auth.uid();
end;
$$;
revoke all on function public.mark_dm_read(uuid) from public, anon;
grant execute on function public.mark_dm_read(uuid) to authenticated;

-- How many messages from other people are waiting in each of my conversations.
-- Counts stop at 100 per conversation (the app shows "99+") so one noisy chat stays cheap to count.
create or replace function public.dm_unread_counts()
returns table (conversation_id uuid, unread integer)
language sql stable security definer set search_path = public
as $$
  select p.conversation_id,
         (select count(*)::integer from (
            select 1 from public.dm_messages m
            where m.conversation_id = p.conversation_id
              and m.author_id <> p.user_id
              and m.created_at > coalesce(p.last_read_at, p.joined_at)
            limit 100
          ) waiting) as unread
  from public.dm_participants p
  where p.user_id = auth.uid()
    and auth.uid() is not null;
$$;
revoke all on function public.dm_unread_counts() from public, anon;
grant execute on function public.dm_unread_counts() to authenticated;

-- Lets the app hear about a new friend request right away instead of on the next refresh.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
       and schemaname = 'public' and tablename = 'friendships') then
    alter publication supabase_realtime add table public.friendships;
  end if;
end $$;

commit;
