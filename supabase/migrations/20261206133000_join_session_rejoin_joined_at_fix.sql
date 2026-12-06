-- 20261206 #2 — rejoin must go to the back of the waitlist (guard-compatible).
--
-- Live-verified 2026-12-06: A joined a full session's waitlist before B,
-- left, rejoined, and was promoted ahead of B because the rejoin kept the
-- stale joined_at. The leave dialog itself promises rejoins go to the back.
--
-- This REPLACES 20261206130000 (merged as #393), which regressed the live
-- join_session: it was based on 20260915100000 and dropped the
-- ilwir.join_authorized set_config injection applied live by
-- 20260915120000, and its joined_at restamp tripped
-- guard_session_participant_update's protected-fields check (live rejoins
-- were rejected with participant_protected_fields).
--
-- Fix (both halves, forward-only):
--   1. join_session = 20260915100000 body + the 20260915120000
--      ilwir.join_authorized injection + joined_at restamped to now() on the
--      ON CONFLICT path only when the existing row is 'left'. Active
--      re-calls keep their original queue position.
--   2. guard_session_participant_update = 20260918140000 version + a narrow
--      carve-out: joined_at may change only as part of an authorized
--      rejoin (left -> joined/waitlist with ilwir.join_authorized set by
--      join_session). Direct joined_at PATCHes stay denied.
--
-- Owner action: applied through the approved Supabase/Lovable SQL path.
-- This file is intentionally not executed by the application or local tests.

CREATE OR REPLACE FUNCTION public.join_session(_session_id uuid)
RETURNS public.participant_status
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  _cap int;
  _active int;
  _status public.participant_status;
  _uid uuid := auth.uid();
  _visibility public.session_visibility;
  _access text;
  _club uuid;
  _host uuid;
  _gender text;
  _profile_gender text;
  _profile_phone text;
  _existing public.participant_status;
  _allowed boolean;
  _approved boolean;
  _joins_locked boolean;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- The row lock serializes capacity decisions for this session.
  SELECT capacity, visibility, access, club_id, host_id, gender, joins_locked
    INTO _cap, _visibility, _access, _club, _host, _gender, _joins_locked
    FROM public.sessions
   WHERE id = _session_id
   FOR UPDATE;
  IF _cap IS NULL THEN
    RAISE EXCEPTION 'Session not found';
  END IF;

  SELECT status
    INTO _existing
    FROM public.session_participants
   WHERE session_id = _session_id
     AND user_id = _uid;

  -- A kick is a moderation decision. Only an explicit host/staff action may
  -- clear it; re-calling this RPC must never reactivate the row.
  IF _existing = 'kicked'::public.participant_status THEN
    RAISE EXCEPTION 'You were removed from this session' USING ERRCODE = 'P0001';
  END IF;

  -- Idempotent replay for active membership, including a waitlisted player.
  IF _existing IS NOT NULL
     AND _existing IN ('joined', 'attended', 'waitlist') THEN
    RETURN _existing;
  END IF;

  IF COALESCE(_joins_locked, false) AND _uid <> _host THEN
    RAISE EXCEPTION 'Joins are locked for this session' USING ERRCODE = 'P0001';
  END IF;

  _allowed := _visibility = 'public'::public.session_visibility
    OR _uid = _host
    OR (
      _visibility = 'club'::public.session_visibility
      AND _club IS NOT NULL
      AND public.is_club_member(_club, _uid)
    )
    OR public.has_session_invite(_session_id, _uid);

  IF NOT _allowed THEN
    RAISE EXCEPTION 'This is a private session - an invite is required to join';
  END IF;

  IF _access = 'private'
     AND _uid <> _host
     AND NOT public.has_session_invite(_session_id, _uid) THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.session_access_requests
       WHERE session_id = _session_id
         AND user_id = _uid
         AND status = 'approved'
    ) INTO _approved;

    IF NOT _approved THEN
      RAISE EXCEPTION 'Host approval required to join this private session';
    END IF;
  END IF;

  IF _uid <> _host THEN
    SELECT gender, phone
      INTO _profile_gender, _profile_phone
      FROM public.profiles
     WHERE id = _uid;

    IF _profile_phone IS NULL OR length(btrim(_profile_phone)) = 0 THEN
      RAISE EXCEPTION 'Add your number before joining your first session'
        USING ERRCODE = 'P0001';
    END IF;

    IF _gender IN ('male', 'female') THEN
      IF _profile_gender IS NULL THEN
        RAISE EXCEPTION 'Set your category in your profile to join this session'
          USING ERRCODE = 'P0001';
      END IF;

      IF (_gender = 'male' AND _profile_gender <> 'male')
         OR (_gender = 'female' AND _profile_gender <> 'female') THEN
        RAISE EXCEPTION 'This session has a player restriction'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  SELECT count(*)
    INTO _active
    FROM public.session_participants
   WHERE session_id = _session_id
     AND status IN (
       'joined'::public.participant_status,
       'attended'::public.participant_status
     );

  IF _active < _cap THEN
    _status := 'joined';
  ELSE
    _status := 'waitlist';
  END IF;

  PERFORM set_config('ilwir.join_authorized', _session_id::text || ':' || _uid::text, true);

  INSERT INTO public.session_participants(session_id, user_id, status)
  VALUES (_session_id, _uid, _status)
  ON CONFLICT (session_id, user_id)
  DO UPDATE SET
    status = EXCLUDED.status,
    joined_at = CASE
      WHEN session_participants.status = 'left'::public.participant_status
        THEN now()
      ELSE session_participants.joined_at
    END;

  PERFORM set_config('ilwir.join_authorized', '', true);

  RETURN _status;
