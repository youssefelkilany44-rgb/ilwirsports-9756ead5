-- Ops job monitor.
--
-- Eight scheduled jobs sat switched off for at least seventeen days in December
-- 2026 - session reminders, membership reconciliation, monthly boosts, cart
-- recovery, the pending-order sweep and three more - and nothing anywhere
-- noticed or reported it. This is the detector.
--
-- Three outcomes, all of them alert, and the third one matters most:
--   inactive   the job is switched off, or gone from the scheduler
--   stale      no successful run inside twice that job's own interval
--   blind      the monitor cannot see run history at all, so it must not imply
--              that the jobs are fine. A monitor that goes quiet because its own
--              evidence table was truncated is the same failure with extra steps.
--
-- The interval is read from cron.job.schedule, never hardcoded, so changing a
-- cadence cannot silently disable the check. Run history is kept for about 17
-- days, so every comparison is against the schedule interval and never against
-- the oldest row in the table.
--
-- ilwir-article-autopilot is deliberately outside the expected set: it is off by
-- the owner's decision. The other forty-odd inactive jobs are inactive on
-- purpose and must stay silent.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- The only thing the database cannot read is when a job was switched on: cron.job
-- carries no enable timestamp. First sighting is the closest measurable proxy, so
-- a job that has never run is given twice its interval from the moment the
-- monitor first saw it before it is called broken. Without this, every enable
-- would produce a false alarm the moment the next monitor run landed.
CREATE TABLE IF NOT EXISTS public.ops_job_monitor_seen (
  jobname text PRIMARY KEY,
  first_seen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ops_job_monitor_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ops_job_monitor_seen FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.ops_job_monitor_seen TO service_role;

-- Minutes between runs, from the cron expression itself. Covers the forms this
-- app actually uses: */n minutes, */n hours, hourly, daily, monthly and a weekly
-- fallback. Deliberately conservative: an unparsed shape falls back to weekly
-- rather than to something tight that would cry wolf.
CREATE OR REPLACE FUNCTION public.ops_cron_interval_minutes(p_schedule text)
RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  m text := split_part(coalesce(p_schedule,''), ' ', 1);
  h text := split_part(coalesce(p_schedule,''), ' ', 2);
  dom text := split_part(coalesce(p_schedule,''), ' ', 3);
  mon text := split_part(coalesce(p_schedule,''), ' ', 4);
  dow text := split_part(coalesce(p_schedule,''), ' ', 5);
  n integer;
BEGIN
  IF m LIKE '*/%' THEN
    n := nullif(replace(m,'*/',''),'')::int;
    RETURN greatest(coalesce(n,60),1);
  END IF;
  IF h LIKE '*/%' THEN
    n := nullif(replace(h,'*/',''),'')::int;
    RETURN greatest(coalesce(n,1),1) * 60;
  END IF;
  IF h = '*' THEN RETURN 60; END IF;
  IF dom LIKE '*/%' THEN
    n := nullif(replace(dom,'*/',''),'')::int;
    RETURN greatest(coalesce(n,1),1) * 1440;
  END IF;
  IF dom = '*' AND mon = '*' AND dow = '*' THEN RETURN 1440; END IF;
  IF dom <> '*' AND mon = '*' THEN RETURN 43200; END IF;   -- monthly
  RETURN 10080;                                            -- weekly fallback
END $$;
REVOKE ALL ON FUNCTION public.ops_cron_interval_minutes(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ops_job_monitor_v1()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- One list, one place. Adding a job that must stay running means adding it here.
  expected text[] := ARRAY[
    'release_expired_reservations',
    'session-reminders-every-5min',
    'sweep-pending-orders',
    'membership-abandoned-intent-sweep',
    'abandoned-payment-reminder',
    'ilwir-cart-abandonment',
    'ilwir-reconcile-memberships',
    'expire-club-memberships',
    'grant-monthly-membership-boosts'
  ];
  name text;
  schedule text;
  active boolean;
  blind text;
  newest timestamptz;
  last_ok timestamptz;
  first_seen timestamptz;
  iv integer;
  viol jsonb := '[]'::jsonb;
  log_run text;
BEGIN
  -- Can the monitor see anything at all?
  log_run := current_setting('cron.log_run', true);
  IF log_run IS NOT NULL AND log_run <> 'on' THEN
    blind := format('cron.log_run is %s, so no run history is being written', log_run);
  END IF;
  SELECT max(start_time) INTO newest FROM cron.job_run_details;
  IF blind IS NULL AND (newest IS NULL OR newest < now() - interval '2 hours') THEN
    blind := format('the newest run detail is %s, so the scheduler has recorded nothing recently',
                    coalesce(newest::text, 'absent'));
  END IF;

  FOREACH name IN ARRAY expected LOOP
    SELECT cj.schedule, cj.active INTO schedule, active
      FROM cron.job cj WHERE cj.jobname = name LIMIT 1;
    IF NOT FOUND THEN
      viol := viol || jsonb_build_object('job', name, 'state', 'inactive',
                                         'detail', 'not present in cron.job');
      CONTINUE;
    END IF;
    IF active IS NOT TRUE THEN
      viol := viol || jsonb_build_object('job', name, 'state', 'inactive',
                                         'detail', 'cron.job.active is false');
      CONTINUE;
    END IF;

    iv := public.ops_cron_interval_minutes(schedule);

    SELECT max(r.start_time) INTO last_ok
      FROM cron.job_run_details r JOIN cron.job cj ON cj.jobid = r.jobid
     WHERE cj.jobname = name AND r.status IN ('succeeded', 'success');

    IF last_ok IS NULL THEN
      INSERT INTO public.ops_job_monitor_seen(jobname) VALUES (name)
      ON CONFLICT (jobname) DO NOTHING;
      SELECT s.first_seen_at INTO first_seen
        FROM public.ops_job_monitor_seen s WHERE s.jobname = name;
      IF first_seen IS NOT NULL AND now() > first_seen + make_interval(mins => greatest(iv,1) * 2) THEN
        viol := viol || jsonb_build_object(
          'job', name, 'state', 'never_ran',
          'detail', format('no successful run in %s minutes of watching (schedule %s)',
                           round(extract(epoch FROM (now() - first_seen)) / 60), schedule));
      END IF;
    ELSIF last_ok < now() - make_interval(mins => greatest(iv,1) * 2) THEN
      viol := viol || jsonb_build_object(
        'job', name, 'state', 'stale',
        'detail', format('last success %s, schedule %s', last_ok, schedule));
    ELSE
      -- Healthy: drop the grace marker so a future outage starts its own clock.
      DELETE FROM public.ops_job_monitor_seen WHERE jobname = name;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('checked_at', now(), 'blind', blind, 'violations', viol);
END $$;
REVOKE ALL ON FUNCTION public.ops_job_monitor_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ops_job_monitor_v1() TO service_role;

-- Posts to the app hook only when there is something to say, so a healthy system
-- makes no requests at all. The hook owns the email and the recipient list.
CREATE OR REPLACE FUNCTION public.run_ops_job_monitor()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  report jsonb;
  secret text;
BEGIN
  report := public.ops_job_monitor_v1();
  IF (report->>'blind') IS NOT NULL
     OR jsonb_array_length(coalesce(report->'violations', '[]'::jsonb)) > 0 THEN
    BEGIN
      secret := public.get_cron_secret();
    EXCEPTION WHEN OTHERS THEN
      secret := NULL;
    END;
    BEGIN
      PERFORM net.http_post(
        url := 'https://ilwirsports.app/api/public/hooks/ops-job-monitor',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || coalesce(secret, '')
        ),
        body := report
      );
    EXCEPTION WHEN OTHERS THEN
      -- The report is still returned to the caller, which pg_cron logs.
      NULL;
    END;
  END IF;
  RETURN report;
END $$;
REVOKE ALL ON FUNCTION public.run_ops_job_monitor() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_ops_job_monitor() TO service_role;

DO $$ BEGIN PERFORM cron.unschedule('ops-job-monitor'); EXCEPTION WHEN others THEN NULL; END $$;
SELECT cron.schedule('ops-job-monitor', '*/15 * * * *',
                     $cron$SELECT public.run_ops_job_monitor();$cron$);

COMMIT;
