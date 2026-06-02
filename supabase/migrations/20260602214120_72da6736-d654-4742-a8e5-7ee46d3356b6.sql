-- 1) Admin alerts table for email send failures
CREATE TABLE IF NOT EXISTS public.admin_email_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info','warning','critical')),
  message TEXT NOT NULL,
  failure_count INTEGER NOT NULL DEFAULT 0,
  window_minutes INTEGER NOT NULL DEFAULT 15,
  sample JSONB,
  acknowledged_at TIMESTAMPTZ,
  acknowledged_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, UPDATE ON public.admin_email_alerts TO authenticated;
GRANT ALL ON public.admin_email_alerts TO service_role;

ALTER TABLE public.admin_email_alerts ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Admins can view email alerts"
    ON public.admin_email_alerts FOR SELECT
    TO authenticated
    USING (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'super_admin')
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE POLICY "Admins can acknowledge email alerts"
    ON public.admin_email_alerts FOR UPDATE
    TO authenticated
    USING (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'super_admin')
    )
    WITH CHECK (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'super_admin')
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_admin_email_alerts_created ON public.admin_email_alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_email_alerts_unack ON public.admin_email_alerts(acknowledged_at) WHERE acknowledged_at IS NULL;

-- 2) Enable realtime on email_send_log so the admin UI can react instantly.
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.email_send_log;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
ALTER TABLE public.email_send_log REPLICA IDENTITY FULL;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_email_alerts;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
ALTER TABLE public.admin_email_alerts REPLICA IDENTITY FULL;

-- 3) Scheduled watcher: every 5 minutes, look at the last 15 minutes of email_send_log.
--    If 3 or more unique messages ended in failed/dlq/bounced and no unacknowledged
--    alert already exists for the current window, insert one.
CREATE OR REPLACE FUNCTION public.check_email_send_failures()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_sample JSONB;
  v_threshold INTEGER := 3;
  v_window_minutes INTEGER := 15;
BEGIN
  WITH latest AS (
    SELECT DISTINCT ON (message_id) message_id, status, template_name, recipient_email, error_message, created_at
    FROM public.email_send_log
    WHERE message_id IS NOT NULL
      AND created_at >= now() - (v_window_minutes || ' minutes')::interval
    ORDER BY message_id, created_at DESC
  ),
  failed AS (
    SELECT * FROM latest WHERE status IN ('failed','dlq','bounced')
  )
  SELECT
    COUNT(*),
    COALESCE(jsonb_agg(jsonb_build_object(
      'template', template_name,
      'status', status,
      'error', error_message,
      'at', created_at
    ) ORDER BY created_at DESC) FILTER (WHERE message_id IS NOT NULL), '[]'::jsonb)
  INTO v_count, v_sample
  FROM failed;

  IF v_count < v_threshold THEN
    RETURN;
  END IF;

  -- Suppress duplicates: don't insert a new alert if an unacknowledged one already
  -- exists in the same window.
  IF EXISTS (
    SELECT 1 FROM public.admin_email_alerts
    WHERE alert_type = 'email_send_failure_spike'
      AND acknowledged_at IS NULL
      AND created_at >= now() - (v_window_minutes || ' minutes')::interval
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.admin_email_alerts(alert_type, severity, message, failure_count, window_minutes, sample)
  VALUES (
    'email_send_failure_spike',
    CASE WHEN v_count >= 10 THEN 'critical' WHEN v_count >= 5 THEN 'warning' ELSE 'info' END,
    v_count || ' email send failures in the last ' || v_window_minutes || ' minutes',
    v_count,
    v_window_minutes,
    v_sample
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_email_send_failures() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_email_send_failures() TO service_role;

-- Schedule the watcher every 5 minutes via pg_cron. Unschedule the old job first
-- so re-runs of this migration stay idempotent.
DO $$ BEGIN
  PERFORM cron.unschedule('email-send-failure-watch');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'email-send-failure-watch',
  '*/5 * * * *',
  $cron$ SELECT public.check_email_send_failures(); $cron$
);
