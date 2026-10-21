-- Verbatim pg_get_functiondef('public.join_session(uuid)') snapshot from the LIVE project
-- (30f83fcd-12f5-4c50-9ee3-df47d5332543) taken 2026-10-20 with a SELECT-only query.
-- Live carries the stable refusal codes (SESSION_CLOSED / SESSION_LOCKED / PHONE_REQUIRED /
-- CATEGORY_RESTRICTED) that the repo migrations 20260926100000 and 20261003106000 produce by
-- text rewrite. The repo's 20260915100000 file is NOT byte-identical to live (live is compacted),
-- so this snapshot is the authority for the join transition tests. Do not hand-edit; re-snapshot.
CREATE OR REPLACE FUNCTION public.join_session(_session_id uuid)
 RETURNS participant_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$ DECLARE _cap int; _active int; _status public.participant_status; _uid uuid := auth.uid(); _visibility public.session_visibility; _access text; _club uuid; _host uuid; _gender text; _profile_gender text; _profile_phone text; _existing public.participant_status; _allowed boolean; _approved boolean; _joins_locked boolean; BEGIN IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF; SELECT capacity,visibility,access,club_id,host_id,gender,joins_locked INTO _cap,_visibility,_access,_club,_host,_gender,_joins_locked FROM public.sessions WHERE id=_session_id FOR UPDATE; IF _cap IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF; SELECT status INTO _existing FROM public.session_participants WHERE session_id=_session_id AND user_id=_uid; IF _existing='kicked'::public.participant_status THEN RAISE EXCEPTION 'You were removed from this session' USING ERRCODE='P0001'; END IF; IF _existing IS NOT NULL AND _existing IN ('joined','attended','waitlist') THEN RETURN _existing; END IF;
  -- ILWIR_JOIN_LIFECYCLE_GUARD_V1
  -- The existing session row lock is already held. Re-read wall time after
  -- waiting for it; a concurrent cancellation or expiry must win admission.
  IF NOT EXISTS (
    SELECT 1 FROM public.sessions s WHERE s.id = _session_id
      AND s.status::text IN ('scheduled', 'live')
      AND (s.end_at IS NULL OR s.end_at > clock_timestamp())
  ) THEN
    RAISE EXCEPTION 'SESSION_CLOSED' USING ERRCODE = 'P0001';
  END IF;
IF COALESCE(_joins_locked,false) AND _uid<>_host THEN RAISE EXCEPTION 'SESSION_LOCKED' USING ERRCODE='P0001'; END IF; _allowed := _visibility='public'::public.session_visibility OR _uid=_host OR (_visibility='club'::public.session_visibility AND _club IS NOT NULL AND public.is_club_member(_club,_uid)) OR public.has_session_invite(_session_id,_uid); IF NOT _allowed THEN RAISE EXCEPTION 'This is a private session - an invite is required to join'; END IF; IF _access='private' AND _uid<>_host AND NOT public.has_session_invite(_session_id,_uid) THEN SELECT EXISTS(SELECT 1 FROM public.session_access_requests WHERE session_id=_session_id AND user_id=_uid AND status='approved') INTO _approved; IF NOT _approved THEN RAISE EXCEPTION 'Host approval required to join this private session'; END IF; END IF; IF _uid<>_host THEN SELECT gender,phone INTO _profile_gender,_profile_phone FROM public.profiles WHERE id=_uid; IF _profile_phone IS NULL OR length(btrim(_profile_phone))=0 THEN RAISE EXCEPTION 'PHONE_REQUIRED' USING ERRCODE='P0001'; END IF; IF _gender IN ('male','female') THEN IF _profile_gender IS NULL THEN RAISE EXCEPTION 'CATEGORY_RESTRICTED' USING ERRCODE='P0001'; END IF; IF (_gender='male' AND _profile_gender<>'male') OR (_gender='female' AND _profile_gender<>'female') THEN RAISE EXCEPTION 'CATEGORY_RESTRICTED' USING ERRCODE='P0001'; END IF; END IF; END IF; SELECT count(*) INTO _active FROM public.session_participants WHERE session_id=_session_id AND status IN ('joined'::public.participant_status,'attended'::public.participant_status); IF _active<_cap THEN _status:='joined'; ELSE _status:='waitlist'; END IF; PERFORM set_config('ilwir.join_authorized', _session_id::text || ':' || _uid::text, true); INSERT INTO public.session_participants(session_id,user_id,status) VALUES(_session_id,_uid,_status) ON CONFLICT(session_id,user_id) DO UPDATE SET status=EXCLUDED.status; PERFORM set_config('ilwir.join_authorized', '', true); RETURN _status; END $function$;
