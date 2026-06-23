-- Extend public.skin_category to cover the full CS2 weapon taxonomy.
-- ByMykeL/CSGO-API publishes ~16k wear-specific skins across all classes;
-- the existing enum (pistol / smg / rifle) clipped 30% of the catalogue.
alter type public.skin_category add value if not exists 'shotgun';
alter type public.skin_category add value if not exists 'sniper';
alter type public.skin_category add value if not exists 'lmg';
alter type public.skin_category add value if not exists 'knife';
alter type public.skin_category add value if not exists 'glove';
