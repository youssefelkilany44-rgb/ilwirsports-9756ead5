-- Migration: 20260903020600_tournament_origin.sql
-- Description: Add explicit origin_type column to tournaments table, preserving league_season_id.
-- Gated: DO NOT APPLY WITHOUT OWNER APPROVAL.

ALTER TABLE public.tournaments
ADD COLUMN IF NOT EXISTS origin_type TEXT NOT NULL DEFAULT 'direct'
CHECK (origin_type IN ('direct', 'league_playoff'));

-- Backfill existing playoff tournaments that link to a league season
UPDATE public.tournaments
SET origin_type = 'league_playoff'
WHERE league_season_id IS NOT NULL AND origin_type = 'direct';

-- Comment on column
COMMENT ON COLUMN public.tournaments.origin_type IS 'Origin of tournament: direct registration or league_playoff (linked via league_season_id).';
