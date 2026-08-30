-- League team rosters, matchday squads, and the squad lock.
--
-- Until now a Team League "team" was a name and a captain id. `league_teams`
-- has no players, so nothing in the competition products could name who
-- actually plays: no roster, no matchday squad, and therefore nothing for a
-- score sheet, a substitution or a discipline record to attach to. Sessions
-- have had squads since 20260626000803 (`session_team_members`); competitions
-- never did.
--
-- Two tables, one rule:
--   league_team_players  — the season squad. Who is registered to this team.
--   league_fixture_squads — the matchday squad. Who is named for THIS fixture,
--                           chosen from the season squad, starters and bench.
--
-- The lock is what makes the squad mean anything competitively: once a squad
-- is locked — explicitly by the captain, or automatically two hours before
-- kick-off — it cannot be edited. That rule lives in a trigger, not in the
-- server function, because the server function is not the boundary: RLS grants
-- captains direct INSERT/UPDATE/DELETE on their own rows.

-- ─── Season roster ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.league_team_players (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id       uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shirt_number  integer CHECK (shirt_number IS NULL OR (shirt_number BETWEEN 0 AND 99)),
  position      text CHECK (position IS NULL OR position IN ('GK','DEF','MID','FWD')),
  added_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id)
);

-- One shirt number per team. NULLs are not compared in Postgres, so any number
-- of players may sit unnumbered.
CREATE UNIQUE INDEX IF NOT EXISTS league_team_players_shirt_uniq
  ON public.league_team_players (team_id, shirt_number)
  WHERE shirt_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS league_team_players_team_idx
  ON public.league_team_players (team_id);
CREATE INDEX IF NOT EXISTS league_team_players_user_idx
  ON public.league_team_players (user_id);

-- ─── Matchday squad ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.league_fixture_squads (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fixture_id   uuid NOT NULL REFERENCES public.league_fixtures(id) ON DELETE CASCADE,
  team_id      uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_starter   boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- A player is named once per fixture. This also stops a captain naming an
  -- opponent's player, since the squad-membership trigger checks the roster.
  UNIQUE (fixture_id, user_id)
);

CREATE INDEX IF NOT EXISTS league_fixture_squads_fixture_idx
  ON public.league_fixture_squads (fixture_id, team_id);

-- ─── Lock state ─────────────────────────────────────────────────────────────

ALTER TABLE public.league_fixtures
  ADD COLUMN IF NOT EXISTS home_squad_locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS away_squad_locked_at timestamptz;

COMMENT ON COLUMN public.league_fixtures.home_squad_locked_at IS
  'Set when the home captain locks their matchday squad. A squad is also treated as locked once now() >= scheduled_at - 2 hours.';

-- ─── Helpers ────────────────────────────────────────────────────────────────

-- Captain of a league team. SECURITY DEFINER so RLS policies can call it
-- without recursing through the league_teams policies.
CREATE OR REPLACE FUNCTION public.is_league_team_captain(_team_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.league_teams t
    WHERE t.id = _team_id AND t.captain_user_id = _user_id
  );
$$;

