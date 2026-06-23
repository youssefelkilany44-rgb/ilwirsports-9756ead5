CREATE TABLE IF NOT EXISTS public.tournament_celebrations (
  tournament_id uuid PRIMARY KEY REFERENCES public.tournaments(id) ON DELETE CASCADE,
  winner_user_id uuid NOT NULL,
  fired_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tournament_celebrations_winner_idx
  ON public.tournament_celebrations (winner_user_id, fired_at DESC);

GRANT SELECT ON public.tournament_celebrations TO authenticated;
GRANT ALL ON public.tournament_celebrations TO service_role;

ALTER TABLE public.tournament_celebrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "winners read their own celebration"
  ON public.tournament_celebrations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = winner_user_id);
