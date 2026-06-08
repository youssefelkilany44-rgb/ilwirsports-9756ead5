DROP POLICY IF EXISTS "sport prefs read own" ON public.user_sport_prefs;
DROP POLICY IF EXISTS "sport prefs upsert own" ON public.user_sport_prefs;
DROP POLICY IF EXISTS "sport prefs update own" ON public.user_sport_prefs;
DROP POLICY IF EXISTS "sport prefs delete own" ON public.user_sport_prefs;

CREATE POLICY "sport prefs read own"
  ON public.user_sport_prefs FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "sport prefs upsert own"
  ON public.user_sport_prefs FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "sport prefs update own"
  ON public.user_sport_prefs FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "sport prefs delete own"
  ON public.user_sport_prefs FOR DELETE TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sport_prefs TO authenticated;
GRANT ALL ON public.user_sport_prefs TO service_role;