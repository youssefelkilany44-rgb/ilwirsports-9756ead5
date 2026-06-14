
-- 1. Ensure vault holds the cron shared secret (idempotent).
do $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = 'cron_secret';
  if v is null then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'cron_secret',
      'Shared bearer used to authenticate /api/public/hooks/* cron callers'
    );
  end if;
end$$;

-- 2. SECURITY DEFINER helper so service_role hook code can read it without
--    exposing vault to the Data API. Locked down: only service_role may call.
create or replace function public.get_cron_secret()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'
$$;

revoke execute on function public.get_cron_secret() from public;
revoke execute on function public.get_cron_secret() from anon, authenticated;
grant  execute on function public.get_cron_secret() to service_role;

-- 3. Re-schedule every hook-calling cron job to send Authorization: Bearer <cron_secret>.
--    cron.schedule(name, schedule, command) overwrites the existing job with the same name.

select cron.schedule(
  'broadcast-dispatch-every-5min',
  '*/5 * * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/broadcast-dispatch',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'apikey','eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im12c21sd2dlbWV5aGRlYWVjaW1mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg0NzkwOTAsImV4cCI6MjA5NDA1NTA5MH0._w_2bA-QPkWurWq0gy7C_9ZoPkh-xSnrP-JD1KxCJlg',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'dispatch-scheduled-campaigns',
  '* * * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/dispatch-scheduled-campaigns',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'golden-session-award-daily',
  '0 2 * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/golden-session-award',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'golden-session-pick-weekly',
  '0 3 * * 1',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/golden-session-pick',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'ilwir-gsc-daily-snapshot',
  '15 3 * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/gsc-snapshot',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'ilwir-publish-scheduled-articles',
  '*/5 * * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/publish-scheduled',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'lock-stale-session-chats',
  '*/15 * * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/lock-stale-chats',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'session-reminders-every-5min',
  '*/5 * * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/session-reminders',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'streak-maintenance-daily',
  '30 3 * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/streak-maintenance',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'venue-coverage-daily',
  '0 2 * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/venue-coverage-snapshot',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{"kind":"daily"}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'venue-coverage-monthly',
  '0 3 1 * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/venue-coverage-snapshot',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{"kind":"monthly"}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'weather-check-every-3h',
  '7 */3 * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/weather-check',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);

select cron.schedule(
  'weekly-recap-hourly',
  '5 * * * *',
  $cmd$
  select net.http_post(
    url := 'https://project--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app/api/public/hooks/weekly-recap',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $cmd$
);
