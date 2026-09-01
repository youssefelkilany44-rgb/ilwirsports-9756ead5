-- Migration: 20260904030300_season_close_cron.sql
-- Description: pg_cron scheduled trigger for automated season close inspection.
-- Journey: specs/001-connected-competition-platform/journeys.md (J9)
-- Spec: specs/001-connected-competition-platform/spec.md (FR-080)

-- Schedules daily check at 03:00 UTC (11:00 AM Asia/Kuala_Lumpur)
SELECT cron.schedule(
    'season-close-daily',
    '0 3 * * *',
    $cmd$
    SELECT net.http_post(
        url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/season-close-scheduler',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='cron_secret')
        ),
        body := '{}'::jsonb
    ) AS request_id;
    $cmd$
);
