-- Dominant foot for Sports Identity
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS dominant_foot text;

ALTER TABLE public.profiles_private
  DROP CONSTRAINT IF EXISTS profiles_private_dominant_foot_check;
ALTER TABLE public.profiles_private
  ADD CONSTRAINT profiles_private_dominant_foot_check
  CHECK (dominant_foot IS NULL OR dominant_foot IN ('left','right','both'));

-- Custom achievement history (user-curated trophies / awards / stats)
CREATE TABLE IF NOT EXISTS public.user_custom_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('trophy','award','stat')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  description text CHECK (description IS NULL OR length(description) <= 500),
  stat_value text CHECK (stat_value IS NULL OR length(stat_value) <= 60),
  achieved_at date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_custom_achievements_user_idx
  ON public.user_custom_achievements(user_id, achieved_at DESC);

ALTER TABLE public.user_custom_achievements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view their own custom achievements" ON public.user_custom_achievements;
CREATE POLICY "Users view their own custom achievements"
  ON public.user_custom_achievements FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert their own custom achievements" ON public.user_custom_achievements;
CREATE POLICY "Users insert their own custom achievements"
  ON public.user_custom_achievements FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update their own custom achievements" ON public.user_custom_achievements;
CREATE POLICY "Users update their own custom achievements"
  ON public.user_custom_achievements FOR UPDATE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete their own custom achievements" ON public.user_custom_achievements;
CREATE POLICY "Users delete their own custom achievements"
  ON public.user_custom_achievements FOR DELETE
  USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS user_custom_achievements_set_updated_at ON public.user_custom_achievements;
CREATE TRIGGER user_custom_achievements_set_updated_at
  BEFORE UPDATE ON public.user_custom_achievements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();