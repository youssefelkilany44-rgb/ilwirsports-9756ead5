
-- Phase C: ILWIR Arena Mode (live timer + scoreboard)

CREATE TABLE IF NOT EXISTS public.session_match_state (
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','running','paused','ended')),
  duration_seconds int NOT NULL DEFAULT 420,
  started_at_ms bigint DEFAULT NULL,
  accumulated_paused_ms bigint NOT NULL DEFAULT 0,
  game_number int NOT NULL DEFAULT 1,
  left_team_id uuid REFERENCES public.session_teams(id) ON DELETE SET NULL,
  right_team_id uuid REFERENCES public.session_teams(id) ON DELETE SET NULL,
  left_label text NOT NULL DEFAULT 'Team A',
  right_label text NOT NULL DEFAULT 'Team B',
  left_color text NOT NULL DEFAULT '#10b981',
  right_color text NOT NULL DEFAULT '#f59e0b',
  left_score int NOT NULL DEFAULT 0,
  right_score int NOT NULL DEFAULT 0,
  theme text NOT NULL DEFAULT 'obsidian' CHECK (theme IN ('obsidian','gold','emerald')),
  buzzer text NOT NULL DEFAULT 'horn' CHECK (buzzer IN ('horn','whistle','chime')),
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.session_game_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  game_number int NOT NULL,
  left_team_id uuid REFERENCES public.session_teams(id) ON DELETE SET NULL,
  right_team_id uuid REFERENCES public.session_teams(id) ON DELETE SET NULL,
  left_label text NOT NULL,
  right_label text NOT NULL,
  left_score int NOT NULL,
  right_score int NOT NULL,
  winner_team_id uuid REFERENCES public.session_teams(id) ON DELETE SET NULL,
  winner_side text CHECK (winner_side IN ('left','right','draw')),
  ended_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS session_game_log_session_idx ON public.session_game_log(session_id, game_number);

CREATE TABLE IF NOT EXISTS public.session_scorekeepers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  granted_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, user_id)
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS arena_pro_trial_session_id uuid DEFAULT NULL;

CREATE OR REPLACE FUNCTION public.can_control_arena(p_session uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_session_host(p_session)
      OR EXISTS (SELECT 1 FROM public.session_scorekeepers WHERE session_id = p_session AND user_id = auth.uid());
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_match_state TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_game_log TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_scorekeepers TO authenticated;
GRANT ALL ON public.session_match_state TO service_role;
GRANT ALL ON public.session_game_log TO service_role;
GRANT ALL ON public.session_scorekeepers TO service_role;

ALTER TABLE public.session_match_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_game_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_scorekeepers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "arena_state_control" ON public.session_match_state
  FOR ALL TO authenticated
  USING (public.can_control_arena(session_id))
  WITH CHECK (public.can_control_arena(session_id));
CREATE POLICY "arena_state_read" ON public.session_match_state
  FOR SELECT TO authenticated
  USING (public.is_session_participant(session_id));

CREATE POLICY "arena_log_control" ON public.session_game_log
  FOR ALL TO authenticated
  USING (public.can_control_arena(session_id))
  WITH CHECK (public.can_control_arena(session_id));
CREATE POLICY "arena_log_read" ON public.session_game_log
  FOR SELECT TO authenticated
  USING (public.is_session_participant(session_id));

CREATE POLICY "arena_sk_host_write" ON public.session_scorekeepers
  FOR ALL TO authenticated
  USING (public.is_session_host(session_id))
  WITH CHECK (public.is_session_host(session_id));
CREATE POLICY "arena_sk_read" ON public.session_scorekeepers
  FOR SELECT TO authenticated
  USING (public.is_session_participant(session_id));

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.session_match_state;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.session_game_log;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.session_scorekeepers;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
