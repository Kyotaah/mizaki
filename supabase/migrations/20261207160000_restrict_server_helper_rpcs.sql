-- MIZAKI: prevent non-members from querying private server ownership/rank metadata.
-- The chat UI and permission checks only need this information for people who
-- belong to the server (or its owner). SECURITY DEFINER helpers bypass RLS, so
-- each helper must enforce that boundary itself.
--
-- Additive and safe to re-run. No rows or existing policies are changed.

begin;

create or replace function public.server_owner(p_server uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.owner_id
  from public.servers s
  where s.id = p_server
    and (
      s.owner_id = auth.uid()
      or exists (
        select 1
        from public.server_members m
        where m.server_id = s.id
          and m.user_id = auth.uid()
      )
    );
$$;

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
  where s.id = p_server
    and (
      s.owner_id = auth.uid()
      or exists (
        select 1
        from public.server_members m
        where m.server_id = s.id
          and m.user_id = auth.uid()
      )
    );
$$;

commit;
