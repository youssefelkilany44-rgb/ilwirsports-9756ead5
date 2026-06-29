-- H8: enforce gender_restriction + phone-required gates inside join_session.
-- Single source of truth — mirrors src/lib/session-gender-match.ts.
CREATE OR REPLACE FUNCTION public.join_session(_session_id uuid)
 RETURNS participant_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _cap int;
  _joined int;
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
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT capacity, visibility, access, club_id, host_id, gender_restriction
    INTO _cap, _visibility, _access, _club, _host, _gender_restriction
    FROM public.sessions WHERE id = _session_id;
  IF _cap IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;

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

  -- Gender + phone gates (host always exempt). Mirrors session-gender-match.ts.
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
  IF _existing IS NOT NULL AND _existing IN ('joined','waitlist') THEN
    RETURN _existing;
  END IF;

  SELECT count(*) INTO _joined FROM public.session_participants
    WHERE session_id = _session_id AND status = 'joined';

  IF _joined < _cap THEN _status := 'joined'; ELSE _status := 'waitlist'; END IF;

  INSERT INTO public.session_participants(session_id, user_id, status)
    VALUES (_session_id, _uid, _status)
    ON CONFLICT DO NOTHING;
  UPDATE public.session_participants
    SET status = _status
    WHERE session_id = _session_id AND user_id = _uid;

  RETURN _status;
END $function$;