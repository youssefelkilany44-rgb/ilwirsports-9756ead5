-- Spec 022 AD T104 — keep generated product articles out of public search when
-- their linked product is actually deleted. The BEFORE DELETE trigger executes
-- inside the delete transaction: an RPC refusal or a later FK failure rolls the
-- article status change back with the product delete.
-- Forward-only. No production application is part of this source task.

SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.draft_auto_product_article_before_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.articles
     SET status = 'draft'
   WHERE product_id = OLD.id
     AND status IN ('published', 'scheduled')
     AND metadata -> 'auto' = 'true'::jsonb;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.draft_auto_product_article_before_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS products_draft_auto_article_before_delete ON public.products;
CREATE TRIGGER products_draft_auto_article_before_delete
  BEFORE DELETE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.draft_auto_product_article_before_delete();

-- Spec 022 AD T105 — schedule article publishing against the canonical host.
-- This re-registers the existing five-minute job and removes prior jobs that
-- target this hook so retries cannot leave duplicate publishers running.
DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE EXCEPTION 'pg_cron is not enabled; cannot schedule ilwir-publish-scheduled-articles.';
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

-- One DO block: the unschedule and the reschedule commit together. If the
-- schedule step fails, the unschedule rolls back too, so the publisher is never
-- left with zero jobs. Only the exact job name is removed; a LIKE on the command
-- would also remove unrelated jobs that point at the same hook path.
DO $$
DECLARE
  _job record;
BEGIN
  FOR _job IN
    SELECT jobid
      FROM cron.job
     WHERE jobname = 'ilwir-publish-scheduled-articles'
  LOOP
    PERFORM cron.unschedule(_job.jobid);
  END LOOP;

  PERFORM cron.schedule(
    'ilwir-publish-scheduled-articles',
    '*/5 * * * *',
    $cmd$
    SELECT net.http_post(
      url := 'https://ilwirsports.app/api/public/hooks/publish-scheduled',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')
      ),
      body := '{}'::jsonb
    ) AS request_id;
    $cmd$
  );
END
$$;
