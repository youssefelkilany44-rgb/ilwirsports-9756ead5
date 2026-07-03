-- 1. Append-only audit table for host chat moderation
CREATE TABLE IF NOT EXISTS public.session_chat_moderation_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('lock_chat','unlock_chat','end_chat','pin_message','unpin_message','delete_message')),
  target_message_id uuid,
  target_user_id uuid,
  prev_state text,
  new_state text,
  source text NOT NULL DEFAULT 'sessions/$sessionId/chat',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS session_chat_moderation_audit_session_created_idx
  ON public.session_chat_moderation_audit (session_id, created_at DESC);

-- 2. Grants: readable by authenticated (RLS narrows to host/staff), writes only via SECURITY DEFINER fns
GRANT SELECT ON public.session_chat_moderation_audit TO authenticated;
GRANT ALL ON public.session_chat_moderation_audit TO service_role;

-- 3. RLS: host or staff can read; no client writes/updates/deletes
ALTER TABLE public.session_chat_moderation_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chat_mod_audit read host or staff" ON public.session_chat_moderation_audit;
CREATE POLICY "chat_mod_audit read host or staff"
  ON public.session_chat_moderation_audit FOR SELECT
  TO authenticated
  USING (
    public.is_session_host(session_id, auth.uid())
    OR public.is_staff(auth.uid())
  );

