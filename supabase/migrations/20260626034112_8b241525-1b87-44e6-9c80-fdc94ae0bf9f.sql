
-- 1) Per-game MVP
ALTER TABLE public.session_game_log
  ADD COLUMN IF NOT EXISTS mvp_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- 2) Finalized marker on match state
ALTER TABLE public.session_match_state
  ADD COLUMN IF NOT EXISTS finalized_at timestamptz DEFAULT NULL;

-- 3) Goal log
CREATE TABLE IF NOT EXISTS public.session_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  game_number int NOT NULL,
  game_log_id uuid REFERENCES public.session_game_log(id) ON DELETE CASCADE,
  side text NOT NULL CHECK (side IN ('left','right')),
  team_id uuid REFERENCES public.session_teams(id) ON DELETE SET NULL,
  scorer_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assist_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS session_goals_session_idx ON public.session_goals(session_id, game_number);
CREATE INDEX IF NOT EXISTS session_goals_scorer_idx ON public.session_goals(scorer_user_id);
CREATE INDEX IF NOT EXISTS session_goals_assist_idx ON public.session_goals(assist_user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_goals TO authenticated;
GRANT ALL ON public.session_goals TO service_role;

ALTER TABLE public.session_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "goals_control_write" ON public.session_goals;
CREATE POLICY "goals_control_write" ON public.session_goals
  FOR ALL TO authenticated
  USING (public.can_control_arena(session_id))
  WITH CHECK (public.can_control_arena(session_id));

DROP POLICY IF EXISTS "goals_participant_read" ON public.session_goals;
CREATE POLICY "goals_participant_read" ON public.session_goals
  FOR SELECT TO authenticated
  USING (public.is_session_participant(session_id));

-- Add to realtime publication (idempotent)
DO $$
BEGIN
  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.session_goals';
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

-- 4) Extend refresh_leaderboards() to compute Top Scorers + Top Assists,
--    same period/scope/rank pattern as the mvp board.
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

  -- XP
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

  -- SESSIONS HOSTED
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

  -- ATTENDANCE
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

  -- MVP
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

  -- GOALS (Top Scorers) — mirrors MVP exactly, source = session_goals.scorer_user_id
  WITH agg AS (
    SELECT 'weekly'::text AS period, g.scorer_user_id AS user_id, COUNT(*)::numeric AS score
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.scorer_user_id
     WHERE g.scorer_user_id IS NOT NULL AND g.created_at >= date_trunc('week', v_now)
     GROUP BY g.scorer_user_id
    UNION ALL
    SELECT 'monthly', g.scorer_user_id, COUNT(*)::numeric
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.scorer_user_id
     WHERE g.scorer_user_id IS NOT NULL AND g.created_at >= date_trunc('month', v_now)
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

  -- ASSISTS (Top Assists)
  WITH agg AS (
    SELECT 'weekly'::text AS period, g.assist_user_id AS user_id, COUNT(*)::numeric AS score
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.assist_user_id
     WHERE g.assist_user_id IS NOT NULL AND g.created_at >= date_trunc('week', v_now)
     GROUP BY g.assist_user_id
    UNION ALL
    SELECT 'monthly', g.assist_user_id, COUNT(*)::numeric
      FROM public.session_goals g JOIN _eligible e ON e.user_id = g.assist_user_id
     WHERE g.assist_user_id IS NOT NULL AND g.created_at >= date_trunc('month', v_now)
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

  -- STREAK
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'streak', 'all_time', 'global', 'all', us.user_id, us.current_days::numeric,
         RANK() OVER (ORDER BY us.current_days DESC), v_now
    FROM public.user_streaks us JOIN _eligible e ON e.user_id = us.user_id
   WHERE us.current_days > 0;

  -- CLUB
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
$$;
