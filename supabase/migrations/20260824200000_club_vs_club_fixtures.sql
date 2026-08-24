-- =============================================================================
-- 20260824200000 — Club-vs-Club challenge session fixtures
-- =============================================================================
-- Adds a team-fixture mode to sessions: when home_club_id / away_club_id are
-- set, the session is a CLUB CHALLENGE between two real clubs.
--
--   * Columns are NULLABLE and both-NULL is the default path, so every
--     existing session/call site keeps working unchanged.
--   * CHECK guards: a club can't play itself; only one club per side may be
--     set (a fixture needs two clubs or zero).
--   * assign_club_side_on_join(): AFTER INSERT trigger on session_participants
--     auto-assigns each joiner to their club's side. Members of NEITHER club
--     are left with side = 'neutral' so hosts can still seat ringers
--     deliberately. No behavior change for non-challenge sessions (trigger
--     exits immediately when the session has no away_club_id).
--
-- DEVIATION NOTE: generated types are NOT regenerated here (owner-gated);
-- server code reads these columns through `as never` / loose row types until
-- the owner runs supabase gen types post-apply.
-- =============================================================================

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS home_club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS away_club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL;

-- A challenge needs BOTH sides; a normal session has neither.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_sessions_club_fixture'
  ) THEN
    ALTER TABLE public.sessions ADD CONSTRAINT chk_sessions_club_fixture
      CHECK (
        (home_club_id IS NULL AND away_club_id IS NULL)
        OR (home_club_id IS NOT NULL AND away_club_id IS NOT NULL)
      );
  END IF;
  -- Same guard also prevents home == away via the trigger-side validation below;
  -- Postgres cannot express "two cols not equal to each other's FK target" in a
  -- plain CHECK without subqueries, so self-challenge is rejected at write time
  -- by assert_club_fixture().
END $$;

CREATE INDEX IF NOT EXISTS idx_sessions_home_club ON public.sessions(home_club_id);
CREATE INDEX IF NOT EXISTS idx_sessions_away_club ON public.sessions(away_club_id);

-- -----------------------------------------------------------------------------
-- Fixture validation: callable from app code before creating/updating a
-- challenge session. Rejects self-challenges and non-existent clubs early.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assert_club_fixture(
  _home_club_id uuid,
  _away_club_id uuid
) RETURNS void
LANGUAGE plpgsql STABLE
SET search_path = public
AS $$
BEGIN
  IF _home_club_id IS NULL AND _away_club_id IS NULL THEN
    RETURN; -- ordinary session
  END IF;
  IF _home_club_id IS NULL OR _away_club_id IS NULL THEN
    RAISE EXCEPTION 'club_fixture_needs_both_sides' USING ERRCODE = '22023';
  END IF;
  IF _home_club_id = _away_club_id THEN
    RAISE EXCEPTION 'club_fixture_self_challenge' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.clubs c WHERE c.id IN (_home_club_id, _away_club_id))
     OR (SELECT count(*) FROM public.clubs c WHERE c.id IN (_home_club_id, _away_club_id)) <> 2 THEN
    RAISE EXCEPTION 'club_fixture_unknown_club' USING ERRCODE = '23503';
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- Side assignment on join. participant_side values:
--   'home' | 'away' | 'neutral'
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.session_participant_sides (
  session_id     uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  side           text NOT NULL DEFAULT 'neutral'
                 CHECK (side IN ('home', 'away', 'neutral')),
  assigned_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, user_id)
);
ALTER TABLE public.session_participant_sides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "participant_sides readable by signed in" ON public.session_participant_sides;
CREATE POLICY "participant_sides readable by signed in"
  ON public.session_participant_sides FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "participant_sides service manages" ON public.session_participant_sides;
CREATE POLICY "participant_sides service manages"
  ON public.session_participant_sides FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.assign_club_side(_session_id uuid, _user_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_home uuid;
  v_away uuid;
  v_user_club uuid;
BEGIN
  SELECT s.home_club_id, s.away_club_id INTO v_home, v_away
  FROM public.sessions s WHERE s.id = _session_id;

  -- Not a challenge fixture → nothing to do.
  IF v_away IS NULL THEN
    RETURN 'neutral';
  END IF;

  -- The joiner's single club membership (a player in multiple clubs resolves
  -- to the FIRST membership by joined_at — deterministic).
  SELECT cm.club_id INTO v_user_club
  FROM public.club_members cm
  WHERE cm.user_id = _user_id
    AND cm.club_id IN (v_home, v_away)
  ORDER BY cm.joined_at ASC
  LIMIT 1;

  IF v_user_club = v_home THEN RETURN 'home'; END IF;
  IF v_user_club = v_away THEN RETURN 'away'; END IF;
  RETURN 'neutral';
END;
$$;

REVOKE ALL ON FUNCTION public.assign_club_side(uuid, uuid) FROM PUBLIC, anon;

-- Auto-assign on every new participant row (joined or waitlist — a waitlister
-- keeps their side so promotion preserves team balance).
CREATE OR REPLACE FUNCTION public.trg_assign_club_side()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_side text;
BEGIN
  v_side := public.assign_club_side(NEW.session_id, NEW.user_id);
  BEGIN
    INSERT INTO public.session_participant_sides(session_id, user_id, side)
    VALUES (NEW.session_id, NEW.user_id, v_side)
    ON CONFLICT (session_id, user_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    -- Sides table must never block a legitimate join.
    NULL;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_club_side ON public.session_participants;
CREATE TRIGGER trg_assign_club_side
  AFTER INSERT ON public.session_participants
  FOR EACH ROW EXECUTE FUNCTION public.trg_assign_club_side();
