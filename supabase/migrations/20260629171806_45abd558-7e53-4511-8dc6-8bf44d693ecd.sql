ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender text
    CHECK (gender IS NULL OR gender IN ('male','female'));

CREATE INDEX IF NOT EXISTS profiles_gender_idx ON public.profiles (gender) WHERE gender IS NOT NULL;