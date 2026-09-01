-- Migration: 20260904030300_season_close_cron.sql
-- Description: pg_cron scheduled trigger for automated season close inspection.
-- Journey: specs/001-connected-competition-platform/journeys.md (J9)
-- Spec: specs/001-connected-competition-platform/spec.md (FR-080)
-- Prerequisite: pg_cron and pg_net extensions must be enabled in Supabase.
-- Vault Prerequisite: The owner must insert the shared CRON_SECRET into Supabase Vault:
--   SELECT vault.create_secret('YOUR_CRON_SECRET_HERE', 'cron_secret');

-- Schedules daily check at 03:00 UTC (11:00 AM Asia/Kuala_Lumpur)
SELECT cron.schedule(
    'season-close-daily',
    '0 3 * * *',
    $cmd$
    SELECT net.http_post(
        url := 'https://ilwirsports.app/api/public/hooks/season-close-scheduler',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || COALESCE((SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret' LIMIT 1), '')
        ),
        body := '{}'::jsonb
    ) AS request_id;
    $cmd$
);

