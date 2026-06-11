ALTER TABLE public.notification_history ADD COLUMN IF NOT EXISTS dedupe_key text;
CREATE UNIQUE INDEX IF NOT EXISTS notification_history_user_dedupe_uidx
  ON public.notification_history (user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;