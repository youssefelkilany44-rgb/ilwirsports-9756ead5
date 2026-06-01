-- user_sport_prefs
CREATE TABLE public.user_sport_prefs (
  user_id uuid PRIMARY KEY,
  favorite_sport_ids uuid[] NOT NULL DEFAULT '{}',
  skill_level text NOT NULL DEFAULT 'any' CHECK (skill_level IN ('beginner','intermediate','advanced','any')),
  preferred_distance_km int NOT NULL DEFAULT 10 CHECK (preferred_distance_km BETWEEN 1 AND 200),
  preferred_time_bands text[] NOT NULL DEFAULT ARRAY['evening']::text[],
  barakah_mode boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_sport_prefs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sport prefs read own" ON public.user_sport_prefs
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR has_role(auth.uid(),'admin'));
CREATE POLICY "sport prefs upsert own" ON public.user_sport_prefs
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "sport prefs update own" ON public.user_sport_prefs
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER touch_user_sport_prefs BEFORE UPDATE ON public.user_sport_prefs
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- user_follows
CREATE TABLE public.user_follows (
  follower_id uuid NOT NULL,
  followed_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id <> followed_id)
);
CREATE INDEX user_follows_followed_idx ON public.user_follows(followed_id);
ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "follows read all" ON public.user_follows
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "follows insert own" ON public.user_follows
  FOR INSERT TO authenticated WITH CHECK (follower_id = auth.uid() AND NOT is_suspended(auth.uid()));
CREATE POLICY "follows delete own" ON public.user_follows
  FOR DELETE TO authenticated USING (follower_id = auth.uid());

-- session_views
CREATE TABLE public.session_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  session_id uuid NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX session_views_session_idx ON public.session_views(session_id, viewed_at DESC);
CREATE INDEX session_views_user_idx ON public.session_views(user_id, viewed_at DESC);
ALTER TABLE public.session_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY "views insert own" ON public.session_views
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "views read own" ON public.session_views
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR has_role(auth.uid(),'admin'));