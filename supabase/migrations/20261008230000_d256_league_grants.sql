-- =========================================================================
-- Spec 018 Lane L — D-256 league function grants + D-259 cross-team duplicate
-- guard. Forward-only and idempotent: safe to apply twice.
-- =========================================================================
--
-- D-256: season-close readiness crashed the admin and organizer consoles with
--   "permission denied for function list_public_league_teams".
--   Migration 20260818013401 created the function with
--     REVOKE ALL ON FUNCTION public.list_public_league_teams(uuid, uuid[]) FROM PUBLIC;
--     GRANT EXECUTE ON FUNCTION public.list_public_league_teams(uuid, uuid[]) TO authenticated;
--   Revoking from PUBLIC removed the implicit grant the service_role relied on,
--   and the readiness core (src/lib/season-close-readiness.functions.ts) reads
--   through the service-role client. Re-grant EXECUTE to service_role. No anon
--   grant — the function is an internal team reader, not a public API.
--
-- Only list_public_league_teams needs this: the other RPCs a service-role
-- league/season client calls (register_league_team, bind_legacy_team_currency,
-- flex_void_match_effects) already carry explicit service_role grants in their
-- creating migrations.

DO $$
BEGIN
  -- to_regprocedure returns NULL when the function is absent, so a re-apply (or
  -- a database where the creating migration has not run) is a no-op, never an
  -- error.
  IF to_regprocedure('public.list_public_league_teams(uuid, uuid[])') IS NOT NULL THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.list_public_league_teams(uuid, uuid[]) TO service_role';
  END IF;
END $$;

-- =========================================================================
-- D-259: one player, one team per season — database backstop.
-- =========================================================================
--
-- The app-level check in addRosterPlayer (src/lib/league-roster.functions.ts)
-- embeds league_teams to learn a player's season, but league_teams' only SELECT
-- policy is "captain reads own", so for a player on another captain's team the
-- embed row is filtered out and the clash goes unseen. This trigger is
-- SECURITY DEFINER, so it sees every row and cannot be defeated by RLS.
--
-- Deliberately a trigger, NOT a unique index: a partial unique index over
-- (season_id, user_id) cannot be built without first deduplicating existing
-- live rows, and would fail the whole migration on any pre-existing duplicate.
-- A trigger only judges NEW writes and leaves history alone.
--
-- league_team_players has no season_id column; the season is derived through
-- league_teams.season_id, which guard_league_team_update protects from change.
CREATE OR REPLACE FUNCTION public.block_league_team_player_cross_season_duplicate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_season uuid;
  v_other  uuid;
BEGIN
  SELECT t.season_id INTO v_season FROM public.league_teams t WHERE t.id = NEW.team_id;
  -- A team with no season cannot clash with anything.
  IF v_season IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.team_id INTO v_other
  FROM public.league_team_players p
  JOIN public.league_teams t ON t.id = p.team_id
  WHERE p.user_id = NEW.user_id
    AND t.season_id = v_season
    AND p.team_id <> NEW.team_id
    -- Exclude the row being updated; on INSERT no existing row shares NEW.id.
    AND p.id IS DISTINCT FROM NEW.id
  LIMIT 1;

  IF v_other IS NOT NULL THEN
    RAISE EXCEPTION 'player_already_on_another_team' USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.block_league_team_player_cross_season_duplicate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS block_league_team_player_cross_season_duplicate ON public.league_team_players;
CREATE TRIGGER block_league_team_player_cross_season_duplicate
  BEFORE INSERT OR UPDATE OF user_id, team_id ON public.league_team_players
  FOR EACH ROW EXECUTE FUNCTION public.block_league_team_player_cross_season_duplicate();
