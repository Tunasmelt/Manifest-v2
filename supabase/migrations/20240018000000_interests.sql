-- M18: Add interests column to profiles
-- NULL   = user has never seen step 2 (brand-new or pre-M18 user)
-- '[]'   = user saw step 2 and skipped (no interests chosen)
-- '[…]'  = user chose at least one interest

alter table profiles
  add column if not exists interests jsonb default null;
