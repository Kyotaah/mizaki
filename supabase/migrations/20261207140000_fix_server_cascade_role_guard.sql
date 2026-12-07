-- MIZAKI: allow server deletion to cascade through its protected default role.
-- The default role must not be deleted independently, because new members need it.
-- However, deleting a server must be allowed to cascade-delete every role it owns.
--
-- PostgreSQL runs the FK ON DELETE CASCADE after the parent server row has been
-- deleted. In that case the parent no longer exists when this trigger runs.
-- This check distinguishes a server cascade from a direct role deletion.

begin;

create or replace function public.server_roles_protect_default()
returns trigger
language plpgsql
as $$
begin
  -- Parent server is already gone: this is an ON DELETE CASCADE operation.
  if not exists (
    select 1
    from public.servers s
    where s.id = old.server_id
  ) then
    return old;
  end if;

  -- A default role on a live server remains protected from direct deletion.
  if old.is_default then
    raise exception 'The default role cannot be deleted.' using errcode = 'P0001';
  end if;

  return old;
end;
$$;

commit;
