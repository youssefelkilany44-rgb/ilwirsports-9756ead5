-- ============================================================================
-- 015 T053 — Automated attendance anomaly agent (FR-G05, US5).
--
-- Forward-only, idempotent (re-runnable). Adds the scheduled sweep that turns
-- the inline proof-time signals from 20261003104000 into standing findings, and
-- keeps the 24 h presence TTL purged.
--
--   attendance_anomaly_sweep()  flags, into public.attendance_anomalies:
--     * shared_device      same device_hash used by >1 account in one session
--     * impossible_travel  one user, two proofs too far apart in time/distance
--     * outside_window     proof created outside the session check-in window
--     * repeated_rejects   a user with >= 3 rejects in the last 24 h
--
--   For every flagged (user_id, session_id) it DOWNGRADES a still-unresolved
--   `accept` proof (reviewed_at IS NULL) to `review`, so a consumer that credits
--   ONLY accepted proofs (T054) can never settle XP/attendance on a suspect scan.
--   It then notifies staff via the existing public.enqueue_notification helper.
--
--   purge_attendance_presence()  deletes presence pings older than 24 h (same
--   body as T050; re-declared here so this file is self-contained for the cron).
--
-- IDEMPOTENCY: every finding carries a stable `details.fact_key`; a partial
-- unique index on that key plus `ON CONFLICT DO NOTHING` makes a re-run (or two
-- concurrent runs) write each underlying fact exactly once. No duplicate
-- anomaly rows for the same fact — ever.
--
-- AUTHORITY: both functions are SECURITY DEFINER with a pinned empty search_path
-- and are executable by service_role ONLY (never anon/authenticated). The sweep
-- is a system actor: it reads user_roles directly, never auth.uid().
--
-- PRIVACY: no coordinates are stored or derived. impossible_travel compares the
-- SESSION VENUE coordinates already on public.sessions (lat/lng) and the
-- distance_m already recorded on the proofs; nothing new is persisted.
--
-- SCHEDULING: pg_cron `attendance-anomaly-sweep` every 5 min and
-- `attendance-presence-purge` daily. Each schedule unschedules a same-named job
-- first, and the whole DO block is guarded on pg_extension having pg_cron.
--
-- ROLLBACK:
--   SELECT cron.unschedule('attendance-anomaly-sweep');
--   SELECT cron.unschedule('attendance-presence-purge');
--   DROP FUNCTION IF EXISTS public.attendance_anomaly_sweep();
--   DROP INDEX IF EXISTS public.attendance_anomalies_fact_key_uniq;
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Stable fact key + partial unique index. Existing T050 rows have no
--    fact_key, so they are excluded by the predicate and never collide.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS attendance_anomalies_fact_key_uniq
  ON public.attendance_anomalies ((details ->> 'fact_key'))
  WHERE details ? 'fact_key';

-- ---------------------------------------------------------------------------
-- 2. Presence purge (24 h TTL). Same body as T050; re-declared for the cron.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_attendance_presence()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_n integer;
BEGIN
  DELETE FROM public.attendance_presence
   WHERE created_at < now() - interval '24 hours';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_attendance_presence() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_attendance_presence() TO service_role;

-- ---------------------------------------------------------------------------
-- 3. attendance_anomaly_sweep() — the agent. Returns the number of NEW
--    anomalies written this run (0 when the world is unchanged).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.attendance_anomaly_sweep()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new integer := 0;
  v_n   integer := 0;