-- 4. Atomic moderation + audit RPCs
CREATE OR REPLACE FUNCTION public.host_lock_chat(_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _prev text;
BEGIN
  IF NOT public.is_session_host(_session_id, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  SELECT chat_status INTO _prev FROM public.sessions WHERE id = _session_id FOR UPDATE;
  IF _prev = 'locked' THEN RETURN jsonb_build_object('ok', true, 'noop', true); END IF;
  UPDATE public.sessions
    SET chat_status = 'locked', chat_read_only = true, chat_locked_at = now(), chat_unlocked_until = NULL
    WHERE id = _session_id;
  INSERT INTO public.session_chat_messages(session_id, user_id, kind, body)
    VALUES (_session_id, _uid, 'system', '🔒 Chat locked by the host.');
  INSERT INTO public.session_chat_moderation_audit(session_id, actor_id, action, prev_state, new_state)
    VALUES (_session_id, _uid, 'lock_chat', _prev, 'locked');
  RETURN jsonb_build_object('ok', true);
END $function$;

CREATE OR REPLACE FUNCTION public.host_unlock_chat(_session_id uuid, _extend_minutes integer DEFAULT 60)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _prev text;
BEGIN
  IF NOT public.is_session_host(_session_id, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  SELECT chat_status INTO _prev FROM public.sessions WHERE id = _session_id FOR UPDATE;
  IF _prev = 'active' THEN RETURN jsonb_build_object('ok', true, 'noop', true); END IF;
  UPDATE public.sessions
    SET chat_status = 'active',
        chat_read_only = false,
        chat_locked_at = NULL,
        chat_archived_at = NULL,
        chat_unlocked_until = now() + make_interval(mins => GREATEST(_extend_minutes, 5))
    WHERE id = _session_id;
  INSERT INTO public.session_chat_messages(session_id, user_id, kind, body)
    VALUES (_session_id, _uid, 'system', '🔓 Chat reopened — say salaam to your squad.');
  INSERT INTO public.session_chat_moderation_audit(session_id, actor_id, action, prev_state, new_state)
    VALUES (_session_id, _uid, 'unlock_chat', _prev, 'active');
  RETURN jsonb_build_object('ok', true);
END $function$;

CREATE OR REPLACE FUNCTION public.host_end_chat(_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _prev text;
BEGIN
  IF NOT public.is_session_host(_session_id, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  SELECT chat_status INTO _prev FROM public.sessions WHERE id = _session_id FOR UPDATE;
  IF _prev = 'ended' THEN RETURN jsonb_build_object('ok', true, 'noop', true); END IF;
  UPDATE public.sessions
    SET chat_status = 'ended', chat_read_only = true, chat_locked_at = now()
    WHERE id = _session_id;
  INSERT INTO public.session_chat_messages(session_id, user_id, kind, body)
    VALUES (_session_id, _uid, 'system', 'Chat closed — read-only history.');
  INSERT INTO public.session_chat_moderation_audit(session_id, actor_id, action, prev_state, new_state)
    VALUES (_session_id, _uid, 'end_chat', _prev, 'ended');
  RETURN jsonb_build_object('ok', true);
END $function$;

CREATE OR REPLACE FUNCTION public.host_pin_message(_message_id uuid, _pin boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _sid uuid; _was_pinned boolean;
BEGIN
  SELECT session_id, is_pinned INTO _sid, _was_pinned
    FROM public.session_chat_messages WHERE id = _message_id FOR UPDATE;
  IF _sid IS NULL THEN RAISE EXCEPTION 'Message not found'; END IF;
  IF NOT public.is_session_host(_sid, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  IF COALESCE(_was_pinned,false) = COALESCE(_pin,false) THEN
    RETURN jsonb_build_object('ok', true, 'noop', true);
  END IF;
  IF _pin THEN
    UPDATE public.session_chat_messages SET is_pinned = false WHERE session_id = _sid AND is_pinned = true;
  END IF;
  UPDATE public.session_chat_messages SET is_pinned = _pin WHERE id = _message_id;
  UPDATE public.sessions SET pinned_message_id = CASE WHEN _pin THEN _message_id ELSE NULL END WHERE id = _sid;
  INSERT INTO public.session_chat_moderation_audit(session_id, actor_id, action, target_message_id, prev_state, new_state)
    VALUES (_sid, _uid, CASE WHEN _pin THEN 'pin_message' ELSE 'unpin_message' END, _message_id,
            CASE WHEN COALESCE(_was_pinned,false) THEN 'pinned' ELSE 'unpinned' END,
            CASE WHEN _pin THEN 'pinned' ELSE 'unpinned' END);
  RETURN jsonb_build_object('ok', true);
END $function$;

CREATE OR REPLACE FUNCTION public.host_delete_message(_message_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _sid uuid; _owner uuid; _already_deleted timestamptz;
BEGIN
  SELECT session_id, user_id, deleted_at INTO _sid, _owner, _already_deleted
    FROM public.session_chat_messages WHERE id = _message_id FOR UPDATE;
  IF _sid IS NULL THEN RAISE EXCEPTION 'Message not found'; END IF;
  IF _uid <> _owner AND NOT public.is_session_host(_sid, _uid) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _already_deleted IS NOT NULL THEN RETURN jsonb_build_object('ok', true, 'noop', true); END IF;
  UPDATE public.session_chat_messages
    SET deleted_at = now(), deleted_by = _uid, body = NULL, media_url = NULL
    WHERE id = _message_id;
  -- Only host actions are moderation events; author self-deletes are not audited here.
  IF public.is_session_host(_sid, _uid) AND _uid <> _owner THEN
    INSERT INTO public.session_chat_moderation_audit(session_id, actor_id, action, target_message_id, target_user_id, prev_state, new_state)
      VALUES (_sid, _uid, 'delete_message', _message_id, _owner, 'visible', 'deleted');
  END IF;
  RETURN jsonb_build_object('ok', true);
END $function$;

-- 5. Preserve function grants (SECURITY DEFINER re-authored; grants are per-oid)
REVOKE EXECUTE ON FUNCTION public.host_lock_chat(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.host_unlock_chat(uuid, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.host_end_chat(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.host_pin_message(uuid, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.host_delete_message(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.host_lock_chat(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.host_unlock_chat(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.host_end_chat(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.host_pin_message(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.host_delete_message(uuid) TO authenticated, service_role;