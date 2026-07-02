-- CHANGE 2 (b) — retire redundant cron `ilwir-fcm-dispatch`.
--   The `dispatch-scheduled-campaigns` cron already promotes scheduled → queued
--   and pings /api/public/push-dispatch every minute with a valid Bearer
--   <cron_secret>. Keeping the legacy job around is a silently-failing landmine.
DO $$
DECLARE
  v_jobid bigint;
BEGIN
  SELECT jobid INTO v_jobid FROM cron.job WHERE jobname = 'ilwir-fcm-dispatch';
  IF v_jobid IS NOT NULL THEN
    PERFORM cron.unschedule(v_jobid);
  END IF;
END $$;

-- CHANGE 4 (b) — drop orphaned `push_subscriptions` table.
DROP TABLE IF EXISTS public.push_subscriptions CASCADE;

-- CHANGE 3 — real DB-backed Security Findings + Linter Warnings.
CREATE TABLE IF NOT EXISTS public.admin_security_findings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  internal_id   text NOT NULL UNIQUE,
  scanner_name  text NOT NULL DEFAULT 'supabase_security_scanner',
  severity      text NOT NULL CHECK (severity IN ('critical','high','medium','low','info')),
  title         text NOT NULL,
  description   text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open','fixed','ignored')),
  added_at      timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_security_findings TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.admin_linter_warnings (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code     text NOT NULL,
  label    text NOT NULL,
  target   text NOT NULL,
  note     text,
  seen_at  timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_linter_warnings TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.admin_security_scan_meta (
  id                integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_scan_at      timestamptz,
  last_scan_status  text NOT NULL DEFAULT 'idle' CHECK (last_scan_status IN ('idle','running','ok','failed')),
  last_scan_note    text NOT NULL DEFAULT ''
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_security_scan_meta TO authenticated, service_role;
INSERT INTO public.admin_security_scan_meta (id) VALUES (1)
  ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.admin_security_findings  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_linter_warnings    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_security_scan_meta ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin all findings" ON public.admin_security_findings;
CREATE POLICY "admin all findings" ON public.admin_security_findings
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "admin all warnings" ON public.admin_linter_warnings;
CREATE POLICY "admin all warnings" ON public.admin_linter_warnings
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "admin all scan meta" ON public.admin_security_scan_meta;
CREATE POLICY "admin all scan meta" ON public.admin_security_scan_meta
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE INDEX IF NOT EXISTS admin_security_findings_status_idx
  ON public.admin_security_findings (status, added_at DESC);
CREATE INDEX IF NOT EXISTS admin_linter_warnings_seen_at_idx
  ON public.admin_linter_warnings (seen_at DESC);

-- updated_at trigger for admin_security_findings
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_admin_security_findings_updated ON public.admin_security_findings;
CREATE TRIGGER trg_admin_security_findings_updated
  BEFORE UPDATE ON public.admin_security_findings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();