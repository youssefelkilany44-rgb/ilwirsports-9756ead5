-- Migration: 20260906060000_public_read_league_seasons.sql
--
-- REPRODUCED, not taken from a scanner. Probed against the live database with
-- the anon publishable key on 2026-09-06:
--
--   GET /rest/v1/leagues?select=id&limit=1              -> 200
--   GET /rest/v1/league_seasons?select=id&limit=1       -> 401
--       {"code":"42501", "hint":"GRANT SELECT ON public.league_seasons TO anon"}
--
-- So a logged-out visitor on /compete can see a league and not its season.
-- `league_seasons` was created with `GRANT SELECT ... TO authenticated` and a
-- single policy `TO authenticated USING (true)`; anon was never included.
--
-- WHY THIS IS NOT JUST "GRANT SELECT TO anon"
--
-- The parent table's public policy is SCOPED:
--
--   CREATE POLICY "leagues public read" ON public.leagues FOR SELECT
--     USING (review_status = 'approved' AND status <> 'draft'::league_status);
--
-- while the seasons policy is a blanket `USING (true)` for signed-in users.
-- Granting anon against that blanket policy would publish draft seasons of
-- unapproved leagues - including `entry_fee_cents` - to the open internet.
-- That is strictly wider than what `leagues` itself exposes, and widening a
-- policy to silence an error is how a permission bug becomes a leak.
--
-- The anon policy below therefore mirrors the parent instead of bypassing it:
-- a season is public only when its league is public AND the season itself is
-- not a draft. Signed-in behaviour is untouched.
--
-- NOT TOUCHED: `league_team_players`, whose anon SELECT was deliberately
-- revoked on 2026-09-05 (migration 20260905030305) because roster rows expose
-- user_id / shirt_number / position. That 401 is correct and stays.

-- ---------------------------------------------------------------------------
-- 1) READ-ONLY. What anon would gain, and what stays hidden.
-- ---------------------------------------------------------------------------
SELECT
  count(*) FILTER (
    WHERE l.review_status = 'approved'
      AND l.status <> 'draft'::public.league_status
      AND s.status <> 'draft'::public.league_season_status
  ) AS seasons_that_become_public,
  count(*) FILTER (
    WHERE NOT (
      l.review_status = 'approved'
      AND l.status <> 'draft'::public.league_status
      AND s.status <> 'draft'::public.league_season_status
    )
  ) AS seasons_that_stay_private,
  count(*) AS seasons_total
FROM public.league_seasons s
JOIN public.leagues l ON l.id = s.league_id;

-- ---------------------------------------------------------------------------
-- 2) The grant, and a policy scoped to match the parent.
-- ---------------------------------------------------------------------------
GRANT SELECT ON public.league_seasons TO anon;

DROP POLICY IF EXISTS "seasons public read" ON public.league_seasons;
CREATE POLICY "seasons public read"
  ON public.league_seasons FOR SELECT
  TO anon
  USING (
    status <> 'draft'::public.league_season_status
    AND EXISTS (
      SELECT 1 FROM public.leagues l
      WHERE l.id = league_id
        AND l.review_status = 'approved'
        AND l.status <> 'draft'::public.league_status
    )
  );

-- ---------------------------------------------------------------------------
-- 3) VERIFY. anon must hold SELECT and no write privilege at all.
-- ---------------------------------------------------------------------------
SELECT
  has_table_privilege('anon', 'public.league_seasons', 'SELECT') AS anon_can_read,
  has_table_privilege('anon', 'public.league_seasons', 'INSERT') AS anon_can_insert,
  has_table_privilege('anon', 'public.league_seasons', 'UPDATE') AS anon_can_update,
  has_table_privilege('anon', 'public.league_seasons', 'DELETE') AS anon_can_delete,
  -- Roster reads must still be closed to anon; this is the control that proves
  -- yesterday's security fix was not undone by this one.
  has_table_privilege('anon', 'public.league_team_players', 'SELECT') AS anon_can_read_rosters;