END
$function$;

REVOKE ALL ON FUNCTION public.join_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_session(uuid) TO authenticated;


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
  -- The two check-in enrichment columns are owner-writable write-once
  -- (migration 20260918140000): first set wins, later changes rejected.
  IF to_jsonb(NEW) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at', 'venue_type_at_attended', 'weather_tone_at_attended']
     IS DISTINCT FROM
     to_jsonb(OLD) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at', 'venue_type_at_attended', 'weather_tone_at_attended']
  THEN
    -- joined_at may be restamped only as part of an authorized rejoin
    -- (left -> joined/waitlist via join_session). Everything else stays denied.
    IF NOT (
      OLD.status = 'left'::public.participant_status
      AND NEW.status IN ('joined'::public.participant_status, 'waitlist'::public.participant_status)
      AND OLD.user_id = actor
      AND current_setting('ilwir.join_authorized', true) = OLD.session_id::text || ':' || actor::text
      AND NEW.joined_at IS DISTINCT FROM OLD.joined_at
      AND to_jsonb(NEW) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at', 'venue_type_at_attended', 'weather_tone_at_attended', 'joined_at']
          IS NOT DISTINCT FROM
          to_jsonb(OLD) - ARRAY['status', 'rsvp_status', 'rsvp_eta_min', 'rsvp_at', 'reconfirmed_at', 'venue_type_at_attended', 'weather_tone_at_attended', 'joined_at']
    ) THEN
      RAISE EXCEPTION 'participant_protected_fields' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.venue_type_at_attended IS DISTINCT FROM OLD.venue_type_at_attended
     AND OLD.venue_type_at_attended IS NOT NULL THEN
    RAISE EXCEPTION 'participant_enrichment_frozen' USING ERRCODE = '42501';
  END IF;
  IF NEW.weather_tone_at_attended IS DISTINCT FROM OLD.weather_tone_at_attended
     AND OLD.weather_tone_at_attended IS NOT NULL THEN
    RAISE EXCEPTION 'participant_enrichment_frozen' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- Preserve the canonical guarded rejoin authorization introduced by
    -- 20260915120000_join_session_guarded_rejoin.sql. Only join_session may
    -- authorize left -> joined/waitlist after its eligibility + capacity checks.
    IF OLD.status = 'left'::public.participant_status
       AND NEW.status IN ('joined'::public.participant_status, 'waitlist'::public.participant_status)
       AND OLD.user_id = actor
       AND current_setting('ilwir.join_authorized', true) = OLD.session_id::text || ':' || actor::text
    THEN
      RETURN NEW;
    END IF;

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


NOTIFY pgrst, 'reload schema';
