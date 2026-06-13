
CREATE OR REPLACE FUNCTION public.refresh_leaderboards()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  CREATE TEMP TABLE _prev ON COMMIT DROP AS
    SELECT board_type, period, scope_type, scope_value, user_id, rank
      FROM public.leaderboard_entries;

  TRUNCATE public.leaderboard_entries;

  -- Eligible users with derived scope (city + primary sport)
  CREATE TEMP TABLE _eligible ON COMMIT DROP AS
    SELECT p.id AS user_id,
           NULLIF(lower(trim(p.city)), '') AS city,
           (SELECT (sp.favorite_sport_ids)[1]::text
              FROM public.user_sport_prefs sp
             WHERE sp.user_id = p.id
             LIMIT 1) AS sport_id
      FROM public.profiles p
     WHERE p.is_public = true;
  CREATE INDEX ON _eligible(user_id);

  -- ============== XP BOARD ==============
  WITH agg AS (
    SELECT 'weekly'::text  AS period, x.user_id, SUM(x.amount)::numeric AS score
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
  -- global
  SELECT 'xp', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC), v_now
    FROM agg WHERE score > 0
  UNION ALL
  -- city
  SELECT 'xp', a.period, 'city', e.city, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.city ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.city IS NOT NULL
  UNION ALL
  -- sport
  SELECT 'xp', a.period, 'sport', e.sport_id, a.user_id, a.score,
         RANK() OVER (PARTITION BY a.period, e.sport_id ORDER BY a.score DESC), v_now
    FROM agg a JOIN _eligible e ON e.user_id = a.user_id
   WHERE a.score > 0 AND e.sport_id IS NOT NULL;

  -- ============== SESSIONS HOSTED ==============
  WITH agg AS (
    SELECT 'weekly'::text AS period, s.host_id AS user_id, COUNT(*)::numeric AS score
      FROM public.sessions s JOIN _eligible e ON e.user_id = s.host_id
     WHERE s.start_at >= date_trunc('week', v_now) GROUP BY s.host_id
    UNION ALL
    SELECT 'monthly', s.host_id, COUNT(*)::numeric
      FROM public.sessions s JOIN _eligible e ON e.user_id = s.host_id
     WHERE s.start_at >= date_trunc('month', v_now) GROUP BY s.host_id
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

  -- ============== ATTENDANCE ==============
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

  -- ============== MVP ==============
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

  -- ============== STREAK ==============
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'streak', 'all_time', 'global', 'all', us.user_id, us.current_days::numeric,
         RANK() OVER (ORDER BY us.current_days DESC), v_now
    FROM public.user_streaks us JOIN _eligible e ON e.user_id = us.user_id
   WHERE us.current_days > 0;

  -- ============== CLUB (per-club member ranking) ==============
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'club', 'all_time', 'club', cr.club_id::text, cr.user_id, cr.points::numeric,
         RANK() OVER (PARTITION BY cr.club_id ORDER BY cr.points DESC), v_now
    FROM public.club_rankings cr JOIN _eligible e ON e.user_id = cr.user_id
   WHERE cr.points > 0;

  -- Restore prev_rank
  UPDATE public.leaderboard_entries le
     SET prev_rank = pr.rank
    FROM _prev pr
   WHERE le.board_type = pr.board_type AND le.period = pr.period
     AND le.scope_type = pr.scope_type AND le.scope_value = pr.scope_value
     AND le.user_id = pr.user_id;
END;
$$;

-- Initial seed
SELECT public.refresh_leaderboards();
