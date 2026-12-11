-- MIZAKI: profile effects (animation across a whole profile card, bought with Rozaki).
-- Additive and idempotent. Needs 20261206120000_rozaki_and_decorations.sql first.
-- Art lives in the app (src/components/profile-effects/catalog.ts); prices live here.

begin;

create table if not exists public.profile_effects (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  price integer not null check (price > 0),
  sort_order integer not null default 0,
  is_active boolean not null default true
);

create table if not exists public.user_profile_effects (
  user_id uuid not null references auth.users(id) on delete cascade,
  effect_id text not null references public.profile_effects(id) on delete cascade,
  price_paid integer not null default 0,
  acquired_at timestamptz not null default now(),
  primary key (user_id, effect_id)
);

-- The effect a member has switched on. Public like the rest of the profile, but not
-- writable by browsers: only equip_profile_effect() sets it, after checking ownership.
alter table public.profiles
  add column if not exists profile_effect_id text references public.profile_effects(id) on delete set null;

insert into public.profile_effects (id, price, sort_order) values
  ('snowfall', 800, 1),
  ('bubbles', 900, 2),
  ('petal-fall', 900, 3),
  ('autumn-leaves', 1000, 4),
  ('confetti', 1000, 5),
  ('rainfall', 1000, 6),
  ('fireflies', 1100, 7),
  ('love-notes', 1100, 8),
  ('rising-embers', 1200, 9),
  ('misty-morning', 1200, 10),
  ('sound-waves', 1400, 11),
  ('glitter', 1500, 12),
  ('code-rain', 1600, 13),
  ('sunbeams', 1700, 14),
  ('coin-shower', 1800, 15),
  ('shooting-stars', 1800, 16),
  ('aurora-curtain', 2000, 17),
  ('neon-edge', 2200, 18),
  ('thunderstorm', 2500, 19)
on conflict (id) do nothing;

create or replace function public.buy_profile_effect(p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item public.profile_effects%rowtype;
  v_balance bigint;
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  select * into v_item from public.profile_effects where id = p_id and is_active;
  if not found then
    raise exception 'That effect is not available.' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.user_profile_effects u where u.user_id = v_uid and u.effect_id = p_id) then
    raise exception 'You already own this effect.' using errcode = 'P0001';
  end if;

  perform public.rozaki_ensure_wallet(v_uid);

  -- One atomic statement: the balance can never go below zero, even with two taps at once.
  update public.wallets
  set balance = balance - v_item.price, updated_at = now()
  where user_id = v_uid and balance >= v_item.price
  returning balance into v_balance;

  if v_balance is null then
    raise exception 'Not enough Rozaki yet.' using errcode = 'P0001';
  end if;

  insert into public.user_profile_effects (user_id, effect_id, price_paid)
  values (v_uid, p_id, v_item.price);

  insert into public.rozaki_ledger (user_id, amount, kind, ref, note, balance_after)
  values (v_uid, -v_item.price, 'purchase', 'fx:' || p_id, 'Bought a profile effect', v_balance);

  return jsonb_build_object('balance', v_balance, 'effect_id', p_id);
end;
$$;

-- Pass NULL to switch the effect off.
create or replace function public.equip_profile_effect(p_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Please sign in first.' using errcode = '28000';
  end if;

  if p_id is not null and not exists (
    select 1 from public.user_profile_effects u where u.user_id = v_uid and u.effect_id = p_id
  ) then
    raise exception 'You do not own that effect yet.' using errcode = 'P0001';
  end if;

  update public.profiles set profile_effect_id = p_id where id = v_uid;
  return p_id;
end;
$$;

alter table public.profile_effects enable row level security;
alter table public.user_profile_effects enable row level security;

revoke all privileges on table public.profile_effects, public.user_profile_effects from anon, authenticated;
grant select on public.profile_effects to anon, authenticated;
grant select on public.user_profile_effects to authenticated;

drop policy if exists "profile_effects_select" on public.profile_effects;
create policy "profile_effects_select" on public.profile_effects for select to anon, authenticated
  using (is_active);

drop policy if exists "user_profile_effects_select_own" on public.user_profile_effects;
create policy "user_profile_effects_select_own" on public.user_profile_effects for select to authenticated
  using (user_id = auth.uid());

revoke all on function public.buy_profile_effect(text) from public, anon;
revoke all on function public.equip_profile_effect(text) from public, anon;
grant execute on function public.buy_profile_effect(text) to authenticated;
grant execute on function public.equip_profile_effect(text) to authenticated;

commit;
