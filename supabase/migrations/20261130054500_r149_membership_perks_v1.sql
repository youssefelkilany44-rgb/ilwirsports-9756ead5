-- R149: Schema support for ILWIR+ built perks:
--   1. host.spotlight7d -> sessions.spotlight_expires_at
--   2. host.proTools    -> host_session_templates (owner-scoped RLS)
--   3. voices.all       -> profiles_private.coach_voice_uri
SET lock_timeout = '3s';
SET statement_timeout = '30s';

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS spotlight_expires_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_sessions_spotlight_expires_at
  ON public.sessions (spotlight_expires_at DESC)
  WHERE spotlight_expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.host_session_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 120),
  sport text NOT NULL DEFAULT 'football',
  venue_name text,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_host_session_templates_user_id
  ON public.host_session_templates (user_id, updated_at DESC);

ALTER TABLE public.host_session_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS host_session_templates_owner_select ON public.host_session_templates;
CREATE POLICY host_session_templates_owner_select
  ON public.host_session_templates FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS host_session_templates_owner_insert ON public.host_session_templates;
CREATE POLICY host_session_templates_owner_insert
  ON public.host_session_templates FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS host_session_templates_owner_update ON public.host_session_templates;
CREATE POLICY host_session_templates_owner_update
  ON public.host_session_templates FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS host_session_templates_owner_delete ON public.host_session_templates;
CREATE POLICY host_session_templates_owner_delete
  ON public.host_session_templates FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.host_session_templates FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.host_session_templates TO authenticated, service_role;

ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS coach_voice_uri text;
