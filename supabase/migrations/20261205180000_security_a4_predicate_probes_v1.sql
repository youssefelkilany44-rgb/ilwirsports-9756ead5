-- Security batch A4 (idempotent). Apply via the Lovable SQL editor; Lovable does not auto-apply migrations.
-- These SECURITY DEFINER predicates answer "can user X see/do Y" for any X a caller passes,
-- so a signed-in user could probe other people's tournament/league/session relationships.
-- A caller may now only ask about itself; service_role keeps full use. Every RLS policy that
-- uses them passes auth.uid(), so policy behaviour is unchanged.

CREATE OR REPLACE FUNCTION public.can_read_league_mvp_vote(_fixture_id uuid, _voter_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _uid IS NOT NULL
    AND (auth.role() = 'service_role' OR _uid IS NOT DISTINCT FROM auth.uid())
    AND (
    _voter_id = _uid
    OR public.has_role(_uid, 'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM league_fixture_squads s
      WHERE s.fixture_id = _fixture_id AND s.user_id = _uid
    )
    OR EXISTS (
      SELECT 1 FROM league_fixtures f
      JOIN league_seasons se ON se.id = f.season_id
      JOIN leagues l ON l.id = se.league_id
      WHERE f.id = _fixture_id AND l.organizer_id = _uid
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_read_tournament_mvp_vote(_match_id uuid, _voter_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _uid IS NOT NULL
    AND (auth.role() = 'service_role' OR _uid IS NOT DISTINCT FROM auth.uid())
    AND (
    _voter_id = _uid
    OR public.has_role(_uid, 'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM tournament_matches m
      JOIN tournaments t ON t.id = m.tournament_id
      WHERE m.id = _match_id AND t.created_by = _uid
    )
    OR EXISTS (
      SELECT 1 FROM tournament_matches m
      JOIN tournament_registrations r ON r.tournament_id = m.tournament_id
      WHERE m.id = _match_id AND r.user_id = _uid
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.can_read_league_mvp_vote(uuid, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_read_tournament_mvp_vote(uuid, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_chat_in_session(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (auth.role() = 'service_role' OR _user_id IS NOT DISTINCT FROM auth.uid())
    AND public.is_session_unlocked(_session_id, _user_id)
$$;

CREATE OR REPLACE FUNCTION public.can_access_session_chat(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (auth.role() = 'service_role' OR _user_id IS NOT DISTINCT FROM auth.uid())
    AND public.is_session_unlocked(_session_id, _user_id)
$$;

GRANT EXECUTE ON FUNCTION public.can_chat_in_session(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_session_chat(uuid, uuid) TO authenticated, service_role;
