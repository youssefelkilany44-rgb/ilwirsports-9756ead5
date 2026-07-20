-- Close two authorization gaps reported by the database security scanner.
-- Forward-only and idempotent: historical migrations remain untouched.

-- ---------------------------------------------------------------------------
-- flex_matches: keep actor membership true on both OLD and NEW rows, then
-- enforce a narrow participant update surface and evidence-backed transitions.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "flex_matches side or organizer update" ON public.flex_matches;

CREATE POLICY "flex_matches side or organizer update"
  ON public.flex_matches FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.flex_players p
      WHERE p.id IN (
        flex_matches.side_a_player_id,
        flex_matches.side_b_player_id,
        flex_matches.partner_a_id,
        flex_matches.partner_b_id
      )
      AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.league_seasons s
      JOIN public.leagues l ON l.id = s.league_id
      WHERE s.id = flex_matches.season_id
        AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.flex_players p
      WHERE p.id IN (
        flex_matches.side_a_player_id,
        flex_matches.side_b_player_id,
        flex_matches.partner_a_id,
        flex_matches.partner_b_id
      )
      AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.league_seasons s
      JOIN public.leagues l ON l.id = s.league_id
      WHERE s.id = flex_matches.season_id
        AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role))
    )
  );

CREATE OR REPLACE FUNCTION public.guard_flex_match_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  is_manager boolean := false;
  is_side_a boolean := false;
  is_side_b boolean := false;
  required_attendance integer;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF actor IS NULL THEN
    RAISE EXCEPTION 'flex_match_update_unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- Identifiers, ownership and match format are immutable after creation.
  IF to_jsonb(NEW) - ARRAY[
      'status', 'session_id', 'qr_token', 'qr_token_expires_at',
      'side_a_scanned_at', 'side_b_scanned_at'
    ] IS DISTINCT FROM
    to_jsonb(OLD) - ARRAY[
      'status', 'session_id', 'qr_token', 'qr_token_expires_at',
      'side_a_scanned_at', 'side_b_scanned_at'
    ]
  THEN
    RAISE EXCEPTION 'flex_match_protected_fields' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = OLD.season_id
      AND (l.organizer_id = actor OR public.has_role(actor, 'admin'::public.app_role))
  ) INTO is_manager;

  IF is_manager THEN
    RETURN NEW;
  END IF;

  SELECT
    bool_or(p.user_id = actor AND p.id IN (OLD.side_a_player_id, OLD.partner_a_id)),
    bool_or(p.user_id = actor AND p.id IN (OLD.side_b_player_id, OLD.partner_b_id))
  INTO is_side_a, is_side_b
  FROM public.flex_players p
  WHERE p.id IN (
    OLD.side_a_player_id, OLD.side_b_player_id, OLD.partner_a_id, OLD.partner_b_id
  );

  is_side_a := COALESCE(is_side_a, false);
  is_side_b := COALESCE(is_side_b, false);
  IF NOT (is_side_a OR is_side_b) THEN
    RAISE EXCEPTION 'flex_match_update_forbidden' USING ERRCODE = '42501';
  END IF;

  IF NEW.session_id IS DISTINCT FROM OLD.session_id
    AND OLD.status NOT IN ('proposed', 'accepted')
  THEN
    RAISE EXCEPTION 'flex_match_session_locked' USING ERRCODE = '42501';
  END IF;

  IF NEW.qr_token IS DISTINCT FROM OLD.qr_token
    OR NEW.qr_token_expires_at IS DISTINCT FROM OLD.qr_token_expires_at
  THEN
    IF NOT is_side_b OR OLD.status <> 'accepted' OR NEW.status <> 'accepted' THEN
      RAISE EXCEPTION 'flex_match_qr_update_forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.side_a_scanned_at IS DISTINCT FROM OLD.side_a_scanned_at THEN
    IF NOT is_side_a OR OLD.side_a_scanned_at IS NOT NULL OR NEW.side_a_scanned_at IS NULL THEN
      RAISE EXCEPTION 'flex_match_side_a_scan_forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.side_b_scanned_at IS DISTINCT FROM OLD.side_b_scanned_at THEN
    IF NOT is_side_b OR OLD.side_b_scanned_at IS NOT NULL OR NEW.side_b_scanned_at IS NULL THEN
      RAISE EXCEPTION 'flex_match_side_b_scan_forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'proposed' AND NEW.status IN ('accepted', 'void') THEN
      IF NOT is_side_b THEN
        RAISE EXCEPTION 'flex_match_response_requires_opponent' USING ERRCODE = '42501';
      END IF;
    ELSIF OLD.status = 'accepted' AND NEW.status = 'attended' THEN
      required_attendance := CASE WHEN OLD.partner_a_id IS NULL AND OLD.partner_b_id IS NULL THEN 2 ELSE 4 END;
      IF NOT (
        (NEW.side_a_scanned_at IS NOT NULL AND NEW.side_b_scanned_at IS NOT NULL)
        OR (SELECT count(*) FROM public.flex_match_attendance a WHERE a.match_id = OLD.id) >= required_attendance
      ) THEN
        RAISE EXCEPTION 'flex_match_attendance_not_proven' USING ERRCODE = '42501';
      END IF;
    ELSIF OLD.status = 'attended' AND NEW.status = 'reported' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.flex_match_results r
        WHERE r.match_id = OLD.id AND r.status = 'pending_confirm' AND r.reported_by = actor
      ) THEN
        RAISE EXCEPTION 'flex_match_result_not_proven' USING ERRCODE = '42501';
      END IF;
    ELSIF OLD.status = 'reported' AND NEW.status = 'confirmed' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.flex_match_results r
        WHERE r.match_id = OLD.id AND r.status IN ('confirmed', 'auto_confirmed')
          AND (r.confirmed_by = actor OR r.status = 'auto_confirmed')
      ) THEN
        RAISE EXCEPTION 'flex_match_confirmation_not_proven' USING ERRCODE = '42501';
      END IF;
    ELSIF OLD.status = 'reported' AND NEW.status = 'disputed' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.flex_match_results r
        WHERE r.match_id = OLD.id AND r.status = 'disputed' AND r.reported_by <> actor
      ) THEN
        RAISE EXCEPTION 'flex_match_dispute_not_proven' USING ERRCODE = '42501';
      END IF;
    ELSE
      RAISE EXCEPTION 'flex_match_invalid_transition' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_flex_match_update ON public.flex_matches;
