-- Additional original MIZAKI avatar decorations.
-- Safe to run after 20261206120000_rozaki_and_decorations.sql; idempotent.

begin;

insert into public.decorations (id, kind, price, sort_order) values
  ('crystal-crown', 'static', 550, 31),
  ('cloud-puffs', 'static', 650, 32),
  ('pixel-crown', 'static', 800, 33),
  ('constellation-ring', 'static', 950, 34),
  ('ribbon-frame', 'static', 1100, 35),
  ('koi-orbit', 'animated', 2600, 36),
  ('blossom-rain', 'animated', 2800, 37),
  ('holo-shield', 'animated', 3000, 38),
  ('starforge', 'animated', 3300, 39),
  ('spectral-wings', 'animated', 3600, 40)
on conflict (id) do nothing;

commit;
