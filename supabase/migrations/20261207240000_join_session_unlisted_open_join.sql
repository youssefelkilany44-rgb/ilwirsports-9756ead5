-- 20261207 #4 - unlisted sessions are joinable by any signed-in member (owner decision (a), 2026-12-07).
--
-- Bug: a signed-in non-host member opening a direct link to an UNLISTED
-- session (Access = open) saw "Invite required" and could not join.
-- join_session (latest body: 20261206133000) allows
-- public/host/club-member/invitee only - it has no unlisted branch, so
-- unlisted fell through to the private-session refusal. This contradicts
-- the product copy ("Hidden from feeds. Anyone with link can join.") and
-- the read-side fix 20261207230000 (can_view_session unlisted branch).
--
-- Owner decision (a): unlisted opens AND joins for any SIGNED-IN member
-- with the link. Sign-in is the gate - _uid IS NULL still raises
-- 'Not authenticated' above. Unchanged on purpose:
--   - private visibility still requires host/invite,
--   - club visibility still requires club membership,
--   - access='private' still requires an approved access request,
--   - phone/gender/capacity/kick/lock guards all still apply.
--
-- Fix (surgical, forward-only): CREATE OR REPLACE join_session with one
-- added OR branch. The guard_session_participant_update companion from
-- 20261206133000 is unchanged and not re-created here.
--
-- Owner action: applied through the approved Supabase/Lovable SQL path.
-- This file is intentionally not executed by the application or local tests.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $migration$
DECLARE
  body text;
BEGIN
  body := pg_get_functiondef('public.join_session(uuid)'::regprocedure);

  -- Idempotent no-op: the unlisted branch is already in place.
  IF position('unlisted' IN body) > 0 THEN
    RETURN;
  END IF;

  -- Preflight: the 20261206133000 base markers must be present, else the
  -- live body has drifted from what this migration was written against -
  -- stop loudly rather than replace a newer function.
  IF position('ilwir.join_authorized' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session unlisted preflight: join_authorized injection not found';
  END IF;
  IF position('You were removed from this session' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session unlisted preflight: kicked guard not found';
  END IF;
  IF position('has_session_invite' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session unlisted preflight: invite branch not found';
  END IF;
END
$migration$;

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

  -- Unlisted is join-by-link for any signed-in member (owner decision (a),
  -- 2026-12-07): the link is the distribution, sign-in is the gate. The
  -- access='private' approval gate below still applies on top of this, and
  -- private/club sessions stay gated exactly as before.
  _allowed := _visibility = 'public'::public.session_visibility
    OR _visibility = 'unlisted'::public.session_visibility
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


DO $migration$
DECLARE
  body text;
BEGIN
  body := pg_get_functiondef('public.join_session(uuid)'::regprocedure);
  IF position('unlisted' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session unlisted postflight: branch missing after replace';
  END IF;
  IF position('ilwir.join_authorized' IN body) = 0 THEN
    RAISE EXCEPTION 'join_session unlisted postflight: join_authorized injection lost';
  END IF;
END
$migration$;

NOTIFY pgrst, 'reload schema';

COMMIT;
