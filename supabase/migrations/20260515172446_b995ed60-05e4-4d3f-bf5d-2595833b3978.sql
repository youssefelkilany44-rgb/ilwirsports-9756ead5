
ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS chat_status text NOT NULL DEFAULT 'active'
    CHECK (chat_status IN ('active','ended','cancelled','locked')),
  ADD COLUMN IF NOT EXISTS chat_locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS chat_archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS chat_read_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS chat_ended_summary jsonb,
  ADD COLUMN IF NOT EXISTS chat_unlocked_until timestamptz;

ALTER TABLE public.session_chat_messages
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_announcement boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_by uuid;

-- Lock window: 3 hours after end_at (or start_at + 2h if no end_at).
CREATE OR REPLACE FUNCTION public.session_chat_auto_lock_at(_session_id uuid)
RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(s.end_at, s.start_at + interval '2 hours') + interval '3 hours'
  FROM public.sessions s WHERE s.id = _session_id
$$;

CREATE OR REPLACE FUNCTION public.is_session_chat_open(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE _s record; _mod text; _is_host boolean;
BEGIN
  SELECT id, host_id, status, end_at, start_at, chat_status, chat_read_only, chat_unlocked_until
    INTO _s FROM public.sessions WHERE id = _session_id;
  IF _s.id IS NULL THEN RETURN false; END IF;

  _is_host := (_s.host_id = _user_id);

  IF _s.status = 'cancelled' OR _s.chat_status IN ('cancelled','ended','locked') THEN
    -- host can still moderate via dedicated RPCs but cannot send
    RETURN false;
  END IF;
  IF _s.chat_read_only THEN RETURN false; END IF;

  -- Auto-lock 3h after end (unless host extended)
  IF COALESCE(_s.end_at, _s.start_at + interval '2 hours') + interval '3 hours' < now()
     AND (_s.chat_unlocked_until IS NULL OR _s.chat_unlocked_until < now()) THEN
    RETURN false;
  END IF;

  IF _is_host THEN RETURN true; END IF;

  SELECT moderation_status INTO _mod FROM public.session_participants
    WHERE session_id = _session_id AND user_id = _user_id;
  IF _mod IN ('blocked','removed') THEN RETURN false; END IF;

  RETURN public.is_session_unlocked(_session_id, _user_id);
END $$;

-- Tighten can_access_session_chat: read access stays broad (history), send goes through is_session_chat_open
CREATE OR REPLACE FUNCTION public.can_access_session_chat(_session_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_session_unlocked(_session_id, _user_id)
$$;

-- Replace INSERT policy on session_chat_messages to gate via is_session_chat_open
DROP POLICY IF EXISTS "chat send participants" ON public.session_chat_messages;
CREATE POLICY "chat send participants" ON public.session_chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_session_chat_open(session_id, auth.uid())
    AND NOT public.is_suspended(auth.uid())
  );

-- Host moderation policies
DROP POLICY IF EXISTS "chat host moderate" ON public.session_chat_messages;
CREATE POLICY "chat host moderate" ON public.session_chat_messages
  FOR UPDATE TO authenticated
  USING (public.is_session_host(session_id, auth.uid()))
  WITH CHECK (public.is_session_host(session_id, auth.uid()));

-- RPC: lock chat
CREATE OR REPLACE FUNCTION public.host_lock_chat(_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF NOT public.is_session_host(_session_id, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  UPDATE public.sessions
    SET chat_status = 'locked', chat_read_only = true, chat_locked_at = now(), chat_unlocked_until = NULL
    WHERE id = _session_id;
  RETURN jsonb_build_object('ok', true);
END $$;

-- RPC: unlock chat (re-open, optionally extend past auto-lock)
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
  RETURN jsonb_build_object('ok', true);
END $$;

-- RPC: end chat manually
CREATE OR REPLACE FUNCTION public.host_end_chat(_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF NOT public.is_session_host(_session_id, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  UPDATE public.sessions
    SET chat_status = 'ended', chat_read_only = true, chat_locked_at = now()
    WHERE id = _session_id;
  RETURN jsonb_build_object('ok', true);
END $$;

-- RPC: pin/unpin message
CREATE OR REPLACE FUNCTION public.host_pin_message(_message_id uuid, _pin boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _sid uuid;
BEGIN
  SELECT session_id INTO _sid FROM public.session_chat_messages WHERE id = _message_id;
  IF _sid IS NULL THEN RAISE EXCEPTION 'Message not found'; END IF;
  IF NOT public.is_session_host(_sid, _uid) THEN RAISE EXCEPTION 'Only host'; END IF;
  IF _pin THEN
    UPDATE public.session_chat_messages SET is_pinned = false WHERE session_id = _sid AND is_pinned = true;
  END IF;
  UPDATE public.session_chat_messages SET is_pinned = _pin WHERE id = _message_id;
  UPDATE public.sessions SET pinned_message_id = CASE WHEN _pin THEN _message_id ELSE NULL END WHERE id = _sid;
  RETURN jsonb_build_object('ok', true);
END $$;

-- RPC: soft-delete a message (host or own)
CREATE OR REPLACE FUNCTION public.host_delete_message(_message_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _sid uuid; _owner uuid;
BEGIN
  SELECT session_id, user_id INTO _sid, _owner FROM public.session_chat_messages WHERE id = _message_id;
  IF _sid IS NULL THEN RAISE EXCEPTION 'Message not found'; END IF;
  IF _uid <> _owner AND NOT public.is_session_host(_sid, _uid) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE public.session_chat_messages
    SET deleted_at = now(), deleted_by = _uid, body = NULL, media_url = NULL
    WHERE id = _message_id;
  RETURN jsonb_build_object('ok', true);
END $$;

-- RPC: auto-archive any past-due chats and write summaries
CREATE OR REPLACE FUNCTION public.process_session_chat_archives()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; _msgs int; _users int; _peak text; _ended int := 0;
BEGIN
  FOR r IN
    SELECT s.id, s.end_at, s.start_at, s.title
    FROM public.sessions s
    WHERE s.chat_status = 'active'
      AND COALESCE(s.end_at, s.start_at + interval '2 hours') + interval '3 hours' < now()
      AND (s.chat_unlocked_until IS NULL OR s.chat_unlocked_until < now())
  LOOP
    SELECT COUNT(*), COUNT(DISTINCT user_id),
           to_char(date_trunc('hour', created_at), 'HH24:00')
      INTO _msgs, _users, _peak
    FROM public.session_chat_messages
    WHERE session_id = r.id AND deleted_at IS NULL
    GROUP BY date_trunc('hour', created_at)
    ORDER BY COUNT(*) DESC LIMIT 1;

    UPDATE public.sessions
      SET chat_status = 'ended',
          chat_read_only = true,
          chat_locked_at = now(),
          chat_archived_at = now(),
          chat_ended_summary = jsonb_build_object(
            'messages', COALESCE(_msgs, 0),
            'players', COALESCE(_users, 0),
            'peak_hour', _peak,
            'closing_line', 'Another session completed with barakah.'
          )
      WHERE id = r.id;
    _ended := _ended + 1;
  END LOOP;
  RETURN jsonb_build_object('archived', _ended);
END $$;

-- Sync chat_status when session status flips to cancelled
CREATE OR REPLACE FUNCTION public.tg_sync_chat_status_on_session()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    NEW.chat_status := 'cancelled';
    NEW.chat_read_only := true;
    NEW.chat_locked_at := COALESCE(NEW.chat_locked_at, now());
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS sessions_sync_chat_status ON public.sessions;
CREATE TRIGGER sessions_sync_chat_status
  BEFORE UPDATE OF status ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.tg_sync_chat_status_on_session();

-- Enable realtime on sessions row updates for chat_status flips
ALTER PUBLICATION supabase_realtime ADD TABLE public.sessions;
