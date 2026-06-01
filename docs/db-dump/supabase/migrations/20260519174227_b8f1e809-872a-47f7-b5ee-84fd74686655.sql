
-- Support threads (one per user, auto-created)
CREATE TABLE IF NOT EXISTS public.support_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  subject text DEFAULT 'Support request',
  status text NOT NULL DEFAULT 'open',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  user_unread_count integer NOT NULL DEFAULT 0,
  admin_unread_count integer NOT NULL DEFAULT 0,
  user_typing_at timestamptz,
  admin_typing_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_threads_last_msg_idx ON public.support_threads(last_message_at DESC);

ALTER TABLE public.support_threads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "support_threads owner read" ON public.support_threads
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'moderator'));

CREATE POLICY "support_threads owner insert" ON public.support_threads
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "support_threads owner or admin update" ON public.support_threads
  FOR UPDATE TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'moderator'))
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'moderator'));

-- Messages
CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.support_threads(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('user','admin')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_messages_thread_idx ON public.support_messages(thread_id, created_at);

ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "support_messages read" ON public.support_messages
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.support_threads t WHERE t.id = thread_id
      AND (t.user_id = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'moderator')))
  );

CREATE POLICY "support_messages insert" ON public.support_messages
  FOR INSERT TO authenticated WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.support_threads t WHERE t.id = thread_id
      AND (t.user_id = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'moderator')))
    AND (
      (sender_role = 'user' AND EXISTS (SELECT 1 FROM public.support_threads t WHERE t.id = thread_id AND t.user_id = auth.uid()))
      OR (sender_role = 'admin' AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'moderator')))
    )
  );

-- Trigger: update thread on new message + notify counterparty
CREATE OR REPLACE FUNCTION public.support_after_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _owner uuid; _title text; _body text;
BEGIN
  SELECT user_id INTO _owner FROM public.support_threads WHERE id = NEW.thread_id;

  IF NEW.sender_role = 'user' THEN
    UPDATE public.support_threads
      SET last_message_at = NEW.created_at,
          admin_unread_count = admin_unread_count + 1,
          updated_at = now()
      WHERE id = NEW.thread_id;
    -- Notify all admins
    INSERT INTO public.notifications(user_id, type, title, body, link)
    SELECT ur.user_id, 'support_message', 'New support message',
           left(NEW.body, 140), '/admin/support/' || NEW.thread_id::text
      FROM public.user_roles ur
     WHERE ur.role IN ('admin','super_admin','moderator')
       AND ur.user_id <> NEW.sender_id;
  ELSE
    UPDATE public.support_threads
      SET last_message_at = NEW.created_at,
          user_unread_count = user_unread_count + 1,
          updated_at = now()
      WHERE id = NEW.thread_id;
    INSERT INTO public.notifications(user_id, type, title, body, link)
    VALUES (_owner, 'support_reply', 'Support replied',
            left(NEW.body, 140), '/settings/support/contact');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS support_after_message_trg ON public.support_messages;
CREATE TRIGGER support_after_message_trg
AFTER INSERT ON public.support_messages
FOR EACH ROW EXECUTE FUNCTION public.support_after_message();

-- Auto-promote specific admin email
CREATE OR REPLACE FUNCTION public.support_auto_grant_admin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF lower(NEW.email) = 'youssefelkilany44@gmail.com' THEN
    INSERT INTO public.user_roles(user_id, role) VALUES (NEW.id, 'admin')
      ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS support_auto_grant_admin_trg ON auth.users;
CREATE TRIGGER support_auto_grant_admin_trg
AFTER INSERT OR UPDATE OF email ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.support_auto_grant_admin();

-- Backfill admin grant for existing user(s) with that email
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin'::app_role FROM auth.users WHERE lower(email) = 'youssefelkilany44@gmail.com'
ON CONFLICT DO NOTHING;

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.support_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.support_threads;
