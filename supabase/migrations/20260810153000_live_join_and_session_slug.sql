-- Emergency join repair: a private phone number is not a participation
-- prerequisite. Access, invite, gender, lock and capacity rules remain in DB.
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
  _gender_restriction text;
  _profile_gender text;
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

  IF COALESCE(_joins_locked, false) AND _uid <> _host THEN
    SELECT status INTO _existing FROM public.session_participants
      WHERE session_id = _session_id AND user_id = _uid;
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
    RAISE EXCEPTION 'This is a private session - an invite is required to join';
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

  -- Gender is consulted only when the host selected a restricted audience.
  -- Phone remains private profile data and never blocks ordinary participation.
  IF _uid <> _host AND _gender_restriction IN ('men','women') THEN
    SELECT gender INTO _profile_gender
      FROM public.profiles WHERE id = _uid;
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

-- Permanent canonical share identity at creation time. This runs inside the
-- existing create_session_with_host_participant transaction, so its returned
-- row already contains the final slug and edits never need to regenerate it.
CREATE OR REPLACE FUNCTION public.ensure_session_slug_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  _base text;
  _candidate text;
BEGIN
  IF NEW.slug IS NOT NULL AND btrim(NEW.slug) <> '' THEN
    RETURN NEW;
  END IF;

  _base := btrim(
    regexp_replace(lower(COALESCE(NEW.title, 'session')), '[^a-z0-9]+', '-', 'g'),
    '-'
  );
  IF length(_base) < 3 THEN _base := 'session'; END IF;
  _base := left(_base, 48);
  _candidate := _base;

  IF EXISTS (SELECT 1 FROM public.reserved_slugs r WHERE lower(r.slug) = _candidate)
     OR EXISTS (SELECT 1 FROM public.sessions s WHERE lower(s.slug) = _candidate) THEN
    _candidate := left(_base, 13) || '-' || replace(NEW.id::text, '-', '');
  END IF;

  NEW.slug := _candidate;
  NEW.slug_updated_at := now();
  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS trg_sessions_ensure_slug_on_insert ON public.sessions;
CREATE TRIGGER trg_sessions_ensure_slug_on_insert
BEFORE INSERT ON public.sessions
FOR EACH ROW
WHEN (NEW.slug IS NULL)
EXECUTE FUNCTION public.ensure_session_slug_on_insert();

REVOKE ALL ON FUNCTION public.ensure_session_slug_on_insert() FROM PUBLIC, anon, authenticated;
