
-- 1. Reshape session_email_dispatches to per-recipient rows
ALTER TABLE public.session_email_dispatches
  DROP COLUMN IF EXISTS recipient_count,
  DROP COLUMN IF EXISTS skipped_count;

ALTER TABLE public.session_email_dispatches
  ALTER COLUMN host_id DROP NOT NULL;

ALTER TABLE public.session_email_dispatches
  ADD COLUMN IF NOT EXISTS window_key text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'host',
  ADD COLUMN IF NOT EXISTS recipient_user_id uuid,
  ADD COLUMN IF NOT EXISTS recipient_email text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'queued',
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS message_id text,
  ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

ALTER TABLE public.session_email_dispatches
  DROP CONSTRAINT IF EXISTS session_email_dispatches_status_check;
ALTER TABLE public.session_email_dispatches
  ADD CONSTRAINT session_email_dispatches_status_check
  CHECK (status IN ('queued','sent','skipped','failed'));

ALTER TABLE public.session_email_dispatches
  DROP CONSTRAINT IF EXISTS session_email_dispatches_source_check;
ALTER TABLE public.session_email_dispatches
  ADD CONSTRAINT session_email_dispatches_source_check
  CHECK (source IN ('host','cron','test'));

CREATE INDEX IF NOT EXISTS idx_sed_status_created
  ON public.session_email_dispatches (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sed_template_status
  ON public.session_email_dispatches (template_name, status);
CREATE INDEX IF NOT EXISTS idx_sed_message_id
  ON public.session_email_dispatches (message_id);
CREATE INDEX IF NOT EXISTS idx_sed_recipient
  ON public.session_email_dispatches (recipient_email);

-- Admin visibility (host policy already exists)
DROP POLICY IF EXISTS "Admins can view all session email dispatches"
  ON public.session_email_dispatches;
CREATE POLICY "Admins can view all session email dispatches"
  ON public.session_email_dispatches
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- 2. Per-recipient operational session email toggle
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS notif_session_emails boolean NOT NULL DEFAULT true;
