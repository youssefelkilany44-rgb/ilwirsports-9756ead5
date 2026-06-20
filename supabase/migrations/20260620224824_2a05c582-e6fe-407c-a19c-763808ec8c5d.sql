
DO $$ BEGIN
  CREATE TYPE public.competition_review_status AS ENUM ('pending_review','approved','rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- LEAGUES
ALTER TABLE public.leagues
  ADD COLUMN IF NOT EXISTS organizer_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS review_status public.competition_review_status NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text;

CREATE INDEX IF NOT EXISTS idx_leagues_review_status_created
  ON public.leagues (review_status, created_at DESC);

-- TOURNAMENTS
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS organizer_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS review_status public.competition_review_status NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text;

CREATE INDEX IF NOT EXISTS idx_tournaments_review_status_created
  ON public.tournaments (review_status, created_at DESC);

-- LEAGUES RLS: review-aware SELECT + organizer_user_id update
DROP POLICY IF EXISTS "leagues readable by signed in" ON public.leagues;
DROP POLICY IF EXISTS "leagues public read approved" ON public.leagues;
DROP POLICY IF EXISTS "leagues organizer read own" ON public.leagues;
DROP POLICY IF EXISTS "leagues admin read all" ON public.leagues;
DROP POLICY IF EXISTS "leagues organizer_user update own" ON public.leagues;

CREATE POLICY "leagues public read approved"
  ON public.leagues FOR SELECT
  USING (review_status = 'approved' AND status <> 'draft'::league_status);

CREATE POLICY "leagues organizer read own"
  ON public.leagues FOR SELECT
  TO authenticated
  USING (organizer_user_id = auth.uid() OR organizer_id = auth.uid());

CREATE POLICY "leagues admin read all"
  ON public.leagues FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "leagues organizer_user update own"
  ON public.leagues FOR UPDATE
  TO authenticated
  USING (organizer_user_id = auth.uid())
  WITH CHECK (organizer_user_id = auth.uid());

-- TOURNAMENTS RLS
DROP POLICY IF EXISTS "tournaments read" ON public.tournaments;
DROP POLICY IF EXISTS "tournaments public read approved" ON public.tournaments;
DROP POLICY IF EXISTS "tournaments organizer read own" ON public.tournaments;
DROP POLICY IF EXISTS "tournaments admin read all" ON public.tournaments;
DROP POLICY IF EXISTS "tournaments organizer_user update own" ON public.tournaments;

CREATE POLICY "tournaments public read approved"
  ON public.tournaments FOR SELECT
  USING (review_status = 'approved' AND status <> 'draft'::tournament_status);

CREATE POLICY "tournaments organizer read own"
  ON public.tournaments FOR SELECT
  TO authenticated
  USING (organizer_user_id = auth.uid() OR created_by = auth.uid());

CREATE POLICY "tournaments admin read all"
  ON public.tournaments FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "tournaments organizer_user update own"
  ON public.tournaments FOR UPDATE
  TO authenticated
  USING (organizer_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (organizer_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));
