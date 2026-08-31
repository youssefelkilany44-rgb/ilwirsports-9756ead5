-- Migration: 20260903010000_league_teams_club_id.sql
-- Description: Historical record of league_teams club affiliation backfill.
--
-- REALITY AUDIT (2026-09-01 review):
-- 1. `league_teams.club_id` already existed in production since initial schema
--    migration 20260617211958_eb330809-d3ed-41fe-87b9-cdebddbacb66.sql and has
--    been returned by `list_public_league_teams` RPC since 20260818013401.
-- 2. Steps 1 (ADD COLUMN IF NOT EXISTS) and 2 (CREATE INDEX IF NOT EXISTS) were no-ops.
-- 3. Step 3 (the backfill below) was applied to production by the owner. It set
--    `lt.club_id = l.club_id` for teams where `club_id IS NULL` in club-run leagues.
--    NOTE: In the domain model, a blank club_id indicates an "Independent" team
--    (migration 20260901040000). The backfill equated the league organizer's club
--    with the team's represented club.
-- 4. Because the backfill recorded no mutation log or previous state snapshot,
--    it cannot be cleanly reversed without guessing.
-- 5. Diagnostic query for owner to assess affected rows:
--      SELECT count(*) AS teams_now_claiming_the_organiser_club
--      FROM public.league_teams lt
--      JOIN public.league_seasons ls ON ls.id = lt.season_id
--      JOIN public.leagues l ON l.id = ls.league_id
--      WHERE lt.club_id IS NOT NULL AND lt.club_id = l.club_id;

-- 1. Add nullable club_id referencing clubs(id) (No-op; column pre-existed)
ALTER TABLE public.league_teams
ADD COLUMN IF NOT EXISTS club_id UUID REFERENCES public.clubs(id) ON DELETE SET NULL;

-- 2. Index for reverse lookups (clubs.$clubId competitions view) (No-op; index pre-existed)
CREATE INDEX IF NOT EXISTS idx_league_teams_club_id
ON public.league_teams(club_id)
WHERE club_id IS NOT NULL;

-- 3. One-time backfill (Already executed in production by owner):
-- Set club_id from leagues.club_id where the league is club-run
-- and the club is a community club.
UPDATE public.league_teams lt
SET club_id = l.club_id
FROM public.league_seasons ls
JOIN public.leagues l ON l.id = ls.league_id
JOIN public.clubs c ON c.id = l.club_id
WHERE lt.season_id = ls.id
  AND l.club_id IS NOT NULL
  AND c.listing_kind = 'community'
  AND lt.club_id IS NULL;
