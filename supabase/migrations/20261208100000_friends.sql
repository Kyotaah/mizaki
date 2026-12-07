-- MIZAKI: friend requests and friendships
-- Additive, idempotent migration. Apply in Supabase SQL Editor before deploying this feature.

begin;

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  constraint friendships_not_self check (requester_id <> addressee_id)
);

-- A pair can have only one relationship row, regardless of who sent the request.
create unique index if not exists friendships_pair_unique
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists friendships_requester_idx
  on public.friendships (requester_id, status, created_at desc);
create index if not exists friendships_addressee_idx
  on public.friendships (addressee_id, status, created_at desc);

alter table public.friendships enable row level security;
revoke all privileges on table public.friendships from anon, authenticated;
grant select on table public.friendships to authenticated;
grant insert (requester_id, addressee_id, status) on public.friendships to authenticated;
grant update (status, accepted_at) on public.friendships to authenticated;
grant delete on public.friendships to authenticated;

drop policy if exists "friendships_select_involved" on public.friendships;
create policy "friendships_select_involved"
  on public.friendships for select to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists "friendships_send_request" on public.friendships;
create policy "friendships_send_request"
  on public.friendships for insert to authenticated
  with check (
    requester_id = auth.uid()
    and addressee_id <> auth.uid()
    and status = 'pending'
    and accepted_at is null
  );

-- Only the recipient can accept a pending request. Column grants prevent changing either user.
drop policy if exists "friendships_accept_request" on public.friendships;
create policy "friendships_accept_request"
  on public.friendships for update to authenticated
  using (addressee_id = auth.uid() and status = 'pending')
  with check (addressee_id = auth.uid() and status = 'accepted');

-- Either side can decline/cancel a request or remove an accepted friendship.
drop policy if exists "friendships_delete_involved" on public.friendships;
create policy "friendships_delete_involved"
  on public.friendships for delete to authenticated
  using (
    (requester_id = auth.uid() or addressee_id = auth.uid())
    and status in ('pending', 'accepted')
  );

commit;
