ALTER TABLE public.user_sport_prefs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sport_prefs TO authenticated;
GRANT ALL ON public.user_sport_prefs TO service_role;

CREATE POLICY "Users can view own sport prefs"
  ON public.user_sport_prefs FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own sport prefs"
  ON public.user_sport_prefs FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own sport prefs"
  ON public.user_sport_prefs FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own sport prefs"
  ON public.user_sport_prefs FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);