
-- 1) Snapshot table
CREATE TABLE public.leaderboard_entries (
  board_type   text NOT NULL,
  period       text NOT NULL,
  scope_type   text NOT NULL,
  scope_value  text NOT NULL,
  user_id      uuid NOT NULL,
  score        numeric NOT NULL DEFAULT 0,
  rank         integer NOT NULL,
  prev_rank    integer,
  computed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board_type, period, scope_type, scope_value, user_id)
);

CREATE INDEX leaderboard_entries_lookup_idx
  ON public.leaderboard_entries (board_type, period, scope_type, scope_value, rank);
CREATE INDEX leaderboard_entries_user_idx
  ON public.leaderboard_entries (user_id);

GRANT SELECT ON public.leaderboard_entries TO authenticated;
GRANT ALL    ON public.leaderboard_entries TO service_role;

ALTER TABLE public.leaderboard_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "leaderboard read all authenticated"
  ON public.leaderboard_entries FOR SELECT
  TO authenticated
  USING (true);

-- 2) Refresh function — service-role / cron only
CREATE OR REPLACE FUNCTION public.refresh_leaderboards()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  -- Stash previous ranks so we can compute movement arrows
  CREATE TEMP TABLE _prev ON COMMIT DROP AS
    SELECT board_type, period, scope_type, scope_value, user_id, rank
    FROM public.leaderboard_entries;

  -- Wipe and recompute
  TRUNCATE public.leaderboard_entries;

  -- Helper CTE: eligible (public) users
  -- We inline this per insert for simplicity

  -- ============== XP BOARD ==============
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'xp', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC),
         v_now
  FROM (
    SELECT 'weekly'::text AS period, x.user_id, SUM(x.amount)::numeric AS score
      FROM public.xp_events x
      JOIN public.profiles p ON p.id = x.user_id AND p.is_public = true
     WHERE x.created_at >= date_trunc('week', v_now)
     GROUP BY x.user_id
     HAVING SUM(x.amount) > 0
    UNION ALL
    SELECT 'monthly', x.user_id, SUM(x.amount)::numeric
      FROM public.xp_events x
      JOIN public.profiles p ON p.id = x.user_id AND p.is_public = true
     WHERE x.created_at >= date_trunc('month', v_now)
     GROUP BY x.user_id
     HAVING SUM(x.amount) > 0
    UNION ALL
    SELECT 'all_time', x.user_id, SUM(x.amount)::numeric
      FROM public.xp_events x
      JOIN public.profiles p ON p.id = x.user_id AND p.is_public = true
     GROUP BY x.user_id
     HAVING SUM(x.amount) > 0
  ) src;

  -- ============== SESSIONS HOSTED ==============
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'sessions_hosted', period, 'global', 'all', host_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC),
         v_now
  FROM (
    SELECT 'weekly'::text AS period, s.host_id, COUNT(*)::numeric AS score
      FROM public.sessions s
      JOIN public.profiles p ON p.id = s.host_id AND p.is_public = true
     WHERE s.starts_at >= date_trunc('week', v_now)
     GROUP BY s.host_id
    UNION ALL
    SELECT 'monthly', s.host_id, COUNT(*)::numeric
      FROM public.sessions s
      JOIN public.profiles p ON p.id = s.host_id AND p.is_public = true
     WHERE s.starts_at >= date_trunc('month', v_now)
     GROUP BY s.host_id
    UNION ALL
    SELECT 'all_time', s.host_id, COUNT(*)::numeric
      FROM public.sessions s
      JOIN public.profiles p ON p.id = s.host_id AND p.is_public = true
     GROUP BY s.host_id
  ) src
  WHERE score > 0;

  -- ============== ATTENDANCE ==============
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'attendance', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC),
         v_now
  FROM (
    SELECT 'weekly'::text AS period, sp.user_id, COUNT(*)::numeric AS score
      FROM public.session_participants sp
      JOIN public.profiles p ON p.id = sp.user_id AND p.is_public = true
     WHERE sp.attended_at IS NOT NULL
       AND sp.attended_at >= date_trunc('week', v_now)
     GROUP BY sp.user_id
    UNION ALL
    SELECT 'monthly', sp.user_id, COUNT(*)::numeric
      FROM public.session_participants sp
      JOIN public.profiles p ON p.id = sp.user_id AND p.is_public = true
     WHERE sp.attended_at IS NOT NULL
       AND sp.attended_at >= date_trunc('month', v_now)
     GROUP BY sp.user_id
    UNION ALL
    SELECT 'all_time', sp.user_id, COUNT(*)::numeric
      FROM public.session_participants sp
      JOIN public.profiles p ON p.id = sp.user_id AND p.is_public = true
     WHERE sp.attended_at IS NOT NULL
     GROUP BY sp.user_id
  ) src
  WHERE score > 0;

  -- ============== MVP AWARDS ==============
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'mvp', period, 'global', 'all', user_id, score,
         RANK() OVER (PARTITION BY period ORDER BY score DESC),
         v_now
  FROM (
    SELECT 'weekly'::text AS period, m.user_id, COUNT(*)::numeric AS score
      FROM public.session_mvp_awards m
      JOIN public.profiles p ON p.id = m.user_id AND p.is_public = true
     WHERE m.created_at >= date_trunc('week', v_now)
     GROUP BY m.user_id
    UNION ALL
    SELECT 'monthly', m.user_id, COUNT(*)::numeric
      FROM public.session_mvp_awards m
      JOIN public.profiles p ON p.id = m.user_id AND p.is_public = true
     WHERE m.created_at >= date_trunc('month', v_now)
     GROUP BY m.user_id
    UNION ALL
    SELECT 'all_time', m.user_id, COUNT(*)::numeric
      FROM public.session_mvp_awards m
      JOIN public.profiles p ON p.id = m.user_id AND p.is_public = true
     GROUP BY m.user_id
  ) src
  WHERE score > 0;

  -- ============== STREAK (current standing only) ==============
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'streak', 'all_time', 'global', 'all', us.user_id, us.current_days::numeric,
         RANK() OVER (ORDER BY us.current_days DESC),
         v_now
  FROM public.user_streaks us
  JOIN public.profiles p ON p.id = us.user_id AND p.is_public = true
  WHERE us.current_days > 0;

  -- ============== CLUB (per-club member ranking by club_rankings.points) ==============
  INSERT INTO public.leaderboard_entries
    (board_type, period, scope_type, scope_value, user_id, score, rank, computed_at)
  SELECT 'club', 'all_time', 'club', cr.club_id::text, cr.user_id, cr.points::numeric,
         RANK() OVER (PARTITION BY cr.club_id ORDER BY cr.points DESC),
         v_now
  FROM public.club_rankings cr
  JOIN public.profiles p ON p.id = cr.user_id AND p.is_public = true
  WHERE cr.points > 0;

  -- ============== Restore prev_rank for movement arrows ==============
  UPDATE public.leaderboard_entries le
     SET prev_rank = pr.rank
    FROM _prev pr
   WHERE le.board_type  = pr.board_type
     AND le.period      = pr.period
     AND le.scope_type  = pr.scope_type
     AND le.scope_value = pr.scope_value
     AND le.user_id     = pr.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_leaderboards() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_leaderboards() TO service_role;
