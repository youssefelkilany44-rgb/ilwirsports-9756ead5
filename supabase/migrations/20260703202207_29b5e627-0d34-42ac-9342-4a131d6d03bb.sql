
-- 1) Idempotency key column on change log
ALTER TABLE public.session_change_log
  ADD COLUMN IF NOT EXISTS client_request_id uuid;

-- Narrow partial unique: only enforced when a client_request_id is supplied.
-- Scoped per-session so different sessions can't collide.
CREATE UNIQUE INDEX IF NOT EXISTS session_change_log_client_request_uidx
  ON public.session_change_log (session_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

-- 2) Atomic Player Update RPC
CREATE OR REPLACE FUNCTION public.send_session_player_update_atomic(
  p_session_id       uuid,
  p_message          text,
  p_client_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor        uuid := auth.uid();
  v_host         uuid;
  v_status       text;
  v_message      text;
  v_update_id    uuid;
  v_chat_id      uuid;
  v_idempotent   boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'client_request_id required' USING ERRCODE = '22023';
  END IF;

  SELECT s.host_id, s.status
    INTO v_host, v_status
  FROM public.sessions s
  WHERE s.id = p_session_id
  FOR SHARE;

  IF v_host IS NULL THEN
    RAISE EXCEPTION 'Session not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_host <> v_actor THEN
    RAISE EXCEPTION 'Only the host can send a player update' USING ERRCODE = '42501';
  END IF;
  IF v_status = 'cancelled' THEN
    RAISE EXCEPTION 'Session is cancelled' USING ERRCODE = '22023';
  END IF;

  v_message := btrim(coalesce(p_message, ''));
  IF length(v_message) = 0 THEN
    RAISE EXCEPTION 'Message is required' USING ERRCODE = '22023';
  END IF;
  IF length(v_message) > 500 THEN
    RAISE EXCEPTION 'Message exceeds 500 characters' USING ERRCODE = '22023';
  END IF;

  -- Idempotency short-circuit: same session + same request id => return existing.
  SELECT id INTO v_update_id
  FROM public.session_change_log
  WHERE session_id = p_session_id
    AND client_request_id = p_client_request_id
  LIMIT 1;

  IF v_update_id IS NOT NULL THEN
    v_idempotent := true;
    SELECT id INTO v_chat_id
    FROM public.session_chat_messages
    WHERE session_id = p_session_id
      AND user_id = v_actor
      AND kind = 'system'
      AND body = v_message
    ORDER BY created_at DESC
    LIMIT 1;

    RETURN jsonb_build_object(
      'update_id',       v_update_id,
      'chat_message_id', v_chat_id,
      'idempotent',      v_idempotent
    );
  END IF;

  -- Atomic: both inserts share this function's implicit transaction.
  INSERT INTO public.session_change_log (
    session_id, actor_id, field, prev_value, new_value,
    summary, priority, client_request_id
  ) VALUES (
    p_session_id, v_actor, 'player_note', NULL, v_message,
    v_message, 'medium', p_client_request_id
  )
  RETURNING id INTO v_update_id;

  INSERT INTO public.session_chat_messages (
    session_id, user_id, kind, body
  ) VALUES (
    p_session_id, v_actor, 'system', v_message
  )
  RETURNING id INTO v_chat_id;

  RETURN jsonb_build_object(
    'update_id',       v_update_id,
    'chat_message_id', v_chat_id,
    'idempotent',      v_idempotent
  );
END;
$$;

REVOKE ALL ON FUNCTION public.send_session_player_update_atomic(uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.send_session_player_update_atomic(uuid, text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.send_session_player_update_atomic(uuid, text, uuid) TO authenticated;
