-- PROPOSED, NOT APPLIED. Lives outside supabase/migrations on purpose so nothing runs it by accident.
-- MIZAKI: blocking members.
-- Additive and idempotent. It creates one table, two functions and two triggers. It changes no existing table,
-- column, policy or data. Rollback: 20261214000000_blocks_rollback.sql.
--
-- What blocking does (and does not do):
--   * Blocking someone removes any friendship or pending request between you.
--   * Neither of you can send the other a friend request while a block exists (either direction).
--   * Neither of you can send messages in a one-to-one DM while a block exists (either direction). Old messages stay.
--   * The blocked member is NOT told. The refusal text is the same whichever side blocked.
--   * Hiding a blocked member's messages inside shared servers is done by the app, not the database (phase 3).
--   * Group DMs are not blocked by this migration (they do not exist yet).

begin;

create table if not exists public.blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
-- "Who has blocked me?" is asked by the triggers below on every request and DM.
create index if not exists blocks_blocked_idx on public.blocks (blocked_id, blocker_id);

alter table public.blocks enable row level security;
revoke all privileges on table public.blocks from anon, authenticated;
-- Members read and delete only their own blocks. Adding one goes through block_member() so the friendship is removed in the same step.
grant select, delete on table public.blocks to authenticated;

drop policy if exists "blocks_select_own" on public.blocks;
create policy "blocks_select_own" on public.blocks for select to authenticated using (blocker_id = auth.uid());
drop policy if exists "blocks_delete_own" on public.blocks;
create policy "blocks_delete_own" on public.blocks for delete to authenticated using (blocker_id = auth.uid());

create or replace function public.block_member(p_user uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Please sign in first.' using errcode = '28000'; end if;
  if p_user is null or p_user = v_me then raise exception 'Choose another member to block.' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'That member could not be found.' using errcode = 'P0001';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_me, p_user) on conflict do nothing;
  delete from public.friendships f
  where (f.requester_id = v_me and f.addressee_id = p_user) or (f.requester_id = p_user and f.addressee_id = v_me);
end;
$$;
revoke all on function public.block_member(uuid) from public, anon;
grant execute on function public.block_member(uuid) to authenticated;

-- True when either member has blocked the other. Security definer so a blocked member's request can be checked
-- without letting them read the blocks table. Not callable by clients.
create or replace function public.blocked_between(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b) or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;
revoke all on function public.blocked_between(uuid, uuid) from public, anon, authenticated;

create or replace function public.refuse_blocked_friend_request()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if public.blocked_between(new.requester_id, new.addressee_id) then
    raise exception 'This member can''t be added right now.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.refuse_blocked_friend_request() from public, anon, authenticated;
drop trigger if exists friendships_refuse_blocked on public.friendships;
create trigger friendships_refuse_blocked before insert on public.friendships
  for each row execute function public.refuse_blocked_friend_request();

create or replace function public.refuse_blocked_dm_message()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  -- Only one-to-one conversations: the other person is the one other participant.
  if exists (
    select 1
    from public.dm_conversations c
    join public.dm_participants p on p.conversation_id = c.id and p.user_id <> new.author_id
    where c.id = new.conversation_id and c.is_group = false and public.blocked_between(new.author_id, p.user_id)
  ) then
    raise exception 'This message couldn''t be sent.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.refuse_blocked_dm_message() from public, anon, authenticated;
drop trigger if exists dm_messages_refuse_blocked on public.dm_messages;
create trigger dm_messages_refuse_blocked before insert on public.dm_messages
  for each row execute function public.refuse_blocked_dm_message();

commit;
