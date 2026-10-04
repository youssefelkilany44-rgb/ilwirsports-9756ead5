-- Phase C hotfix 2026-10-05 — stop the 5-minute leaderboard refresh from
-- freezing reads (and server-rendered pages) behind an ACCESS EXCLUSIVE lock.
--
-- ROOT CAUSE (live evidence, 2026-10-04 12:45–13:05 UTC):
--   refresh_leaderboards() began with `TRUNCATE public.leaderboard_entries`.
--   TRUNCATE takes ACCESS EXCLUSIVE. While a long-lived reader held a share
--   lock (the platform schema-dump session that runs after every DDL, and a
--   burst of migrations at 12:49–12:58), TRUNCATE queued — and every new
--   SELECT on leaderboard_entries (home leaderboard card, top movers, ranks
--   API, OG images) queued BEHIND it. Runs took 83 s, 109 s, then hit the
--   120 s statement_timeout twice; the data API hit its 8 s authenticator
--   timeout and SSR loaders waiting on it never answered → ~100 cancelled
--   page requests. Normal runs take 0.1–0.3 s for ~55 rows.
--
-- FIX:
--   1. A run that cannot get the job lock immediately is skipped (the next
--      tick, 5 min later, refreshes) — runs never stack.
--   2. lock_timeout = 2s inside the function: if the table is busy, the run
--      fails FAST instead of becoming the head of a lock queue.
--   3. DELETE instead of TRUNCATE: ROW EXCLUSIVE does not block readers, so
--      readers see the old board until the refresh commits (MVCC).
--   4. refresh_venue_signals() zero-arg wrapper is ambiguous with the
--      defaulted (text) overload → the hourly cron failed every run
--      ("function is not unique"). Call the explicit overload.
--
-- Forward-only, idempotent. Body is otherwise identical to the live function.

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.refresh_leaderboards()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET lock_timeout TO '2s'
 SET statement_timeout TO '60s'
AS $function$
DECLARE
  v_now timestamptz := now();
