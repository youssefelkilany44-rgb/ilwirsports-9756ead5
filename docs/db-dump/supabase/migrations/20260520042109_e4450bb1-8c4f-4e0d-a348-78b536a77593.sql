
-- PWA install campaign settings (singleton row)
CREATE TABLE IF NOT EXISTS public.pwa_install_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  enabled boolean NOT NULL DEFAULT true,
  cooldown_days integer NOT NULL DEFAULT 7,
  min_sessions integer NOT NULL DEFAULT 2,
  title text NOT NULL DEFAULT 'Install ILWIR SPORTS',
  subtitle text NOT NULL DEFAULT 'Faster, full-screen, real app experience.',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.pwa_install_config (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.pwa_install_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pwa_install_config readable by all" ON public.pwa_install_config;
CREATE POLICY "pwa_install_config readable by all"
  ON public.pwa_install_config FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "pwa_install_config admins manage" ON public.pwa_install_config;
CREATE POLICY "pwa_install_config admins manage"
  ON public.pwa_install_config FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin','super_admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin','super_admin')
    )
  );

-- Lightweight install analytics
CREATE TABLE IF NOT EXISTS public.pwa_install_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  event text NOT NULL, -- shown | accepted | dismissed | maybe_later | never | installed
  platform text,        -- ios | android | desktop | other
  browser text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.pwa_install_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pwa_install_events insert any" ON public.pwa_install_events;
CREATE POLICY "pwa_install_events insert any"
  ON public.pwa_install_events FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "pwa_install_events admins read" ON public.pwa_install_events;
CREATE POLICY "pwa_install_events admins read"
  ON public.pwa_install_events FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin','super_admin')
    )
  );

CREATE INDEX IF NOT EXISTS pwa_install_events_event_idx ON public.pwa_install_events(event, created_at DESC);
