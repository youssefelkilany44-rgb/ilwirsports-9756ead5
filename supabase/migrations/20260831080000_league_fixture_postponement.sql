-- Postponing and voiding a league fixture.
--
-- `league_fixture_status` has been ('scheduled','played','postponed','void')
-- since 20260617211958. Nothing in the application has ever written
-- 'postponed' or 'void' — a fixture could only ever be scheduled or played, so
-- a washed-out matchday had no representation at all. The organizer's only
-- options were to invent a result or leave the fixture hanging forever.
--
-- A postponement starts with the people it happens to: either captain files a
-- request with a reason, and the organizer decides. Voiding is the organizer's
-- alone — an abandoned match is a ruling, not a request.
--
-- recompute_league_standings counts only fixtures with status='played', so a
-- postponed or voided fixture correctly drops out of the table on its own.

ALTER TABLE public.league_fixtures
  ADD COLUMN IF NOT EXISTS postpone_requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS postpone_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS postpone_reason text CHECK (postpone_reason IS NULL OR length(postpone_reason) <= 500),
  ADD COLUMN IF NOT EXISTS postpone_decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS postpone_decided_at timestamptz,
  ADD COLUMN IF NOT EXISTS postpone_decision text
    CHECK (postpone_decision IS NULL OR postpone_decision IN ('approved','declined')),
  ADD COLUMN IF NOT EXISTS void_reason text CHECK (void_reason IS NULL OR length(void_reason) <= 500);

COMMENT ON COLUMN public.league_fixtures.postpone_requested_by IS
  'Captain of either side who asked for this fixture to be moved. The organizer decides; approval sets status to postponed and clears the kick-off.';

CREATE INDEX IF NOT EXISTS league_fixtures_postpone_pending_idx
  ON public.league_fixtures (season_id)
  WHERE postpone_requested_at IS NOT NULL AND postpone_decision IS NULL;

-- ─── A captain asks ─────────────────────────────────────────────────────────
-- SECURITY DEFINER: a captain owns neither the fixture nor the league, and RLS
-- does not let them update it. This RPC is the only door and it checks who is
-- asking.

CREATE OR REPLACE FUNCTION public.request_league_fixture_postponement(
  _fixture_id uuid,
  _reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _home uuid;
  _away uuid;
  _status public.league_fixture_status;
  _pending boolean;
BEGIN
  IF _reason IS NULL OR length(btrim(_reason)) < 2 THEN
    RAISE EXCEPTION 'Say why the match needs to move';
  END IF;

  SELECT home_team_id, away_team_id, status,
         (postpone_requested_at IS NOT NULL AND postpone_decision IS NULL)
    INTO _home, _away, _status, _pending
    FROM public.league_fixtures WHERE id = _fixture_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture not found';
  END IF;

  IF _status <> 'scheduled' THEN
    RAISE EXCEPTION 'Only a scheduled fixture can be postponed';
  END IF;
  IF _pending THEN
    RAISE EXCEPTION 'A postponement request is already with the organizer';
  END IF;
  IF NOT (public.is_league_team_captain(_home, auth.uid())
          OR public.is_league_team_captain(_away, auth.uid())) THEN
    RAISE EXCEPTION 'Only the two captains can ask for a postponement';
  END IF;

  UPDATE public.league_fixtures
     SET postpone_requested_by = auth.uid(),
         postpone_requested_at = now(),
         postpone_reason = btrim(_reason),
         postpone_decided_by = NULL,
         postpone_decided_at = NULL,
         postpone_decision = NULL
   WHERE id = _fixture_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_league_fixture_postponement(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_league_fixture_postponement(uuid, text)
  TO authenticated, service_role;

-- ─── Rescheduling clears the postponement ───────────────────────────────────
-- scheduleFixtureAsSession writes scheduled_at. A postponed fixture that is
-- given a new kick-off is scheduled again — otherwise it would sit at
-- 'postponed' with a date on it, and drop out of the standings forever.

CREATE OR REPLACE FUNCTION public.tg_league_fixtures_reschedule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'postponed'
     AND NEW.scheduled_at IS NOT NULL
     AND NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at THEN
    NEW.status := 'scheduled';
    NEW.postpone_requested_by := NULL;
    NEW.postpone_requested_at := NULL;
    NEW.postpone_reason := NULL;
    NEW.postpone_decided_by := NULL;
    NEW.postpone_decided_at := NULL;
    NEW.postpone_decision := NULL;
    -- A new kick-off is a new deadline, so the squads reopen with it.
    NEW.home_squad_locked_at := NULL;
    NEW.away_squad_locked_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS league_fixtures_reschedule ON public.league_fixtures;
CREATE TRIGGER league_fixtures_reschedule
BEFORE UPDATE OF scheduled_at ON public.league_fixtures
FOR EACH ROW EXECUTE FUNCTION public.tg_league_fixtures_reschedule();