BEGIN
  -- (1) never stack runs: skip if another refresh holds the job lock.
  IF NOT pg_try_advisory_xact_lock(hashtext('refresh_leaderboards')) THEN
    RETURN;
  END IF;

  CREATE TEMP TABLE _prev ON COMMIT DROP AS
    SELECT board_type, period, scope_type, scope_value, user_id, rank
      FROM public.leaderboard_entries;

  -- (3) DELETE, not TRUNCATE: readers are never blocked; they keep seeing the
  -- previous board until this transaction commits.
  DELETE FROM public.leaderboard_entries;

  CREATE TEMP TABLE _eligible ON COMMIT DROP AS
    SELECT p.id AS user_id,
           NULLIF(lower(trim(p.city)), '') AS city,
           (SELECT (sp.favorite_sport_ids)[1]::text
              FROM public.user_sport_prefs sp
             WHERE sp.user_id = p.id LIMIT 1) AS sport_id
      FROM public.profiles p
     WHERE p.is_public = true;
  CREATE INDEX ON _eligible(user_id);

  WITH agg AS (
    SELECT 'weekly'::text AS period, x.user_id, SUM(x.amount)::numeric AS score
      FROM public.xp_events x JOIN _eligible e ON e.user_id = x.user_id
     WHERE x.created_at >= date_trunc('week', v_now) GROUP BY x.user_id
    UNION ALL
    SELECT 'monthly', x.user_id, SUM(x.amount)::numeric
      FROM public.xp_events x JOIN _eligible e ON e.user_id = x.user_id
     WHERE x.created_at >= date_trunc('month', v_now) GROUP BY x.user_id
    UNION ALL
    SELECT 'all_time', x.user_id, SUM(x.amount)::numeric
      FROM public.xp_events x JOIN _eligible e ON e.user_id = x.user_id
     GROUP BY x.user_id
  )
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'xp', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC), v_now
    FROM agg WHERE score > 0
  UNION ALL
  SELECT 'xp', a.period, 'city', e.city, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.city ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.city IS NOT NULL
  UNION ALL
  SELECT 'xp', a.period, 'sport', e.sport_id, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.sport_id ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.sport_id IS NOT NULL;

  WITH agg AS (
    SELECT 'weekly'::text AS period, s.host_id AS user_id, COUNT(*)::numeric AS score
      FROM public.sessions s JOIN _eligible e ON e.user_id = s.host_id
     WHERE s.created_at >= date_trunc('week', v_now) GROUP BY s.host_id
    UNION ALL
    SELECT 'monthly', s.host_id, COUNT(*)::numeric
      FROM public.sessions s JOIN _eligible e ON e.user_id = s.host_id
     WHERE s.created_at >= date_trunc('month', v_now) GROUP BY s.host_id
    UNION ALL
    SELECT 'all_time', s.host_id, COUNT(*)::numeric
      FROM public.sessions s JOIN _eligible e ON e.user_id = s.host_id
     GROUP BY s.host_id
  )
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'sessions_hosted', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC), v_now
    FROM agg WHERE score > 0
  UNION ALL
  SELECT 'sessions_hosted', a.period, 'city', e.city, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.city ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.city IS NOT NULL
  UNION ALL
  SELECT 'sessions_hosted', a.period, 'sport', e.sport_id, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.sport_id ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.sport_id IS NOT NULL;

  WITH agg AS (
    SELECT 'weekly'::text AS period, sp.user_id, COUNT(*)::numeric AS score
      FROM public.session_participants sp JOIN _eligible e ON e.user_id = sp.user_id
     WHERE sp.attended_at IS NOT NULL AND sp.attended_at >= date_trunc('week', v_now)
     GROUP BY sp.user_id
    UNION ALL
    SELECT 'monthly', sp.user_id, COUNT(*)::numeric
      FROM public.session_participants sp JOIN _eligible e ON e.user_id = sp.user_id
     WHERE sp.attended_at IS NOT NULL AND sp.attended_at >= date_trunc('month', v_now)
     GROUP BY sp.user_id
    UNION ALL
    SELECT 'all_time', sp.user_id, COUNT(*)::numeric
      FROM public.session_participants sp JOIN _eligible e ON e.user_id = sp.user_id
     WHERE sp.attended_at IS NOT NULL GROUP BY sp.user_id
  )
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'attendance', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC), v_now
    FROM agg WHERE score > 0
  UNION ALL
  SELECT 'attendance', a.period, 'city', e.city, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.city ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.city IS NOT NULL
  UNION ALL
  SELECT 'attendance', a.period, 'sport', e.sport_id, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.sport_id ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.sport_id IS NOT NULL;

  WITH agg AS (
    SELECT 'weekly'::text AS period, m.user_id, COUNT(*)::numeric AS score
      FROM public.session_mvp_awards m JOIN _eligible e ON e.user_id = m.user_id
     WHERE m.created_at >= date_trunc('week', v_now) GROUP BY m.user_id
    UNION ALL
    SELECT 'monthly', m.user_id, COUNT(*)::numeric
      FROM public.session_mvp_awards m JOIN _eligible e ON e.user_id = m.user_id
     WHERE m.created_at >= date_trunc('month', v_now) GROUP BY m.user_id
    UNION ALL
    SELECT 'all_time', m.user_id, COUNT(*)::numeric
      FROM public.session_mvp_awards m JOIN _eligible e ON e.user_id = m.user_id
     GROUP BY m.user_id
  )
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'mvp', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC), v_now
    FROM agg WHERE score > 0
  UNION ALL
  SELECT 'mvp', a.period, 'city', e.city, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.city ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.city IS NOT NULL
  UNION ALL
  SELECT 'mvp', a.period, 'sport', e.sport_id, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.sport_id ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.sport_id IS NOT NULL;

  WITH agg AS (
    SELECT 'weekly'::text AS period, g.scorer_user_id AS user_id, COUNT(*)::numeric AS score
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.scorer_user_id
     WHERE g.scorer_user_id IS NOT NULL
       AND g.created_at >= date_trunc('week', v_now)
     GROUP BY g.scorer_user_id
    UNION ALL
    SELECT 'monthly', g.scorer_user_id, COUNT(*)::numeric
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.scorer_user_id
     WHERE g.scorer_user_id IS NOT NULL
       AND g.created_at >= date_trunc('month', v_now)
     GROUP BY g.scorer_user_id
    UNION ALL
    SELECT 'all_time', g.scorer_user_id, COUNT(*)::numeric
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.scorer_user_id
     WHERE g.scorer_user_id IS NOT NULL
     GROUP BY g.scorer_user_id
  )
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'goals', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC), v_now
    FROM agg WHERE score > 0
  UNION ALL
  SELECT 'goals', a.period, 'city', e.city, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.city ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.city IS NOT NULL
  UNION ALL
  SELECT 'goals', a.period, 'sport', e.sport_id, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.sport_id ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.sport_id IS NOT NULL;

  WITH agg AS (
    SELECT 'weekly'::text AS period, g.assist_user_id AS user_id, COUNT(*)::numeric AS score
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.assist_user_id
     WHERE g.assist_user_id IS NOT NULL
       AND g.created_at >= date_trunc('week', v_now)
     GROUP BY g.assist_user_id
    UNION ALL
    SELECT 'monthly', g.assist_user_id, COUNT(*)::numeric
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.assist_user_id
     WHERE g.assist_user_id IS NOT NULL
       AND g.created_at >= date_trunc('month', v_now)
     GROUP BY g.assist_user_id
    UNION ALL
    SELECT 'all_time', g.assist_user_id, COUNT(*)::numeric
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.assist_user_id
     WHERE g.assist_user_id IS NOT NULL
     GROUP BY g.assist_user_id
  )
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'assists', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC), v_now
    FROM agg WHERE score > 0
  UNION ALL
  SELECT 'assists', a.period, 'city', e.city, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.city ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.city IS NOT NULL
  UNION ALL
  SELECT 'assists', a.period, 'sport', e.sport_id, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.sport_id ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.sport_id IS NOT NULL;

  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'streak', 'all_time', 'global', 'all', us.user_id, us.current_days::numeric,
         RANK() OVER (ORDER BY us.current_days DESC), v_now
    FROM public.user_streaks us JOIN _eligible e ON e.user_id = us.user_id
   WHERE us.current_days > 0;

  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'club', 'all_time', 'club', cr.club_id::text, cr.user_id, cr.points::numeric,
         RANK() OVER (PARTITION BY cr.club_id ORDER BY cr.points DESC), v_now
    FROM public.club_rankings cr JOIN _eligible e ON e.user_id = cr.user_id
   WHERE cr.points > 0;

  UPDATE public.leaderboard_entries le
     SET prev_rank = pr.rank
    FROM _prev pr
   WHERE le.board_type = pr.board_type AND le.period = pr.period
     AND le.scope_type = pr.scope_type AND le.scope_value = pr.scope_value
     AND le.user_id = pr.user_id;
END;
$function$;

-- (4) Unambiguous venue-signals cron (the zero-arg call matched two overloads).
DO $c$
DECLARE _jobid bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO _jobid FROM cron.job WHERE jobname = 'refresh-venue-signals-hourly';
    IF _jobid IS NOT NULL THEN
      PERFORM cron.alter_job(_jobid, command := $$ SELECT public.refresh_venue_signals('cron'::text); $$);
    END IF;
  END IF;
END $c$;

COMMIT;
