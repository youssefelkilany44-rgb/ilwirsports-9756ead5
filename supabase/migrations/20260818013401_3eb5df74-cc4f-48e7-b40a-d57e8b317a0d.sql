-- =========================================================================
-- league_teams: financial data restricted; captain self-approval removed
-- =========================================================================
DROP POLICY IF EXISTS "league_teams readable by signed in" ON public.league_teams;
DROP POLICY IF EXISTS "league_teams captain update own pending" ON public.league_teams;
DROP POLICY IF EXISTS "league_teams captain reads own" ON public.league_teams;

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
    t.status::text,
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

-- =========================================================================
-- tournament_registrations: no self-approval, no self-edit of money fields
-- =========================================================================
CREATE OR REPLACE FUNCTION public.guard_tournament_registration_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  is_manager boolean := false;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF actor IS NULL THEN
    RAISE EXCEPTION 'treg_update_unauthenticated' USING ERRCODE = '42501';
  END IF;

  SELECT (
    public.has_role(actor, 'admin'::public.app_role)
    OR public.has_role(actor, 'super_admin'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.tournaments t
      WHERE t.id = OLD.tournament_id AND t.created_by = actor
    )
  ) INTO is_manager;

  IF is_manager THEN
    RETURN NEW;
  END IF;

  IF OLD.user_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'treg_update_forbidden' USING ERRCODE = '42501';
  END IF;

  -- Self-service surface: withdraw a pending registration, or attach a
  -- payment reference while it is still awaiting approval.
  IF to_jsonb(NEW) - ARRAY['status', 'payment_method', 'payment_ref', 'cancelled_at', 'cancel_reason', 'updated_at']
     IS DISTINCT FROM
     to_jsonb(OLD) - ARRAY['status', 'payment_method', 'payment_ref', 'cancelled_at', 'cancel_reason', 'updated_at']
  THEN
    RAISE EXCEPTION 'treg_protected_fields' USING ERRCODE = '42501';
  END IF;

  IF (NEW.payment_method IS DISTINCT FROM OLD.payment_method
      OR NEW.payment_ref IS DISTINCT FROM OLD.payment_ref)
     AND OLD.status <> 'pending_payment'::public.tournament_registration_status
  THEN
    RAISE EXCEPTION 'treg_payment_locked' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      OLD.status IN (
        'pending_payment'::public.tournament_registration_status,
        'waitlist'::public.tournament_registration_status
      )
      AND NEW.status = 'withdrawn'::public.tournament_registration_status
    ) THEN
      RAISE EXCEPTION 'treg_invalid_transition' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_tournament_registration_update ON public.tournament_registrations;
CREATE TRIGGER guard_tournament_registration_update
  BEFORE UPDATE ON public.tournament_registrations
  FOR EACH ROW EXECUTE FUNCTION public.guard_tournament_registration_update();

REVOKE ALL ON FUNCTION public.guard_tournament_registration_update() FROM PUBLIC;

-- =========================================================================
-- session_participants: self updates limited to RSVP / leaving
-- =========================================================================
CREATE OR REPLACE FUNCTION public.guard_session_participant_update()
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

  IF actor IS NULL THEN
    RAISE EXCEPTION 'participant_update_unauthenticated' USING ERRCODE = '42501';
  END IF;

  IF public.is_session_host(OLD.session_id, actor)
     OR public.has_role(actor, 'admin'::public.app_role)
  THEN
    RETURN NEW;
  END IF;

  IF OLD.user_id IS DISTINCT FROM actor THEN
    RAISE EXCEPTION 'participant_update_forbidden' USING ERRCODE = '42501';
  END IF;

  -- Moderation, confirmation, attendance and payment links are host-controlled.
  IF to_jsonb(NEW) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at']
     IS DISTINCT FROM
     to_jsonb(OLD) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at']
  THEN
    RAISE EXCEPTION 'participant_protected_fields' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      OLD.status IN ('joined'::public.participant_status, 'waitlist'::public.participant_status)
      AND NEW.status = 'left'::public.participant_status
    ) THEN
      RAISE EXCEPTION 'participant_invalid_transition' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_session_participant_update ON public.session_participants;
CREATE TRIGGER guard_session_participant_update
  BEFORE UPDATE ON public.session_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_participant_update();

REVOKE ALL ON FUNCTION public.guard_session_participant_update() FROM PUBLIC;