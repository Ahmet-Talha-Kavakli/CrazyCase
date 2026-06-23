-- Adds the 'gloves' value to public.case_category so we can categorize
-- the new Hellcase-style "Glove Vault" cases distinctly from 'knife'.
alter type public.case_category add value if not exists 'gloves';
