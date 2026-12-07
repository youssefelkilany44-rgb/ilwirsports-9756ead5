-- 20261207 #2 — cast the visibility write in update_session_privacy_with_audit.
--
-- Bug: Manage privacy ("Change visibility") fails live with
--   ERROR 42804: column "visibility" is of type public.session_visibility
--   but expression is of type text
-- update_session_privacy_with_audit(uuid, text, uuid, boolean, boolean)
-- (20260703160642) declares _visibility as text and assigns it straight into
-- the enum column without a cast. The value whitelist is already enforced
-- ('public','private','club','unlisted'), so the cast is total and safe.
--
-- Fix (surgical, forward-only): CREATE OR REPLACE the same function with the
-- single change `visibility = _visibility::public.session_visibility`.
-- Nothing else in the body changes; grants are re-stated identically.
--
-- Owner action: applied through the approved Supabase/Lovable SQL path.
-- This file is intentionally not executed by the application or local tests.

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $migration$
DECLARE
  body text;
BEGIN
  body := pg_get_functiondef(
    'public.update_session_privacy_with_audit(uuid,text,uuid,boolean,boolean)'::regprocedure
  );

  -- Idempotent no-op: the cast is already in place.
  IF position('visibility = _visibility::public.session_visibility' IN body) > 0 THEN
    RETURN;
  END IF;

  -- Preflight: the uncast assignment must be present, else the live body has
  -- drifted from what this migration was written against — stop loudly.
  IF position('SET visibility = _visibility' IN body) = 0 THEN
    RAISE EXCEPTION 'visibility enum-cast preflight: uncast assignment not found';
  END IF;
END
$migration$;

CREATE OR REPLACE FUNCTION public.update_session_privacy_with_audit(
  _session_id uuid,
  _visibility text,
  _club_id uuid,
  _set_visibility boolean,
  _set_club_id boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_host uuid;
  v_prev_visibility text;
  v_prev_club_id uuid;
  v_changed_any boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF _set_visibility AND _visibility NOT IN ('public','private','club','unlisted') THEN
    RAISE EXCEPTION 'Invalid visibility' USING ERRCODE = '22023';
  END IF;

  SELECT host_id, visibility, club_id
    INTO v_host, v_prev_visibility, v_prev_club_id
  FROM public.sessions
  WHERE id = _session_id
  FOR UPDATE;

  IF v_host IS NULL THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_host <> v_actor THEN
    RAISE EXCEPTION 'Only the host can edit privacy' USING ERRCODE = '42501';
  END IF;

  IF _set_visibility AND _visibility IS DISTINCT FROM v_prev_visibility THEN
    UPDATE public.sessions SET visibility = _visibility::public.session_visibility WHERE id = _session_id;
    INSERT INTO public.session_change_log
      (session_id, actor_id, field, prev_value, new_value, summary, priority)
    VALUES (
      _session_id, v_actor, 'visibility',
      v_prev_visibility, _visibility,
      format('Visibility changed to %s.', _visibility),
      'medium'
    );
    v_changed_any := true;
  END IF;

  IF _set_club_id AND _club_id IS DISTINCT FROM v_prev_club_id THEN
    UPDATE public.sessions SET club_id = _club_id WHERE id = _session_id;
    INSERT INTO public.session_change_log
      (session_id, actor_id, field, prev_value, new_value, summary, priority)
    VALUES (
      _session_id, v_actor, 'club_id',
      v_prev_club_id::text, _club_id::text,
      CASE WHEN _club_id IS NULL THEN 'Session unlinked from club.' ELSE 'Session linked to a club.' END,
      'medium'
    );
    v_changed_any := true;
  END IF;

  RETURN jsonb_build_object('changed', v_changed_any);
END;
$$;

REVOKE ALL ON FUNCTION public.update_session_privacy_with_audit(uuid, text, uuid, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_session_privacy_with_audit(uuid, text, uuid, boolean, boolean) TO authenticated;

DO $migration$
DECLARE
  body text;
BEGIN
  body := pg_get_functiondef(
    'public.update_session_privacy_with_audit(uuid,text,uuid,boolean,boolean)'::regprocedure
  );
  -- Postflight: cast present, uncast assignment gone, whitelist intact.
  IF position('visibility = _visibility::public.session_visibility' IN body) = 0 THEN
    RAISE EXCEPTION 'visibility enum-cast postflight: cast missing after replace';
  END IF;
  IF position('SET visibility = _visibility WHERE' IN body) > 0 THEN
    RAISE EXCEPTION 'visibility enum-cast postflight: uncast assignment survived';
  END IF;
  IF position('''public'',''private'',''club'',''unlisted''' IN body) = 0 THEN
    RAISE EXCEPTION 'visibility enum-cast postflight: value whitelist lost';
  END IF;
END
$migration$;

COMMIT;
