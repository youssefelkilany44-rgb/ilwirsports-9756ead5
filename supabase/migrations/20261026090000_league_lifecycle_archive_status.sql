-- 022 Phase C.3 Task 2 — archived is a first-class competition lifecycle state.
-- Forward-only. Keep enum value additions separate from migrations that use the value.
SET lock_timeout = '8s';

ALTER TYPE public.league_status ADD VALUE IF NOT EXISTS 'archived';
ALTER TYPE public.league_season_status ADD VALUE IF NOT EXISTS 'archived';
