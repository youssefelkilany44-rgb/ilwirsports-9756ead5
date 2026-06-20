
-- Part 1: Organizer applications + verification fields on profiles

-- 1) Extend profiles with organizer + verification flags
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS can_organize boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS organizer_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2) Status enum
DO $$ BEGIN
  CREATE TYPE public.organizer_application_status AS ENUM ('pending','needs_info','approved','rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3) organizer_applications table
CREATE TABLE IF NOT EXISTS public.organizer_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sport text NOT NULL,
  city text NOT NULL,
  ig_handle text,
  whatsapp text NOT NULL,
  venues_text text NOT NULL,
  pitch_text text NOT NULL,
  status public.organizer_application_status NOT NULL DEFAULT 'pending',
  reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_note text,
  support_thread_id uuid REFERENCES public.dm_threads(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_organizer_apps_status_created
  ON public.organizer_applications (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_organizer_apps_user
  ON public.organizer_applications (user_id);
-- One pending/needs_info app per user
CREATE UNIQUE INDEX IF NOT EXISTS uniq_organizer_apps_open_per_user
  ON public.organizer_applications (user_id)
  WHERE status IN ('pending','needs_info');

-- 4) Grants
GRANT SELECT, INSERT, UPDATE ON public.organizer_applications TO authenticated;
GRANT ALL ON public.organizer_applications TO service_role;

-- 5) RLS
ALTER TABLE public.organizer_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Applicants can view own applications"
  ON public.organizer_applications FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Users can insert own application"
  ON public.organizer_applications FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Applicant can withdraw own open app, admin can update any"
  ON public.organizer_applications FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR (user_id = auth.uid() AND status IN ('pending','needs_info'))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR user_id = auth.uid()
  );
