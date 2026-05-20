
CREATE TABLE IF NOT EXISTS public.pwa_user_install (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  installed boolean NOT NULL DEFAULT false,
  installed_at timestamptz,
  platform text,
  browser text,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.pwa_user_install ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pwa_user_install owner read" ON public.pwa_user_install;
CREATE POLICY "pwa_user_install owner read"
  ON public.pwa_user_install FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "pwa_user_install owner upsert" ON public.pwa_user_install;
CREATE POLICY "pwa_user_install owner upsert"
  ON public.pwa_user_install FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "pwa_user_install owner update" ON public.pwa_user_install;
CREATE POLICY "pwa_user_install owner update"
  ON public.pwa_user_install FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "pwa_user_install admin read" ON public.pwa_user_install;
CREATE POLICY "pwa_user_install admin read"
  ON public.pwa_user_install FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin','super_admin')
    )
  );

CREATE INDEX IF NOT EXISTS pwa_user_install_installed_idx
  ON public.pwa_user_install(installed, installed_at DESC);
