-- Concurrency and pricing-integrity guards for league matchday.
--
-- 1) Two captains can sign a submitted sheet at the same time. The prior RPC
-- read the row without a lock, allowing the later UPDATE to overwrite the first
-- signature. Lock before reading so the second caller observes the first write.
-- 2) League organizers retain RLS management of their own seasons. Entry fees
-- become a published financial term once a season is active and must be locked
-- at the database boundary, not merely in the platform-admin UI.

CREATE OR REPLACE FUNCTION public.confirm_league_match_sheet(_fixture_id uuid)
RETURNS public.league_sheet_status
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _home uuid;
  _away uuid;
  _status public.league_sheet_status;
  _is_home boolean;
  _is_away boolean;
  _home_at timestamptz;
  _away_at timestamptz;
  _now timestamptz := now();
BEGIN
  SELECT home_team_id, away_team_id, sheet_status, home_sheet_confirmed_at, away_sheet_confirmed_at
    INTO _home, _away, _status, _home_at, _away_at
    FROM public.league_fixtures WHERE id = _fixture_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture not found';
  END IF;

  IF _status <> 'pending_confirm' THEN
    RAISE EXCEPTION 'This score sheet is not waiting for confirmation';
  END IF;

  _is_home := public.is_league_team_captain(_home, auth.uid());
  _is_away := public.is_league_team_captain(_away, auth.uid());
  IF NOT (_is_home OR _is_away) THEN
    RAISE EXCEPTION 'Only the two captains can confirm this score sheet';
  END IF;

  IF _is_home THEN _home_at := COALESCE(_home_at, _now); END IF;
  IF _is_away THEN _away_at := COALESCE(_away_at, _now); END IF;

  IF _home_at IS NOT NULL AND _away_at IS NOT NULL THEN
    _status := 'confirmed';
  END IF;

  UPDATE public.league_fixtures
     SET home_sheet_confirmed_at = _home_at,
         home_sheet_confirmed_by = CASE WHEN _is_home THEN COALESCE(home_sheet_confirmed_by, auth.uid())
                                        ELSE home_sheet_confirmed_by END,
         away_sheet_confirmed_at = _away_at,
         away_sheet_confirmed_by = CASE WHEN _is_away THEN COALESCE(away_sheet_confirmed_by, auth.uid())
                                        ELSE away_sheet_confirmed_by END,
         sheet_status = _status
   WHERE id = _fixture_id;

  RETURN _status;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.confirm_league_match_sheet(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_league_match_sheet(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_league_season_entry_fee_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF OLD.status IN ('active', 'completed')
     AND NEW.entry_fee_cents IS DISTINCT FROM OLD.entry_fee_cents THEN
    -- A sentence, not a code: adminUpdateLeagueSeason surfaces error.message
    -- straight to the admin, and "league_season_entry_fee_locked" tells them
    -- nothing about why the save was refused.
    RAISE EXCEPTION
      'The entry fee cannot change once a season is % — players have already paid at the old price.',
      OLD.status USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_league_season_entry_fee_update ON public.league_seasons;
CREATE TRIGGER guard_league_season_entry_fee_update
  BEFORE UPDATE ON public.league_seasons
  FOR EACH ROW EXECUTE FUNCTION public.guard_league_season_entry_fee_update();

REVOKE ALL ON FUNCTION public.guard_league_season_entry_fee_update() FROM PUBLIC, anon, authenticated;
