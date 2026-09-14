-- =============================================================================
-- 20260909 — join_session must never reactivate a 'kicked' row.
-- =============================================================================
-- Review finding (Astra, final convergence): kicked users could rejoin by
-- re-calling join_session — the RPC short-circuits only joined/attended/
-- waitlist and its ON CONFLICT upsert then overwrites left/kicked with a
-- fresh 'joined'/'waitlist'. A kick is a MODERATION action; making it
-- client-reversible voids session moderation.
--
-- Change: one guard, added after the existing-row read. If the caller's
-- row says 'kicked', the RPC refuses. Host reinstatement remains the only
-- reversal path (host-ops / staff surfaces set the status explicitly).
--
-- This file is NOT APPLIED by the lanes. The owner applies it in the
-- Lovable/Supabase SQL Editor, in order AFTER the six commerce migrations
-- and the lane-C signed-action table. The runtime wrapper in
-- src/lib/sessions.functions.ts (and sessions_.$sessionId.info.tsx) already
-- refuse kicked rejoins, so the app is safe before this lands; this file is
-- the belt-and-braces guarantee at the DB boundary for ANY other caller.
-- =============================================================================

BEGIN;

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
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT capacity, visibility, access, club_id, host_id, gender, joins_locked
    INTO _cap, _visibility, _access, _club, _host, _gender_restriction, _joins_locked
    FROM public.sessions WHERE id = _session_id FOR UPDATE;
  IF _cap IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;

  SELECT status INTO _existing FROM public.session_participants
    WHERE session_id = _session_id AND user_id = _uid;
  IF _existing IS NOT NULL AND _existing IN ('joined','attended','waitlist') THEN
    RETURN _existing;
  END IF;

  -- New: a kicked player cannot self-rejoin. Only a host unkick clears it.
  IF _existing = 'kicked' THEN
    RAISE EXCEPTION 'You were removed from this session' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(_joins_locked, false) AND _uid <> _host THEN
    RAISE EXCEPTION 'Joins are locked for this session' USING ERRCODE = 'P0001';
  END IF;

  _allowed := _visibility = 'public'::public.session_visibility
    OR _uid = _host
    OR (_visibility = 'club'::public.session_visibility AND _club IS NOT NULL
        AND public.is_club_member(_club, _uid))
    OR public.has_session_invite(_session_id, _uid);
  IF NOT _allowed THEN
    RAISE EXCEPTION 'This is a private session - an invite is required to join';
  END IF;

  IF _access = 'private' AND _uid <> _host AND NOT public.has_session_invite(_session_id, _uid) THEN
    SELECT EXISTS (
      SELECT 1 FROM public.session_access_requests
      WHERE session_id = _session_id AND user_id = _uid AND status = 'approved'
    ) INTO _approved;
    IF NOT _approved THEN RAISE EXCEPTION 'Host approval required to join this private session'; END IF;
  END IF;

  IF _uid <> _host AND _gender_restriction IN ('men','women') THEN
    SELECT gender INTO _profile_gender FROM public.profiles WHERE id = _uid;
    IF _profile_gender IS NULL THEN
      RAISE EXCEPTION 'Set your category in your profile to join this session' USING ERRCODE = 'P0001';
    END IF;
    IF (_gender_restriction = 'men' AND _profile_gender <> 'male')
       OR (_gender_restriction = 'women' AND _profile_gender <> 'female') THEN
      RAISE EXCEPTION 'This session has a player restriction' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT count(*) INTO _active FROM public.session_participants
    WHERE session_id = _session_id AND status IN ('joined','attended');
  IF _active < _cap THEN _status := 'joined'; ELSE _status := 'waitlist'; END IF;

  INSERT INTO public.session_participants(session_id, user_id, status)
    VALUES (_session_id, _uid, _status)
    ON CONFLICT (session_id, user_id) DO UPDATE SET status = EXCLUDED.status;
  RETURN _status;
END
$function$;

REVOKE ALL ON FUNCTION public.join_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_session(uuid) TO authenticated;

-- Verification (owner should see: t):
--   SELECT pg_get_functiondef(p.oid) ILIKE '%removed from this session%' AS has_guard
--     FROM pg_proc p WHERE p.proname = 'join_session';

COMMIT;