BEGIN
  -- -----------------------------------------------------------------------
  -- 3a. shared_device — same device_hash across >1 account in one session.
  --     One finding per (session, device, account).
  -- -----------------------------------------------------------------------
  INSERT INTO public.attendance_anomalies
    (kind, severity, user_id, session_id, device_hash, details)
  SELECT 'shared_device', 2, p.user_id, p.session_id, p.device_hash,
         jsonb_build_object(
           'fact_key', 'shared_device:' || p.session_id::text || ':'
                       || p.device_hash || ':' || p.user_id::text,
           'reason', 'same device_hash used by multiple accounts in this session',
           'accounts', g.accounts)
    FROM public.attendance_presence p
    JOIN (
      SELECT session_id, device_hash, count(DISTINCT user_id) AS accounts
        FROM public.attendance_presence
       WHERE session_id IS NOT NULL
         AND device_hash IS NOT NULL
         AND created_at > now() - interval '24 hours'
       GROUP BY session_id, device_hash
      HAVING count(DISTINCT user_id) > 1
    ) g ON g.session_id = p.session_id AND g.device_hash = p.device_hash
   WHERE p.created_at > now() - interval '24 hours'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_new := v_new + v_n;

  -- -----------------------------------------------------------------------
  -- 3b. impossible_travel — one user, two consecutive proofs whose session
  --     venues are far apart but only minutes apart (implied speed > 200 km/h
  --     and > 50 km between venues). session_id = the newer proof's session.
  -- -----------------------------------------------------------------------
  INSERT INTO public.attendance_anomalies
    (kind, severity, user_id, session_id, details)
  SELECT 'impossible_travel', 3, o.user_id, o.session_id,
         jsonb_build_object(
           'fact_key', 'impossible_travel:' || o.user_id::text || ':'
                       || o.prev_id::text || ':' || o.id::text,
           'reason', 'two proofs too far apart in time for the distance between venues',
           'distance_m', round(public.geo_distance_m(o.lat, o.lng, o.prev_lat, o.prev_lng))::integer,
           'gap_seconds', extract(epoch FROM (o.created_at - o.prev_at))::integer)
    FROM (
      SELECT p.id, p.session_id, p.user_id, p.created_at, s.lat, s.lng,
             lag(p.id) OVER w AS prev_id,
             lag(p.created_at) OVER w AS prev_at,
             lag(s.lat) OVER w AS prev_lat,
             lag(s.lng) OVER w AS prev_lng
        FROM public.attendance_proofs p
        JOIN public.sessions s ON s.id = p.session_id
       WHERE p.session_id IS NOT NULL
         AND p.decision IN ('accept', 'review')
         AND s.lat IS NOT NULL AND s.lng IS NOT NULL
      WINDOW w AS (PARTITION BY p.user_id ORDER BY p.created_at)
    ) o
   WHERE o.prev_at IS NOT NULL
     AND o.prev_lat IS NOT NULL AND o.prev_lng IS NOT NULL
     AND o.created_at > o.prev_at
     AND o.created_at <= o.prev_at + interval '2 hours'
     AND public.geo_distance_m(o.lat, o.lng, o.prev_lat, o.prev_lng) > 50000
     AND (public.geo_distance_m(o.lat, o.lng, o.prev_lat, o.prev_lng) / 1000.0)
         / (extract(epoch FROM (o.created_at - o.prev_at)) / 3600.0) > 200
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_new := v_new + v_n;

  -- -----------------------------------------------------------------------
  -- 3c. outside_window — proof created before start_at - 30 min, or after the
  --     session end (end_at, else start_at + 6 h). One finding per proof.
  -- -----------------------------------------------------------------------
  INSERT INTO public.attendance_anomalies
    (kind, severity, user_id, session_id, details)
  SELECT 'outside_window', 2, p.user_id, p.session_id,
         jsonb_build_object(
           'fact_key', 'outside_window:' || p.id::text,
           'reason', 'proof created outside the session check-in window',
           'proof_id', p.id)
    FROM public.attendance_proofs p
    JOIN public.sessions s ON s.id = p.session_id
   WHERE p.session_id IS NOT NULL
     AND p.decision IN ('accept', 'review')
     AND s.start_at IS NOT NULL
     AND (
       p.created_at < s.start_at - interval '30 minutes'
       OR p.created_at > COALESCE(s.end_at, s.start_at + interval '6 hours')
     )
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_new := v_new + v_n;

  -- -----------------------------------------------------------------------
  -- 3d. repeated_rejects — >= 3 rejects for one user in the last 24 h. One
  --     finding per user per UTC day.
  -- -----------------------------------------------------------------------
  INSERT INTO public.attendance_anomalies
    (kind, severity, user_id, session_id, details)
  SELECT 'repeated_rejects', 2, r.user_id, NULL,
         jsonb_build_object(
           'fact_key', 'repeated_rejects:' || r.user_id::text || ':'
                       || to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD'),
           'reason', 'user has repeated rejected proofs in the last 24 hours',
           'reject_count', r.n)
    FROM (
      SELECT p.user_id, count(*) AS n
        FROM public.attendance_proofs p
       WHERE p.decision = 'reject'
         AND p.created_at > now() - interval '24 hours'
       GROUP BY p.user_id
      HAVING count(*) >= 3
    ) r
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_new := v_new + v_n;

  -- -----------------------------------------------------------------------
  -- 3e. Downgrade: while an anomaly is unresolved for a (user, session), no
  --     still-unresolved `accept` proof may stand. Flip it to `review` so a
  --     proof-only consumer (T054) cannot settle XP/attendance on it.
  -- -----------------------------------------------------------------------
  UPDATE public.attendance_proofs p
     SET decision = 'review',
         signals  = p.signals || jsonb_build_object('anomaly', true, 'downgraded', true)
   WHERE p.decision = 'accept'
     AND p.reviewed_at IS NULL
     AND EXISTS (
       SELECT 1
         FROM public.attendance_anomalies a
        WHERE a.resolved_at IS NULL
          AND a.user_id = p.user_id
          AND a.session_id = p.session_id
     );

  -- -----------------------------------------------------------------------
  -- 3f. Notify staff once per run that produced new findings. Deduped per
  --     minute so a burst of new facts is one operator ping, not many.
  -- -----------------------------------------------------------------------
  IF v_new > 0 THEN
    PERFORM public.enqueue_notification(
      ur.user_id,
      'security'::public.notification_category,
      'attendance_anomaly',
      'Attendance anomalies flagged',
      v_new::text || ' new attendance anomal'
        || CASE WHEN v_new = 1 THEN 'y needs review.' ELSE 'ies need review.' END,
      '/admin/attendance-anomalies',
      'attendance_anomaly:' || to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI'),
      6::smallint,
      NULL,
      jsonb_build_object('new_anomalies', v_new)
    )
    FROM public.user_roles ur
    WHERE ur.role IN ('admin', 'super_admin', 'moderator');
  END IF;

  RETURN v_new;
