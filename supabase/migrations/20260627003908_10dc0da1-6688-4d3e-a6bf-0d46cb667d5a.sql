CREATE OR REPLACE FUNCTION public.host_lock_chat(_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF NOT public.is_session_host(_session_id, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  UPDATE public.sessions
    SET chat_status = 'locked', chat_read_only = true, chat_locked_at = now(), chat_unlocked_until = NULL
    WHERE id = _session_id;
  INSERT INTO public.session_chat_messages(session_id, user_id, kind, body)
    VALUES (_session_id, _uid, 'system', '🔒 Chat locked by the host.');
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION public.host_unlock_chat(_session_id uuid, _extend_minutes int DEFAULT 60)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF NOT public.is_session_host(_session_id, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  UPDATE public.sessions
    SET chat_status = 'active',
        chat_read_only = false,
        chat_locked_at = NULL,
        chat_archived_at = NULL,
        chat_unlocked_until = now() + make_interval(mins => GREATEST(_extend_minutes, 5))
    WHERE id = _session_id;
  INSERT INTO public.session_chat_messages(session_id, user_id, kind, body)
    VALUES (_session_id, _uid, 'system', '🔓 Chat reopened — say salaam to your squad.');
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION public.host_end_chat(_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF NOT public.is_session_host(_session_id, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  UPDATE public.sessions
    SET chat_status = 'ended', chat_read_only = true, chat_locked_at = now()
    WHERE id = _session_id;
  INSERT INTO public.session_chat_messages(session_id, user_id, kind, body)
    VALUES (_session_id, _uid, 'system', 'Chat closed — read-only history.');
  RETURN jsonb_build_object('ok', true);
END $$;