-- Organizer of the league a team plays in.
CREATE OR REPLACE FUNCTION public.is_league_team_organizer(_team_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.league_teams t
    JOIN public.league_seasons s ON s.id = t.season_id
    JOIN public.leagues l ON l.id = s.league_id
    WHERE t.id = _team_id
      AND (l.organizer_id = _user_id OR l.organizer_user_id = _user_id)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_league_team_captain(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_league_team_organizer(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_league_team_captain(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_league_team_organizer(uuid, uuid) TO authenticated, service_role;

-- How long before kick-off a squad freezes. One definition, mirrored by
-- SQUAD_LOCK_MINUTES_BEFORE_KICKOFF in src/lib/league-roster.ts.
CREATE OR REPLACE FUNCTION public.league_squad_lock_window()
RETURNS interval
LANGUAGE sql
IMMUTABLE
AS $$ SELECT interval '2 hours' $$;

GRANT EXECUTE ON FUNCTION public.league_squad_lock_window() TO authenticated, service_role;

-- ─── The lock, enforced ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tg_league_fixture_squads_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _team      uuid;
  _fixture   uuid;
  _scheduled timestamptz;
  _locked_at timestamptz;
  _in_fixture boolean;
BEGIN
  -- On DELETE the NEW record is unassigned, and touching a field of it raises.
  IF TG_OP = 'DELETE' THEN
    _team := OLD.team_id;
    _fixture := OLD.fixture_id;
  ELSE
    _team := NEW.team_id;
    _fixture := NEW.fixture_id;
  END IF;

  SELECT f.scheduled_at,
         CASE WHEN f.home_team_id = _team THEN f.home_squad_locked_at
              WHEN f.away_team_id = _team THEN f.away_squad_locked_at
              ELSE NULL END,
         (f.home_team_id = _team OR f.away_team_id = _team)
    INTO _scheduled, _locked_at, _in_fixture
    FROM public.league_fixtures f
   WHERE f.id = _fixture;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture not found';
  END IF;

  IF NOT COALESCE(_in_fixture, false) THEN
    RAISE EXCEPTION 'That team is not playing in this fixture';
  END IF;

  IF _locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'This matchday squad is locked and can no longer be changed';
  END IF;

  IF _scheduled IS NOT NULL AND now() >= _scheduled - public.league_squad_lock_window() THEN
    RAISE EXCEPTION 'Matchday squads lock 2 hours before kick-off';
  END IF;

  -- A named player must be on the season roster of the team naming them.
  IF TG_OP <> 'DELETE' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.league_team_players p
      WHERE p.team_id = NEW.team_id AND p.user_id = NEW.user_id
    ) THEN
      RAISE EXCEPTION 'That player is not on this team''s roster';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS league_fixture_squads_guard ON public.league_fixture_squads;
CREATE TRIGGER league_fixture_squads_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.league_fixture_squads
FOR EACH ROW EXECUTE FUNCTION public.tg_league_fixture_squads_guard();

-- A lock is one-way from this table's point of view. Only the organizer may
-- reopen one, and they do it through league_fixtures directly.
CREATE OR REPLACE FUNCTION public.lock_league_fixture_squad(_fixture_id uuid, _team_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _home uuid;
  _away uuid;
  _now  timestamptz := now();
BEGIN
  IF NOT (public.is_league_team_captain(_team_id, auth.uid())
          OR public.is_league_team_organizer(_team_id, auth.uid())
          OR public.has_role(auth.uid(), 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'Only the captain or the organizer can lock this squad';
  END IF;

  SELECT home_team_id, away_team_id INTO _home, _away
    FROM public.league_fixtures WHERE id = _fixture_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture not found';
  END IF;

  IF _team_id = _home THEN
    UPDATE public.league_fixtures
       SET home_squad_locked_at = COALESCE(home_squad_locked_at, _now)
     WHERE id = _fixture_id
     RETURNING home_squad_locked_at INTO _now;
  ELSIF _team_id = _away THEN
    UPDATE public.league_fixtures
       SET away_squad_locked_at = COALESCE(away_squad_locked_at, _now)
     WHERE id = _fixture_id
     RETURNING away_squad_locked_at INTO _now;
  ELSE
    RAISE EXCEPTION 'That team is not playing in this fixture';
  END IF;

  RETURN _now;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.lock_league_fixture_squad(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lock_league_fixture_squad(uuid, uuid) TO authenticated, service_role;

-- ─── Grants + RLS ───────────────────────────────────────────────────────────

GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_team_players TO authenticated;
GRANT SELECT ON public.league_team_players TO anon;
GRANT ALL ON public.league_team_players TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_fixture_squads TO authenticated;
GRANT ALL ON public.league_fixture_squads TO service_role;

ALTER TABLE public.league_team_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.league_fixture_squads ENABLE ROW LEVEL SECURITY;

-- Rosters are public within a league: opponents, and anyone reading a fixture,
-- need to see who is registered. Same stance as "fixtures readable by signed in".
DROP POLICY IF EXISTS "league roster read" ON public.league_team_players;
CREATE POLICY "league roster read"
  ON public.league_team_players FOR SELECT USING (true);

DROP POLICY IF EXISTS "league roster captain writes" ON public.league_team_players;
CREATE POLICY "league roster captain writes"
  ON public.league_team_players FOR ALL TO authenticated
  USING (
    public.is_league_team_captain(team_id, auth.uid())
    OR public.is_league_team_organizer(team_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  )
  WITH CHECK (
    public.is_league_team_captain(team_id, auth.uid())
    OR public.is_league_team_organizer(team_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );

-- A player may take themselves off a roster without asking the captain.
DROP POLICY IF EXISTS "league roster self leave" ON public.league_team_players;
CREATE POLICY "league roster self leave"
  ON public.league_team_players FOR DELETE TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "league squads read" ON public.league_fixture_squads;
CREATE POLICY "league squads read"
  ON public.league_fixture_squads FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "league squads captain writes" ON public.league_fixture_squads;
CREATE POLICY "league squads captain writes"
  ON public.league_fixture_squads FOR ALL TO authenticated
  USING (
    public.is_league_team_captain(team_id, auth.uid())
    OR public.is_league_team_organizer(team_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  )
  WITH CHECK (
    public.is_league_team_captain(team_id, auth.uid())
    OR public.is_league_team_organizer(team_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  );

-- ─── Seed: every captain is on their own roster ─────────────────────────────
-- A team registered before this migration has a captain and no players. The
-- captain is unambiguously a member of their own team.
INSERT INTO public.league_team_players (team_id, user_id, added_by)
SELECT t.id, t.captain_user_id, t.captain_user_id
FROM public.league_teams t
ON CONFLICT (team_id, user_id) DO NOTHING;