END;
$$;

COMMENT ON FUNCTION public.attendance_anomaly_sweep() IS
  'Scheduled attendance agent: flags shared-device, impossible-travel, '
  'outside-window and repeated-reject findings (idempotent via details.fact_key), '
  'downgrades unresolved accept proofs to review, and notifies staff. service_role only.';

REVOKE ALL ON FUNCTION public.attendance_anomaly_sweep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_anomaly_sweep() TO service_role;

-- ---------------------------------------------------------------------------
-- 4. RLS for the admin list — no anon read; authenticated reads are admin-only
--    (defensive re-assert of the T050 posture; clients still cannot write).
-- ---------------------------------------------------------------------------
ALTER TABLE public.attendance_anomalies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "attendance_anomalies admin read" ON public.attendance_anomalies;
CREATE POLICY "attendance_anomalies admin read" ON public.attendance_anomalies
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

REVOKE ALL ON public.attendance_anomalies FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.attendance_anomalies FROM authenticated;
GRANT SELECT ON public.attendance_anomalies TO authenticated;
GRANT ALL ON public.attendance_anomalies TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Schedule both jobs. Unschedule any same-named job first; guarded on
--    pg_cron being present so the file is safe where it is not.
-- ---------------------------------------------------------------------------
DO $$
DECLARE _jobid bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'attendance-anomaly-sweep';
    IF _jobid IS NOT NULL THEN
      PERFORM cron.unschedule(_jobid);
    END IF;
    PERFORM cron.schedule(
      'attendance-anomaly-sweep',
      '*/5 * * * *',
      $c$SELECT public.attendance_anomaly_sweep();$c$
    );

    SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'attendance-presence-purge';
    IF _jobid IS NOT NULL THEN
      PERFORM cron.unschedule(_jobid);
    END IF;
    PERFORM cron.schedule(
      'attendance-presence-purge',
      '30 18 * * *',
      $c$SELECT public.purge_attendance_presence();$c$
    );
  END IF;
END $$;

COMMIT;

-- ============================================================================
-- POST-APPLY VERIFICATION (each SHOULD hold):
--   anon SELECT on public.attendance_anomalies        -> permission denied
--   authenticated non-admin SELECT (RLS)              -> 0 rows
--   public.attendance_anomaly_sweep() by authenticated-> permission denied
--   second sweep after a finding                      -> 0 new rows (idempotent)
-- ============================================================================
