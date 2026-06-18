
-- 1. flex_match_attendance helper table
CREATE TABLE public.flex_match_attendance (
  match_id uuid NOT NULL REFERENCES public.flex_matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attended_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, user_id)
);
GRANT SELECT, INSERT, DELETE ON public.flex_match_attendance TO authenticated;
GRANT ALL ON public.flex_match_attendance TO service_role;
ALTER TABLE public.flex_match_attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flex_match_attendance readable by signed in"
  ON public.flex_match_attendance FOR SELECT TO authenticated USING (true);

CREATE POLICY "flex_match_attendance self or organizer insert"
  ON public.flex_match_attendance FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.flex_matches m
      JOIN public.league_seasons s ON s.id = m.season_id
      JOIN public.leagues l ON l.id = s.league_id
      WHERE m.id = flex_match_attendance.match_id
        AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role))
    )
  );

CREATE POLICY "flex_match_attendance organizer delete"
  ON public.flex_match_attendance FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.flex_matches m
      JOIN public.league_seasons s ON s.id = m.season_id
      JOIN public.leagues l ON l.id = s.league_id
      WHERE m.id = flex_match_attendance.match_id
        AND (l.organizer_id = auth.uid() OR public.has_role(auth.uid(),'admin'::app_role))
    )
  );

-- 2. Counter-submission columns on flex_match_results
ALTER TABLE public.flex_match_results
  ADD COLUMN IF NOT EXISTS counter_sets jsonb,
  ADD COLUMN IF NOT EXISTS counter_winner_side text CHECK (counter_winner_side IN ('a','b'));

-- 3. tournaments.league_season_id (additive optional link)
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS league_season_id uuid REFERENCES public.league_seasons(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_tournaments_league_season ON public.tournaments(league_season_id);
