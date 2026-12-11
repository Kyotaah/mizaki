-- MIZAKI: 53 more avatar decorations (the second collection).
-- Safe to run after 20261208190000_profile_studio_decorations.sql; idempotent.
-- Art lives in the app (src/components/decorations/catalog-extra.ts); prices live here.

begin;

insert into public.decorations (id, kind, price, sort_order) values
  ('sprout', 'static', 300, 100),
  ('party-hat', 'static', 350, 101),
  ('heart-garland', 'static', 350, 102),
  ('leaf-wreath', 'static', 400, 103),
  ('paw-trail', 'static', 400, 104),
  ('bear-ears', 'static', 400, 105),
  ('dewdrop-ring', 'static', 450, 106),
  ('bunny-ears', 'static', 450, 107),
  ('clover-charm', 'static', 500, 108),
  ('fox-ears', 'static', 500, 109),
  ('wolf-ears', 'static', 550, 110),
  ('note-ring', 'static', 550, 111),
  ('moonphase-ring', 'static', 600, 112),
  ('antlers', 'static', 600, 113),
  ('snowflake-ring', 'static', 650, 114),
  ('santa-hat', 'static', 650, 115),
  ('diamond-chain', 'static', 700, 116),
  ('volt-ring', 'static', 700, 117),
  ('silver-bezel', 'static', 700, 118),
  ('star-garland', 'static', 750, 119),
  ('blossom-wreath', 'static', 800, 120),
  ('headphones', 'static', 800, 121),
  ('rose-bezel', 'static', 850, 122),
  ('witch-hat', 'static', 900, 123),
  ('gold-bezel', 'static', 900, 124),
  ('flower-crown', 'static', 1000, 125),
  ('obsidian-bezel', 'static', 1000, 126),
  ('emerald-bezel', 'static', 1200, 127),
  ('sapphire-bezel', 'static', 1200, 128),
  ('leaf-spiral', 'animated', 1000, 129),
  ('heart-orbit', 'animated', 1100, 130),
  ('note-rise', 'animated', 1150, 131),
  ('note-orbit', 'animated', 1200, 132),
  ('snow-orbit', 'animated', 1250, 133),
  ('ghost-orbit', 'animated', 1300, 134),
  ('heart-rise', 'animated', 1300, 135),
  ('candy-loop', 'animated', 1300, 136),
  ('sunset-loop', 'animated', 1400, 137),
  ('ocean-loop', 'animated', 1400, 138),
  ('sonar-pulse', 'animated', 1400, 139),
  ('bat-swarm', 'animated', 1400, 140),
  ('toxic-loop', 'animated', 1500, 141),
  ('heartbeat-pulse', 'animated', 1500, 142),
  ('star-orbit', 'animated', 1500, 143),
  ('firefly-jar', 'animated', 1600, 144),
  ('planet-parade', 'animated', 1700, 145),
  ('wish-stars', 'animated', 1700, 146),
  ('coin-fountain', 'animated', 1800, 147),
  ('equalizer', 'animated', 1800, 148),
  ('galaxy-loop', 'animated', 1900, 149),
  ('shockwave', 'animated', 2000, 150),
  ('bass-drop', 'animated', 2300, 151),
  ('storm-cloud', 'animated', 2400, 152)
on conflict (id) do nothing;

-- Shop order: still decorations first, then animated, cheapest first in each.
-- Equal prices keep the order they were added in.
with ordered as (
  select id, row_number() over (order by (kind <> 'static'), price, sort_order, id) as rn
  from public.decorations
)
update public.decorations d
set sort_order = ordered.rn
from ordered
where d.id = ordered.id and d.sort_order <> ordered.rn;

commit;
