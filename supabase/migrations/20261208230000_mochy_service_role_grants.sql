-- MIZAKI Mochy Rich Presence: server-side table grants.
-- The Worker accesses these tables with the Supabase service_role key.
-- Safe to run again; does not grant access to anon or authenticated users.

begin;

grant all privileges on table
  public.mochy_presence_settings,
  public.mochy_bridge_pairings,
  public.mochy_bridge_devices,
  public.mochy_presence
to service_role;

commit;