CREATE TRIGGER guard_flex_match_update
  BEFORE UPDATE ON public.flex_matches
  FOR EACH ROW EXECUTE FUNCTION public.guard_flex_match_update();

REVOKE ALL ON FUNCTION public.guard_flex_match_update() FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- league_teams: financial registration data stays on the base table and is
-- readable only by the captain, organizer/admin, or service role. Public UI
-- uses an explicit safe projection that cannot expose future private columns.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "league_teams readable by signed in" ON public.league_teams;
DROP POLICY IF EXISTS "league_teams captain update own pending" ON public.league_teams;

CREATE POLICY "league_teams captain reads own"
  ON public.league_teams FOR SELECT TO authenticated
  USING (captain_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.list_public_league_teams(
  _season_id uuid DEFAULT NULL,
  _team_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  season_id uuid,
  name text,
  club_id uuid,
  captain_user_id uuid,
  status text,
  featured boolean,
  created_at timestamptz,
  captain_display_name text,
  captain_avatar_url text,
  captain_display_tier text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.season_id,
    t.name,
    t.club_id,
    t.captain_user_id,
    t.status,
    COALESCE(t.featured, false),
    t.created_at,
    p.display_name,
    p.avatar_url,
    p.display_tier::text
  FROM public.league_teams t
  LEFT JOIN public.profiles p ON p.id = t.captain_user_id
  WHERE auth.uid() IS NOT NULL
    AND (_season_id IS NULL OR t.season_id = _season_id)
    AND (_team_ids IS NULL OR t.id = ANY(_team_ids))
  ORDER BY t.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.list_public_league_teams(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_league_teams(uuid, uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_league_team_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF actor IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.league_seasons s
    JOIN public.leagues l ON l.id = s.league_id
    WHERE s.id = OLD.season_id
      AND (l.organizer_id = actor OR public.has_role(actor, 'admin'::public.app_role))
  ) THEN
    RAISE EXCEPTION 'league_team_update_forbidden' USING ERRCODE = '42501';
  END IF;

  IF NEW.season_id IS DISTINCT FROM OLD.season_id
    OR NEW.captain_user_id IS DISTINCT FROM OLD.captain_user_id
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'league_team_protected_fields' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_league_team_update ON public.league_teams;
CREATE TRIGGER guard_league_team_update
  BEFORE UPDATE ON public.league_teams
  FOR EACH ROW EXECUTE FUNCTION public.guard_league_team_update();

REVOKE ALL ON FUNCTION public.guard_league_team_update() FROM PUBLIC;
