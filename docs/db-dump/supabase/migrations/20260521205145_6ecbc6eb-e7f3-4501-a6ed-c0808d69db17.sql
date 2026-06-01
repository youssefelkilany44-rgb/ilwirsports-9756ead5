
-- ============================================
-- Host ↔ Player DM threads per session
-- ============================================

CREATE TABLE IF NOT EXISTS public.session_dm_messages (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  participant_user_id uuid NOT NULL, -- the player the thread is about
  sender_id uuid NOT NULL,           -- whoever sent this message (host or participant)
  body text,
  media_url text,
  reply_to uuid REFERENCES public.session_dm_messages(id) ON DELETE SET NULL,
  hidden_at timestamptz,
  hidden_by uuid,
  hidden_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sdm_thread_idx
  ON public.session_dm_messages (session_id, participant_user_id, created_at);

ALTER TABLE public.session_dm_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_dm_messages REPLICA IDENTITY FULL;

-- Realtime
DO $$ BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.session_dm_messages;
  EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;

-- ============================================
-- RLS: participant + host can read; admin can read all
-- ============================================

CREATE POLICY "sdm_select_thread"
  ON public.session_dm_messages
  FOR SELECT TO authenticated
  USING (
    auth.uid() = participant_user_id
    OR public.is_session_host(session_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

-- Only the participant OR the host can insert into a given thread, and only as themselves.
-- Blocked/removed participants cannot post.
CREATE POLICY "sdm_insert_thread"
  ON public.session_dm_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (
      (auth.uid() = participant_user_id
        AND NOT EXISTS (
          SELECT 1 FROM public.session_participants sp
          WHERE sp.session_id = session_dm_messages.session_id
            AND sp.user_id = auth.uid()
            AND sp.moderation_status IN ('blocked','removed')
        ))
      OR public.is_session_host(session_id, auth.uid())
    )
  );

-- Host can soft-hide any message; participant can soft-hide their own.
CREATE POLICY "sdm_update_hide"
  ON public.session_dm_messages
  FOR UPDATE TO authenticated
  USING (
    public.is_session_host(session_id, auth.uid())
    OR sender_id = auth.uid()
  )
  WITH CHECK (
    public.is_session_host(session_id, auth.uid())
    OR sender_id = auth.uid()
  );

-- ============================================
-- Notify the other party on new DM
-- ============================================

CREATE OR REPLACE FUNCTION public.tg_notify_dm_recipient()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _host uuid;
  _recipient uuid;
  _title text;
  _link text;
BEGIN
  SELECT host_id INTO _host FROM public.sessions WHERE id = NEW.session_id;
  IF NEW.sender_id = _host THEN
    _recipient := NEW.participant_user_id;
    _title := 'New message from host';
  ELSE
    _recipient := _host;
    _title := 'New message from player';
  END IF;

  IF _recipient IS NULL OR _recipient = NEW.sender_id THEN
    RETURN NEW;
  END IF;

  _link := '/sessions/' || NEW.session_id::text || '/dm/' || NEW.participant_user_id::text;

  INSERT INTO public.notifications (user_id, type, title, body, link)
  VALUES (
    _recipient,
    'session_dm',
    _title,
    LEFT(COALESCE(NEW.body, 'New message'), 140),
    _link
  );
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_notify_dm_recipient ON public.session_dm_messages;
CREATE TRIGGER trg_notify_dm_recipient
  AFTER INSERT ON public.session_dm_messages
  FOR EACH ROW EXECUTE FUNCTION public.tg_notify_dm_recipient();
