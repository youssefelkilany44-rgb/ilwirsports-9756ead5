-- Migration: 20260904030300_season_close_cron.sql
-- Description: pg_cron scheduled trigger for automated season close inspection.
-- Journey: specs/001-connected-competition-platform/journeys.md (J9)
-- Spec: specs/001-connected-competition-platform/spec.md (FR-080)
--
-- PREREQUISITES — this migration refuses to run unless all three hold:
--   1. pg_cron is enabled.
--   2. pg_net is enabled (provides net.http_post).
--   3. A vault secret named 'cron_secret' exists. Create it FIRST with:
--        SELECT vault.create_secret('<generated-secret>', 'cron_secret');
--      Never paste that value into Git, SQL source, logs, prompts or screenshots.
--
-- The receiving endpoint (src/routes/api/public/hooks/season-close-scheduler.ts)
-- verifies the bearer with requireCronAuth, which reads the SAME vault secret via
-- the get_cron_secret RPC. There is no environment variable to keep in sync.
--
-- ROLLBACK:  SELECT cron.unschedule('season-close-daily');
-- VERIFY:    SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'season-close-daily';

-- Fail loudly rather than scheduling a job that would 401 silently every night.
DO $guard$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        RAISE EXCEPTION 'pg_cron is not enabled. Enable it before scheduling season close.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
        RAISE EXCEPTION 'pg_net is not enabled; net.http_post would not exist.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret') THEN
        RAISE EXCEPTION
            'Vault secret cron_secret is missing. Create it first with vault.create_secret(...), '
            'named cron_secret. Refusing to schedule a job whose Authorization header would be '
            'an empty bearer and would 401 on every run with nothing surfaced.';
    END IF;
END
$guard$;

-- Schedules daily check at 03:00 UTC (11:00 AM Asia/Kuala_Lumpur)
SELECT cron.schedule(
    'season-close-daily',
    '0 3 * * *',
    $cmd$
    SELECT net.http_post(
        url := 'https://ilwirsports.app/api/public/hooks/season-close-scheduler',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret' LIMIT 1)
        ),
        body := '{}'::jsonb
    ) AS request_id;
    $cmd$
);
