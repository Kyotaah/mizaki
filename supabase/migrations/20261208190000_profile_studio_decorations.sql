-- Additional original MIZAKI avatar decorations.
-- Safe to run after 20261206120000_rozaki_and_decorations.sql; idempotent.

begin;

-- Keep the shop's still decorations grouped before the animated collection.
update public.decorations
set sort_order = sort_order + 5
where id in (
  'orbit-dot', 'dash-spin', 'pulse-aura', 'neon-breathe', 'twin-comets',
  'sparkle-drift', 'petal-drift', 'radar-sweep', 'cog-turn', 'prism-spin',
  'frost-shards', 'ember-rise', 'bubble-float', 'saturn-ring', 'lightning-arc',
  'glitch-frame', 'aurora-veil', 'flame-ring', 'vortex', 'eclipse'
);

insert into public.decorations (id, kind, price, sort_order) values
  ('crystal-crown', 'static', 550, 11),
  ('cloud-puffs', 'static', 650, 12),
  ('pixel-crown', 'static', 800, 13),
  ('constellation-ring', 'static', 950, 14),
  ('ribbon-frame', 'static', 1100, 15),
  ('koi-orbit', 'animated', 2600, 36),
  ('blossom-rain', 'animated', 2800, 37),
  ('holo-shield', 'animated', 3000, 38),
  ('starforge', 'animated', 3300, 39),
  ('spectral-wings', 'animated', 3600, 40)
on conflict (id) do nothing;

commit;
