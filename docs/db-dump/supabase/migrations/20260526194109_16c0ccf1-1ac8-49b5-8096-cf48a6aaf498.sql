ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS city text;

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS city text;

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS city text;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS bio_public text;

CREATE INDEX IF NOT EXISTS clubs_public_city_sport_idx
  ON public.clubs (is_public, city, sport_id) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS tournaments_public_city_idx
  ON public.tournaments (is_public, city) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS sessions_public_city_idx
  ON public.sessions (visibility, city, sport_id) WHERE visibility = 'public';
CREATE INDEX IF NOT EXISTS profiles_public_city_idx
  ON public.profiles (is_public, city) WHERE is_public = true;

GRANT SELECT ON public.clubs TO anon;
GRANT SELECT ON public.tournaments TO anon;
GRANT SELECT ON public.sessions TO anon;
GRANT SELECT ON public.profiles TO anon;
GRANT SELECT ON public.sports TO anon;

DROP POLICY IF EXISTS "clubs public read when listed" ON public.clubs;
CREATE POLICY "clubs public read when listed"
  ON public.clubs FOR SELECT TO anon
  USING (is_public = true);

DROP POLICY IF EXISTS "tournaments public read when listed" ON public.tournaments;
CREATE POLICY "tournaments public read when listed"
  ON public.tournaments FOR SELECT TO anon
  USING (is_public = true);

DROP POLICY IF EXISTS "sessions public read when public" ON public.sessions;
CREATE POLICY "sessions public read when public"
  ON public.sessions FOR SELECT TO anon
  USING (visibility = 'public');

DROP POLICY IF EXISTS "profiles public read when listed" ON public.profiles;
CREATE POLICY "profiles public read when listed"
  ON public.profiles FOR SELECT TO anon
  USING (is_public = true);

DROP POLICY IF EXISTS "sports public read" ON public.sports;
CREATE POLICY "sports public read"
  ON public.sports FOR SELECT TO anon
  USING (true);