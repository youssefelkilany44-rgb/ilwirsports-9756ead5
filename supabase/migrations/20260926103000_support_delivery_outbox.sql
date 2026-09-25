BEGIN;
SET LOCAL lock_timeout = '5s';
-- A queued record is not device delivery. Existing callers keep their default;
-- this lane explicitly leaves delivered_at NULL for the push-track callback.
ALTER TABLE public.notification_history ALTER COLUMN delivered_at DROP NOT NULL;
-- Channel state is service-only, never mixed with client-readable message text.
CREATE TABLE public.support_delivery_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.support_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  history_id uuid NOT NULL REFERENCES public.notification_history(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('push', 'email')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'accepted', 'suppressed', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_id uuid,
  lease_until timestamptz,
  accepted_token_ids uuid[] NOT NULL DEFAULT '{}',
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(message_id, user_id, channel)
);
ALTER TABLE public.support_delivery_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_delivery_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.support_delivery_jobs TO service_role;
CREATE INDEX support_delivery_due ON public.support_delivery_jobs(next_attempt_at)
  WHERE status IN ('queued', 'sending');

CREATE OR REPLACE FUNCTION public.support_after_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE owner_id uuid; recipient uuid; nid uuid; hid uuid; title text; preview text; link text;
BEGIN
  SELECT user_id INTO owner_id FROM public.support_threads WHERE id = NEW.thread_id;
  -- Only customer messages and staff replies; never dispatch an internal note.
  IF NEW.sender_role NOT IN ('user', 'admin') THEN RETURN NEW; END IF;
  UPDATE public.support_threads SET last_message_at = NEW.created_at, updated_at = now(),
    admin_unread_count = admin_unread_count + CASE WHEN NEW.sender_role = 'user' THEN 1 ELSE 0 END,
    user_unread_count = user_unread_count + CASE WHEN NEW.sender_role = 'admin' THEN 1 ELSE 0 END
    WHERE id = NEW.thread_id;
  title := CASE WHEN NEW.sender_role = 'user' THEN 'New support message' ELSE 'Support replied' END;
  preview := public.support_notification_preview(NEW.body, CASE WHEN NEW.sender_role = 'user' THEN 'admin' ELSE 'user' END);
  link := CASE WHEN NEW.sender_role = 'user' THEN '/admin/support/' ELSE '/settings/support/contact?thread=' END || NEW.thread_id::text;
  FOR recipient IN
    SELECT DISTINCT ur.user_id FROM public.user_roles ur
      WHERE NEW.sender_role = 'user' AND ur.role IN ('admin', 'super_admin', 'moderator') AND ur.user_id <> NEW.sender_id
    UNION SELECT owner_id WHERE NEW.sender_role = 'admin' AND owner_id IS NOT NULL
  LOOP
    -- The inbox is durable even when external notifications are muted.
    INSERT INTO public.notifications(user_id, type, title, body, link)
      VALUES (recipient, CASE WHEN NEW.sender_role = 'user' THEN 'support_message' ELSE 'support_reply' END,
        title, preview, link) RETURNING id INTO nid;
    INSERT INTO public.notification_deliveries(user_id, notification_id, category, priority, dedup_key)
      VALUES (recipient, nid, 'support', 7, 'support_msg:' || NEW.id::text);
    INSERT INTO public.notification_history(user_id, title, body, url, category, status, delivered_at, dedupe_key)
      VALUES (recipient, title, preview, link, 'messages', 'queued', NULL, 'support_msg:' || NEW.id::text)
      RETURNING id INTO hid;
    INSERT INTO public.support_delivery_jobs(message_id, user_id, notification_id, history_id, channel)
      VALUES (NEW.id, recipient, nid, hid, 'push');
    -- Internal staff email is independent of whether a device token exists.
    IF NEW.sender_role = 'user' THEN
      INSERT INTO public.support_delivery_jobs(message_id, user_id, notification_id, history_id, channel)
        VALUES (NEW.id, recipient, nid, hid, 'email');
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.support_after_message() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_support_deliveries()
RETURNS SETOF public.support_delivery_jobs LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public.support_delivery_jobs SET status = 'failed', last_error = 'attempt_limit'
    WHERE attempts >= 5 AND status IN ('queued', 'sending') AND coalesce(lease_until, now()) <= now();
  RETURN QUERY
    WITH due AS (
      SELECT id FROM public.support_delivery_jobs
      WHERE attempts < 5 AND next_attempt_at <= now()
        AND (status = 'queued' OR (status = 'sending' AND lease_until < now()))
      ORDER BY next_attempt_at, id FOR UPDATE SKIP LOCKED LIMIT 5
    ) UPDATE public.support_delivery_jobs j SET status = 'sending', attempts = attempts + 1,
        lease_id = gen_random_uuid(), lease_until = now() + interval '5 minutes'
      FROM due WHERE j.id = due.id RETURNING j.*;
END $$;
REVOKE ALL ON FUNCTION public.claim_support_deliveries() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_support_deliveries() TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
