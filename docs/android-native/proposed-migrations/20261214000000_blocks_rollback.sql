-- Undo 20261214000000_blocks.sql. Deletes the blocks table and every block in it (blocks are lost, nothing else is touched).
begin;
drop trigger if exists dm_messages_refuse_blocked on public.dm_messages;
drop trigger if exists friendships_refuse_blocked on public.friendships;
drop function if exists public.refuse_blocked_dm_message();
drop function if exists public.refuse_blocked_friend_request();
drop function if exists public.blocked_between(uuid, uuid);
drop function if exists public.block_member(uuid);
drop table if exists public.blocks;
commit;
