-- 20260915 — repair the canonical join_session contract.
--
-- The current sessions table stores the restriction in `gender` with values
-- any, male, or female. A later function replacement regressed to selecting
-- the retired `gender_restriction` column, so every ordinary join can fail
-- before its business rules run. This is a forward-only function repair.
--
-- Owner action: apply through the approved Supabase/Lovable SQL path. This
-- file is intentionally not executed by the application or local tests.

DO $$
BEGIN
  IF to_regclass('public.sessions') IS NULL THEN
    RAISE EXCEPTION 'join_session preflight failed: public.sessions is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'sessions'
       AND column_name = 'gender'
  ) THEN
    RAISE EXCEPTION 'join_session preflight failed: public.sessions.gender is missing';
  END IF;
END
$$;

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

  INSERT INTO public.session_participants(session_id, user_id, status)
  VALUES (_session_id, _uid, _status)
  ON CONFLICT (session_id, user_id)
  DO UPDATE SET status = EXCLUDED.status;

  RETURN _status;
END
$function$;

REVOKE ALL ON FUNCTION public.join_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_session(uuid) TO authenticated;
