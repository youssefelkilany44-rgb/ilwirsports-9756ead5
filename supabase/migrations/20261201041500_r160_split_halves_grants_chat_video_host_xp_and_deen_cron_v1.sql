-- R160b: 1) Least-privilege service_role grants on session_split_halves tables
--        2) Add 'video' to public.chat_kind enum for real chat video uploads
--        3) Anti-spam Host +80 XP trigger (award only once >=1 non-host player joins;
--           preserves R190 parent_session_id IS NULL invariant; uses uuid ref_id + enum-safe status)
--        4) Fail-closed idempotent pg_cron registration for ilwir_deen_push_dispatch (repo == live)
SET lock_timeout = '8s';
SET statement_timeout = '30s';

-- 1. Least-privilege service_role grants on Split-Halves tables (anon/authenticated unchanged)
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.session_split_halves
  TO service_role;

GRANT SELECT
  ON TABLE public.session_split_halves_bookings
  TO service_role;

-- 2. Extend public.chat_kind enum with 'video'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'chat_kind') THEN
    ALTER TYPE public.chat_kind ADD VALUE IF NOT EXISTS 'video';
  END IF;
END
$$;

-- 3. Anti-spam Host +80 XP: stop awarding on empty session INSERT; award once >=1 non-host player joins
CREATE OR REPLACE FUNCTION public.xp_on_session_hosted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- R160b: Empty solo session creation no longer awards +80 XP immediately.
  -- Award happens in xp_on_session_hosted_first_join() once >=1 non-host player joins.
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.xp_on_session_hosted_first_join()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_host_id uuid;
  v_already_awarded boolean;
BEGIN
  IF NEW.status NOT IN ('joined', 'attended') THEN
    RETURN NEW;
  END IF;

  -- Enum-safe status check (public.session_status = {scheduled, live, completed, cancelled})
  -- and R190 invariant: recurring child occurrences (parent_session_id IS NOT NULL) do not mint host XP.
  SELECT s.host_id INTO v_host_id
  FROM public.sessions s
  WHERE s.id = NEW.session_id
    AND s.status IS DISTINCT FROM 'cancelled'::public.session_status
    AND s.parent_session_id IS NULL;

  IF v_host_id IS NULL OR NEW.user_id = v_host_id THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.xp_events
    WHERE user_id = v_host_id
      AND reason = 'session_hosted'
      AND ref_type = 'session'
      AND ref_id = NEW.session_id
  ) INTO v_already_awarded;

  IF NOT v_already_awarded THEN
    PERFORM public.award_xp(v_host_id, 80, 'session_hosted', 'session', NEW.session_id);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_xp_on_session_hosted_first_join ON public.session_participants;
CREATE TRIGGER trg_xp_on_session_hosted_first_join
  AFTER INSERT OR UPDATE OF status ON public.session_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.xp_on_session_hosted_first_join();

REVOKE ALL ON FUNCTION public.xp_on_session_hosted_first_join() FROM PUBLIC, anon, authenticated;

-- 4. Repo-tracked idempotent pg_cron registration for ilwir_deen_push_dispatch (fail-closed on missing secret)
DO $guard$
DECLARE
  v_jobid bigint;
  v_cron_secret text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    SELECT decrypted_secret INTO v_cron_secret
    FROM vault.decrypted_secrets
    WHERE name = 'cron_secret'
    LIMIT 1;

    IF v_cron_secret IS NULL OR length(trim(v_cron_secret)) = 0 THEN
      RAISE EXCEPTION 'ilwir_deen_push_dispatch requires cron_secret in vault.decrypted_secrets';
    END IF;

    SELECT jobid INTO v_jobid FROM cron.job WHERE jobname = 'ilwir_deen_push_dispatch';
    IF v_jobid IS NOT NULL THEN
      PERFORM cron.unschedule(v_jobid);
    END IF;
    PERFORM cron.schedule(
      'ilwir_deen_push_dispatch',
      '*/5 * * * *',
      $cron$
      SELECT net.http_post(
        url := 'https://ilwirsports.app/api/public/hooks/deen-push-dispatch',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret' LIMIT 1)
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
      );
      $cron$
    );
  END IF;
END
$guard$;
