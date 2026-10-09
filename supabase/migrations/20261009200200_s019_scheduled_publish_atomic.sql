-- Spec 019 T104 / FR-019-02 — scheduled product publish goes through the authority.
--
-- `publish_product_atomic` (20261003103000:48-70) only moves the three
-- visibility flags and writes an audit row. It has NO readiness check and no
-- side effects, so flipping scheduled products from SQL/pg_cron would bypass
-- FR-019-02 readiness and (Lane P2) the article, SEO and launch effects.
--
-- Therefore this migration REMOVES the `products` branch from
-- `process_scheduled_store_publishes()`: the SQL function no longer touches
-- products at all. The `store_collections` and `store_homepage_sections`
-- branches are kept verbatim. Scheduled products are instead published by the
-- new route `POST /api/public/hooks/publish-due-products`, which runs the
-- authority (`publishScheduledProduct` → `evaluatePublishReadiness` →
-- `publish_product_atomic`) and schedules via the pg_cron job below.
--
-- The signature, SECURITY DEFINER mode, the audit blocks and the REVOKE are
-- kept. `SET search_path = public, pg_temp` is kept from the hardening in
-- 20260905020000:45-46 (NOT the older `SET search_path TO 'public'`).
--
-- Phase C order: deploy the route, then apply this migration in the same window.
--
-- Idempotent `CREATE OR REPLACE`. The cron job is unscheduled-if-exists first.
-- Grants nothing to anon. No secret literal — the bearer is read from Vault.
--
-- ROLLBACK: re-apply the body from 20260514065921; SELECT cron.unschedule('ilwir-publish-due-products').

SET lock_timeout = '8s';

-- 1) Scheduled store publishes — collections and homepage sections only.
CREATE OR REPLACE FUNCTION public.process_scheduled_store_publishes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _changed int := 0;
  _c int;
  _err_text text;
  _err_state text;
BEGIN
  BEGIN
    UPDATE public.store_collections
      SET status = 'published'
      WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
    GET DIAGNOSTICS _c = ROW_COUNT; _changed := _changed + _c;

    UPDATE public.store_homepage_sections
      SET status = 'published'
      WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= now();
    GET DIAGNOSTICS _c = ROW_COUNT; _changed := _changed + _c;

    IF _changed > 0 THEN
      INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
        VALUES (NULL, 'scheduled_publish', 'cron', NULL,
                jsonb_build_object('rows_promoted', _changed, 'at', now()));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS
      _err_text = MESSAGE_TEXT,
      _err_state = RETURNED_SQLSTATE;
    INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
      VALUES (NULL, 'scheduled_publish_failed', 'cron', NULL,
              jsonb_build_object(
                'error', _err_text,
                'sqlstate', _err_state,
                'rows_promoted_before_failure', _changed,
                'at', now()
              ));
  END;
END $$;

REVOKE EXECUTE ON FUNCTION public.process_scheduled_store_publishes() FROM anon, public, authenticated;

-- 2) Schedule the product-publish hook. Fail loudly rather than schedule a job
--    that would 401 (or not exist) every 5 minutes with nothing surfaced.
DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'pg_cron is not enabled; cannot schedule ilwir-publish-due-products.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RAISE EXCEPTION 'pg_net is not enabled; net.http_post would not exist.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
    RAISE EXCEPTION
      'Vault secret cron_secret is missing. Refusing to schedule a job whose Authorization '
      'header would be an empty bearer and would 401 on every run.';
  END IF;
END
$guard$;

-- 3) Unschedule-if-exists: drop every job that already targets this hook, whatever it is named.
DO $$
DECLARE
  _job record;
BEGIN
  FOR _job IN
    SELECT jobid FROM cron.job WHERE command LIKE '%hooks/publish-due-products%'
  LOOP
    PERFORM cron.unschedule(_job.jobid);
  END LOOP;
END
$$;

-- 4) Schedule it. The hook enforces its own Authorization: Bearer <cron_secret> check.
select cron.schedule(
  'ilwir-publish-due-products',
  '*/5 * * * *',
  $cmd$
  select net.http_post(
    url := 'https://ilwirsports.app/api/public/hooks/publish-due-products',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);
