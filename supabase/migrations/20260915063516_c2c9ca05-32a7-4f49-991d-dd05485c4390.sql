-- 1) Hide session check-in QR tokens from direct table reads.
-- Hosts/scanners go through SECURITY DEFINER RPCs (issue_qr_nonce, verify_qr_scan,
-- get_session_qr_token) which are unaffected by column-level grants.
REVOKE SELECT (qr_token) ON public.sessions FROM anon;
REVOKE SELECT (qr_token) ON public.sessions FROM authenticated;

-- 2) Scoped read helpers for MVP votes (SECURITY DEFINER, pinned search_path,
-- authenticated-only per the secdef lockdown rules).
CREATE OR REPLACE FUNCTION public.can_read_league_mvp_vote(_fixture_id uuid, _voter_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _uid IS NOT NULL AND (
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
  SELECT _uid IS NOT NULL AND (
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

REVOKE EXECUTE ON FUNCTION public.can_read_league_mvp_vote(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_league_mvp_vote(uuid, uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.can_read_tournament_mvp_vote(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_tournament_mvp_vote(uuid, uuid, uuid) TO authenticated;

-- 3) Scope MVP vote reads to voter / participants / organizers / admins.
DROP POLICY "league mvp read" ON public.league_mvp_votes;
CREATE POLICY "league mvp read" ON public.league_mvp_votes
  FOR SELECT TO authenticated
  USING (public.can_read_league_mvp_vote(fixture_id, voter_id, auth.uid()));

DROP POLICY "mvp read" ON public.tournament_mvp_votes;
CREATE POLICY "mvp read" ON public.tournament_mvp_votes
  FOR SELECT TO authenticated
  USING (public.can_read_tournament_mvp_vote(match_id, voter_id, auth.uid()));

-- 4) Aggregate-only season MVP counts so standings never expose voter identity.
CREATE OR REPLACE FUNCTION public.season_mvp_counts(_season_id uuid)
RETURNS TABLE(candidate_user_id uuid, votes bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT v.candidate_user_id, count(*)::bigint
  FROM league_mvp_votes v
  JOIN league_fixtures f ON f.id = v.fixture_id
  WHERE f.season_id = _season_id
  GROUP BY v.candidate_user_id;
$$;
REVOKE EXECUTE ON FUNCTION public.season_mvp_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.season_mvp_counts(uuid) TO authenticated;