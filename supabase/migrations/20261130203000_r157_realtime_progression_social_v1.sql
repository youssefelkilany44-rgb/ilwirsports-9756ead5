-- R157: Add 10 progression, social, Deen & feature-flag tables to supabase_realtime publication.
-- Security invariant: ONLY adds a table if it exists AND has rowsecurity = true (RLS enabled).

SET lock_timeout = '3s';
SET statement_timeout = '30s';

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'xp_events',
    'user_achievements',
    'user_streaks',
    'prayer_logs',
    'weekly_plans',
    'plan_completions',
    'friendships',
    'session_mvp_awards',
    'leaderboard_entries',
    'feature_flags'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename = v_table
        AND rowsecurity = true
    ) AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END $$;
