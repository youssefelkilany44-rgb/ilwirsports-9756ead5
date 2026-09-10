CREATE OR REPLACE FUNCTION public.join_session(_session_id uuid)
 RETURNS participant_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
  _gender_restriction text;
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

  SELECT capacity, visibility, access, club_id, host_id, gender_restriction, joins_locked
    INTO _cap, _visibility, _access, _club, _host, _gender_restriction, _joins_locked
    FROM public.sessions
    WHERE id = _session_id
    FOR UPDATE;
  IF _cap IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;

  -- Moderation guard: a removed (kicked) player can never self-rejoin.
  -- Only an explicit host/staff reinstatement clears this status.
  SELECT status INTO _existing FROM public.session_participants
    WHERE session_id = _session_id AND user_id = _uid;
  IF _existing = 'kicked'::public.participant_status THEN
    RAISE EXCEPTION 'You were removed from this session' USING ERRCODE = 'P0001';
  END IF;

  -- Host-locked joins: reject non-host attempts. Existing participants are
  -- unaffected. Host may still call this (e.g. self-manage).
  IF COALESCE(_joins_locked, false) AND _uid <> _host THEN
    IF _existing IS NOT NULL AND _existing IN ('joined','attended','waitlist') THEN
      RETURN _existing;
    END IF;
    RAISE EXCEPTION 'Joins are locked for this session' USING ERRCODE = 'P0001';
  END IF;

  IF _visibility = 'public'::public.session_visibility THEN
    _allowed := true;
  ELSIF _uid = _host THEN
    _allowed := true;
  ELSIF _visibility = 'club'::public.session_visibility AND _club IS NOT NULL
        AND public.is_club_member(_club, _uid) THEN
    _allowed := true;
  ELSIF public.has_session_invite(_session_id, _uid) THEN
    _allowed := true;
  ELSE
    _allowed := false;
  END IF;

  IF NOT _allowed THEN
    RAISE EXCEPTION 'This is a private session — an invite is required to join';
  END IF;

  IF _access = 'private' AND _uid <> _host AND NOT public.has_session_invite(_session_id, _uid) THEN
    SELECT EXISTS (
      SELECT 1 FROM public.session_access_requests
      WHERE session_id = _session_id AND user_id = _uid AND status = 'approved'
    ) INTO _approved;
    IF NOT _approved THEN
      RAISE EXCEPTION 'Host approval required to join this private session';
    END IF;
  END IF;

  IF _uid <> _host THEN
    SELECT gender, phone INTO _profile_gender, _profile_phone
      FROM public.profiles WHERE id = _uid;

    IF _profile_phone IS NULL OR length(btrim(_profile_phone)) = 0 THEN
      RAISE EXCEPTION 'Add your number before joining your first session'
        USING ERRCODE = 'P0001';
    END IF;

    IF _gender_restriction IN ('men','women') THEN
      IF _profile_gender IS NULL THEN
        RAISE EXCEPTION 'Set your category in your profile to join this session'
          USING ERRCODE = 'P0001';
      END IF;
      IF _gender_restriction = 'men' AND _profile_gender <> 'male' THEN
        RAISE EXCEPTION 'This session is for men only' USING ERRCODE = 'P0001';
      END IF;
      IF _gender_restriction = 'women' AND _profile_gender <> 'female' THEN
        RAISE EXCEPTION 'This session is for women only' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  SELECT status INTO _existing FROM public.session_participants
    WHERE session_id = _session_id AND user_id = _uid;
  IF _existing IS NOT NULL AND _existing IN ('joined','attended','waitlist') THEN
    RETURN _existing;
  END IF;

  SELECT count(*) INTO _active FROM public.session_participants
    WHERE session_id = _session_id
      AND status IN ('joined'::public.participant_status, 'attended'::public.participant_status);

  IF _active < _cap THEN _status := 'joined'; ELSE _status := 'waitlist'; END IF;

  INSERT INTO public.session_participants(session_id, user_id, status)
    VALUES (_session_id, _uid, _status)
    ON CONFLICT (session_id, user_id) DO UPDATE SET status = EXCLUDED.status;

  RETURN _status;
END
$function$;

REVOKE ALL ON FUNCTION public.join_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_session(uuid) TO authenticated;