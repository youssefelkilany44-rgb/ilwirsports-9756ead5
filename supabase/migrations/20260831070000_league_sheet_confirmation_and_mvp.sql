-- Opponent confirmation of the team score sheet, and league MVP voting.
--
-- Two gaps the matchday still had after 20260831050000 (squads) and
-- 20260831060000 (score sheet):
--
--   1. The score sheet was the organizer's word and nothing else. A Flex match
--      result has been two-sided since it shipped — reportFlexResult puts it in
--      `pending_confirm`, the opponent confirms or disputes, and a dispute goes
--      to the organizer. A Team League fixture had no equivalent: whatever the
--      organizer typed was the record, and neither captain could say otherwise.
--
--   2. Tournaments have had `tournament_mvp_votes` since 20260510152021.
--      Leagues had no MVP at all — a whole season with no player of the match.
--
-- A team fixture has two sides, so "the opponent" is both captains: the sheet
-- is confirmed only when both have signed it. Either one can dispute, and a
-- dispute goes to the organizer exactly as a flex dispute does.

DO $$ BEGIN
  CREATE TYPE public.league_sheet_status AS ENUM
    ('draft','pending_confirm','confirmed','disputed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.league_fixtures
  ADD COLUMN IF NOT EXISTS sheet_status public.league_sheet_status NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS sheet_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS sheet_submitted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS home_sheet_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS home_sheet_confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS away_sheet_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS away_sheet_confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sheet_dispute_note text,
  ADD COLUMN IF NOT EXISTS sheet_disputed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sheet_disputed_at timestamptz;

COMMENT ON COLUMN public.league_fixtures.sheet_status IS
  'draft -> pending_confirm (organizer submits) -> confirmed (BOTH captains sign) | disputed (either captain objects; organizer resolves).';

CREATE INDEX IF NOT EXISTS league_fixtures_sheet_status_idx
  ON public.league_fixtures (season_id, sheet_status);

-- ─── A submitted sheet is frozen ────────────────────────────────────────────
-- Editing the events under a captain who has already signed them would make
-- the signature worthless. The organizer reopens the sheet to edit it, which
-- clears both signatures.

CREATE OR REPLACE FUNCTION public.tg_league_match_events_sheet_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _status public.league_sheet_status;
  _fixture uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    _fixture := OLD.fixture_id;
  ELSE
    _fixture := NEW.fixture_id;
  END IF;

  SELECT f.sheet_status INTO _status
    FROM public.league_fixtures f WHERE f.id = _fixture;

  IF _status IN ('pending_confirm','confirmed') THEN
    RAISE EXCEPTION 'This score sheet has been submitted. Reopen it before changing anything.';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS league_match_events_sheet_lock ON public.league_match_events;
CREATE TRIGGER league_match_events_sheet_lock
BEFORE INSERT OR UPDATE OR DELETE ON public.league_match_events
FOR EACH ROW EXECUTE FUNCTION public.tg_league_match_events_sheet_lock();

-- ─── Captain signs, or objects ──────────────────────────────────────────────
-- SECURITY DEFINER: the captain owns neither the fixture row nor the league,
-- and the RLS on league_fixtures does not let them update it. The RPC is the
-- only door, and it checks who is asking.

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
    FROM public.league_fixtures WHERE id = _fixture_id;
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

  -- Confirmed only when BOTH sides have signed. A fixture has two teams and
  -- one signature is not agreement.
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

CREATE OR REPLACE FUNCTION public.dispute_league_match_sheet(_fixture_id uuid, _note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _home uuid;
  _away uuid;
  _status public.league_sheet_status;
BEGIN
  IF _note IS NULL OR length(btrim(_note)) < 2 THEN
    RAISE EXCEPTION 'Say what is wrong with the sheet';
  END IF;

  SELECT home_team_id, away_team_id, sheet_status
    INTO _home, _away, _status
    FROM public.league_fixtures WHERE id = _fixture_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture not found';
  END IF;
  IF _status <> 'pending_confirm' THEN
    RAISE EXCEPTION 'This score sheet is not waiting for confirmation';
  END IF;
  IF NOT (public.is_league_team_captain(_home, auth.uid())
          OR public.is_league_team_captain(_away, auth.uid())) THEN
    RAISE EXCEPTION 'Only the two captains can dispute this score sheet';
  END IF;

  UPDATE public.league_fixtures
     SET sheet_status = 'disputed',
         sheet_dispute_note = btrim(_note),
         sheet_disputed_by = auth.uid(),
         sheet_disputed_at = now()
   WHERE id = _fixture_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.confirm_league_match_sheet(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.dispute_league_match_sheet(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_league_match_sheet(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.dispute_league_match_sheet(uuid, text) TO authenticated, service_role;

-- ─── League MVP ─────────────────────────────────────────────────────────────
-- Tournaments have had tournament_mvp_votes since 20260510152021. A league
-- season had no player of the match at all.

CREATE TABLE IF NOT EXISTS public.league_mvp_votes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fixture_id        uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE,
  voter_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  candidate_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  -- One vote each, changeable. Enforced here rather than by refusing the
  -- second insert, so a player can move their vote without an error.
  UNIQUE (fixture_id, voter_id)
);

CREATE INDEX IF NOT EXISTS league_mvp_votes_fixture_idx
  ON public.league_mvp_votes (fixture_id);
CREATE INDEX IF NOT EXISTS league_mvp_votes_candidate_idx
  ON public.league_mvp_votes (candidate_user_id);

CREATE OR REPLACE FUNCTION public.tg_league_mvp_votes_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _status public.league_fixture_status;
BEGIN
  IF NEW.voter_id = NEW.candidate_user_id THEN
    RAISE EXCEPTION 'You cannot vote for yourself';
  END IF;

  SELECT f.status INTO _status FROM public.league_fixtures f WHERE f.id = NEW.fixture_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture not found';
  END IF;
  IF _status <> 'played' THEN
    RAISE EXCEPTION 'Voting opens once the match has been played';
  END IF;

  -- Both the voter and the candidate must have been named for this match.
  -- Anyone can read a fixture; only the people who were there get a say.
  IF NOT EXISTS (
    SELECT 1 FROM public.league_fixture_squads s
    WHERE s.fixture_id = NEW.fixture_id AND s.user_id = NEW.voter_id
  ) THEN
    RAISE EXCEPTION 'Only players named for this match can vote';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.league_fixture_squads s
    WHERE s.fixture_id = NEW.fixture_id AND s.user_id = NEW.candidate_user_id
  ) THEN
    RAISE EXCEPTION 'That player was not named for this match';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS league_mvp_votes_guard ON public.league_mvp_votes;
CREATE TRIGGER league_mvp_votes_guard
BEFORE INSERT OR UPDATE ON public.league_mvp_votes
FOR EACH ROW EXECUTE FUNCTION public.tg_league_mvp_votes_guard();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_mvp_votes TO authenticated;
GRANT ALL ON public.league_mvp_votes TO service_role;
ALTER TABLE public.league_mvp_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "league mvp read" ON public.league_mvp_votes;
CREATE POLICY "league mvp read"
  ON public.league_mvp_votes FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "league mvp vote own" ON public.league_mvp_votes;
CREATE POLICY "league mvp vote own"
  ON public.league_mvp_votes FOR INSERT TO authenticated
  WITH CHECK (voter_id = auth.uid());

DROP POLICY IF EXISTS "league mvp change own" ON public.league_mvp_votes;
CREATE POLICY "league mvp change own"
  ON public.league_mvp_votes FOR UPDATE TO authenticated
  USING (voter_id = auth.uid())
  WITH CHECK (voter_id = auth.uid());

DROP POLICY IF EXISTS "league mvp withdraw own" ON public.league_mvp_votes;
CREATE POLICY "league mvp withdraw own"
  ON public.league_mvp_votes FOR DELETE TO authenticated
  USING (voter_id = auth.uid());
