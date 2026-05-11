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
  _club uuid;
  _host uuid;
  _existing public.participant_status;
  _allowed boolean;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT capacity, visibility, club_id, host_id
    INTO _cap, _visibility, _club, _host
    FROM public.sessions WHERE id = _session_id;
  IF _cap IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;

  -- Access check: only Open (public) sessions are joinable freely.
  -- Private / Unlisted / Club sessions require invite, club membership, or host.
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