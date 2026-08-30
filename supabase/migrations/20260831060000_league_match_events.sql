-- The matchday score sheet: who scored, who assisted, who was booked.
--
-- `league_fixtures` has carried home_score and away_score since 20260617211958
-- and nothing else. A league season could tell you 3-1 and never who scored,
-- so there were no scorers, no assists, no discipline record and no golden
-- boot anywhere in Team League. Migration 20260831050000 gave a fixture a
-- named squad; this gives that squad something to have done.
--
-- The scoreline stays where it is. `league_standings` is derived from
-- `league_fixtures.home_score/away_score` by recompute_league_standings, and
-- this table deliberately does not feed it: a mis-attributed goal must never
-- be able to move a table. Events are attribution, and the console says so
-- when the goals and the scoreline disagree.

DO $$ BEGIN
  CREATE TYPE public.league_match_event_kind AS ENUM
    ('goal','own_goal','assist','yellow','red');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.league_match_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fixture_id  uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE,
  team_id     uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind        public.league_match_event_kind NOT NULL,
  -- Minute is optional: a pickup league organiser recording a result an hour
  -- later has a scorer and no clock, and refusing the event would lose it.
  minute      integer CHECK (minute IS NULL OR (minute BETWEEN 0 AND 200)),
  note        text CHECK (note IS NULL OR length(note) <= 200),
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS league_match_events_fixture_idx
  ON public.league_match_events (fixture_id, team_id);
CREATE INDEX IF NOT EXISTS league_match_events_user_idx
  ON public.league_match_events (user_id, kind);

-- ─── The one rule: you can only be credited for a match you were named in ───

CREATE OR REPLACE FUNCTION public.tg_league_match_events_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _in_fixture boolean;
BEGIN
  SELECT (f.home_team_id = NEW.team_id OR f.away_team_id = NEW.team_id)
    INTO _in_fixture
    FROM public.league_fixtures f
   WHERE f.id = NEW.fixture_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture not found';
  END IF;
  IF NOT COALESCE(_in_fixture, false) THEN
    RAISE EXCEPTION 'That team is not playing in this fixture';
  END IF;

  -- Named in the matchday squad, or — for a fixture whose squad was never
  -- submitted — at least on the season roster. Never a stranger.
  IF NOT EXISTS (
    SELECT 1 FROM public.league_fixture_squads s
    WHERE s.fixture_id = NEW.fixture_id AND s.team_id = NEW.team_id AND s.user_id = NEW.user_id
  ) AND NOT EXISTS (
    SELECT 1 FROM public.league_team_players p
    WHERE p.team_id = NEW.team_id AND p.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'That player was not named for this match';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS league_match_events_guard ON public.league_match_events;
CREATE TRIGGER league_match_events_guard
BEFORE INSERT OR UPDATE ON public.league_match_events
FOR EACH ROW EXECUTE FUNCTION public.tg_league_match_events_guard();

-- ─── Grants + RLS ───────────────────────────────────────────────────────────

GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_match_events TO authenticated;
GRANT ALL ON public.league_match_events TO service_role;
ALTER TABLE public.league_match_events ENABLE ROW LEVEL SECURITY;

-- A score sheet is public within the app, like the fixtures it belongs to.
DROP POLICY IF EXISTS "league match events read" ON public.league_match_events;
CREATE POLICY "league match events read"
  ON public.league_match_events FOR SELECT TO authenticated USING (true);

-- Writes are the organizer's. A captain naming their own team's scorers would
-- be writing the other side's discipline record too — one desk, one pen.
DROP POLICY IF EXISTS "league match events organizer writes" ON public.league_match_events;
CREATE POLICY "league match events organizer writes"
  ON public.league_match_events FOR ALL TO authenticated
  USING (
    public.is_league_team_organizer(team_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  )
  WITH CHECK (
    public.is_league_team_organizer(team_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );
