-- Expand supported achievement rarities to match the Admin Editor.
-- Keep the existing rarity values and add Uncommon, Mythical, and Secret.
alter table public.achievement_definitions
  drop constraint if exists achievement_definitions_rarity_check;

alter table public.achievement_definitions
  add constraint achievement_definitions_rarity_check
  check (
    rarity in (
      'Common',
      'Uncommon',
      'Rare',
      'Epic',
      'Legendary',
      'Mythical',
      'Secret',
      'Limited'
    )
  );
