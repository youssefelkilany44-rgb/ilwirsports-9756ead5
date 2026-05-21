
-- 1) Realtime: ensure chat + payment thread tables broadcast changes
DO $$ BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.session_chat_messages;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_messages;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;

ALTER TABLE public.session_chat_messages REPLICA IDENTITY FULL;
ALTER TABLE public.payment_messages REPLICA IDENTITY FULL;

-- 2) Full RLS reset on session_chat_messages (intent preserved, TO authenticated, no overlap)
DROP POLICY IF EXISTS "chat delete own" ON public.session_chat_messages;
DROP POLICY IF EXISTS "chat host moderate" ON public.session_chat_messages;
DROP POLICY IF EXISTS "chat read participants" ON public.session_chat_messages;
DROP POLICY IF EXISTS "chat send participants" ON public.session_chat_messages;

ALTER TABLE public.session_chat_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "session_chat_select_unlocked"
  ON public.session_chat_messages FOR SELECT TO authenticated
  USING (public.can_access_session_chat(session_id, auth.uid()));

CREATE POLICY "session_chat_insert_unlocked"
  ON public.session_chat_messages FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_session_chat_open(session_id, auth.uid())
    AND NOT public.is_suspended(auth.uid())
  );

CREATE POLICY "session_chat_update_host_moderate"
  ON public.session_chat_messages FOR UPDATE TO authenticated
  USING (public.is_session_host(session_id, auth.uid()))
  WITH CHECK (public.is_session_host(session_id, auth.uid()));

CREATE POLICY "session_chat_delete_own_or_host"
  ON public.session_chat_messages FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()));

-- 3) Full RLS reset on payment_messages (same intent, cleaner)
DROP POLICY IF EXISTS "pm insert sender" ON public.payment_messages;
DROP POLICY IF EXISTS "pm read thread" ON public.payment_messages;
DROP POLICY IF EXISTS "pm host hide" ON public.payment_messages;

ALTER TABLE public.payment_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "payment_msg_select_thread"
  ON public.payment_messages FOR SELECT TO authenticated
  USING (
    auth.uid() = participant_id
    OR public.is_session_host(session_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

CREATE POLICY "payment_msg_insert_thread"
  ON public.payment_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (auth.uid() = participant_id OR public.is_session_host(session_id, auth.uid()))
  );

CREATE POLICY "payment_msg_update_host"
  ON public.payment_messages FOR UPDATE TO authenticated
  USING (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role));

-- 4) Notify host on every new pending payment (upload OR venue)
CREATE OR REPLACE FUNCTION public.tg_notify_host_on_payment_submit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  _host uuid;
  _title text;
  _player_name text;
  _is_new_pending boolean;
BEGIN
  -- Fire on INSERT(pending) or UPDATE from non-pending → pending (re-upload)
  IF TG_OP = 'INSERT' THEN
    _is_new_pending := NEW.status = 'pending';
  ELSE
    _is_new_pending := NEW.status = 'pending' AND COALESCE(OLD.status::text, '') <> 'pending';
  END IF;
  IF NOT _is_new_pending THEN RETURN NULL; END IF;

  SELECT host_id, title INTO _host, _title
    FROM public.sessions WHERE id = NEW.session_id;
  IF _host IS NULL OR _host = NEW.user_id THEN RETURN NULL; END IF;

  SELECT COALESCE(display_name, username, 'A player')
    INTO _player_name
    FROM public.profiles WHERE id = NEW.user_id;

  INSERT INTO public.notifications(user_id, type, title, body, link)
  VALUES (
    _host,
    'payment_submitted',
    CASE WHEN NEW.method = 'upload'
      THEN 'New payment receipt to review'
      ELSE 'New pay-at-venue request'
    END,
    COALESCE(_player_name, 'A player') || ' submitted payment for ' || COALESCE(_title, 'your session') || '. Review and approve.',
    '/sessions/' || NEW.session_id::text || '/payments'
  );

  RETURN NULL;
END $fn$;

DROP TRIGGER IF EXISTS notify_host_on_payment_submit ON public.participant_payments;
CREATE TRIGGER notify_host_on_payment_submit
  AFTER INSERT OR UPDATE OF status ON public.participant_payments
  FOR EACH ROW EXECUTE FUNCTION public.tg_notify_host_on_payment_submit();
