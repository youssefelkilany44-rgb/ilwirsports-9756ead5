
-- Part 5C hardening: atomic session settings RPCs
-- Each function does host-ownership check + no-op detect + update + audit
-- inside a single transaction. Audit failure aborts the transaction.

CREATE OR REPLACE FUNCTION public.update_session_sport_settings_with_audit(
  _session_id uuid,
  _sport_settings jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_host uuid;
  v_prev jsonb;
  v_changed_keys text[];
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT host_id, COALESCE(sport_settings, '{}'::jsonb)
    INTO v_host, v_prev
  FROM public.sessions
  WHERE id = _session_id
  FOR UPDATE;

  IF v_host IS NULL THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_host <> v_actor THEN
    RAISE EXCEPTION 'Only the host can edit settings' USING ERRCODE = '42501';
  END IF;

  IF v_prev IS NOT DISTINCT FROM _sport_settings THEN
    RETURN jsonb_build_object('changed', false);
  END IF;

  SELECT COALESCE(array_agg(k), ARRAY[]::text[])
    INTO v_changed_keys
  FROM (
    SELECT k FROM jsonb_object_keys(v_prev) k
    UNION
    SELECT k FROM jsonb_object_keys(_sport_settings) k
  ) all_keys
  WHERE (v_prev -> k) IS DISTINCT FROM (_sport_settings -> k);

  UPDATE public.sessions
     SET sport_settings = _sport_settings
   WHERE id = _session_id;

  INSERT INTO public.session_change_log
    (session_id, actor_id, field, prev_value, new_value, summary, priority)
  VALUES (
    _session_id, v_actor, 'sport_settings',
    NULLIF(array_to_string(v_changed_keys, ','), ''),
    NULLIF(array_to_string(v_changed_keys, ','), ''),
    format('Sport settings updated (%s field%s).',
           coalesce(array_length(v_changed_keys, 1), 0),
           CASE WHEN coalesce(array_length(v_changed_keys, 1), 0) = 1 THEN '' ELSE 's' END),
    'low'
  );

  RETURN jsonb_build_object('changed', true, 'fields', v_changed_keys);
END;
$$;

REVOKE ALL ON FUNCTION public.update_session_sport_settings_with_audit(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_session_sport_settings_with_audit(uuid, jsonb) TO authenticated;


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
    UPDATE public.sessions SET visibility = _visibility WHERE id = _session_id;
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


CREATE OR REPLACE FUNCTION public.cancel_session_with_audit(
  _session_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_host uuid;
  v_prev_status text;
  v_title text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT host_id, status::text, title
    INTO v_host, v_prev_status, v_title
  FROM public.sessions
  WHERE id = _session_id
  FOR UPDATE;

  IF v_host IS NULL THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_host <> v_actor THEN
    RAISE EXCEPTION 'Only the host can cancel this session' USING ERRCODE = '42501';
  END IF;

  IF v_prev_status = 'cancelled' THEN
    RETURN jsonb_build_object('changed', false, 'alreadyCancelled', true, 'title', v_title);
  END IF;

  UPDATE public.sessions SET status = 'cancelled' WHERE id = _session_id;

  INSERT INTO public.session_change_log
    (session_id, actor_id, field, prev_value, new_value, summary, priority)
  VALUES (
    _session_id, v_actor, 'status',
    v_prev_status, 'cancelled',
    'Session cancelled by host.',
    'high'
  );

  RETURN jsonb_build_object('changed', true, 'title', v_title, 'prev_status', v_prev_status);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_session_with_audit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_session_with_audit(uuid) TO authenticated;
