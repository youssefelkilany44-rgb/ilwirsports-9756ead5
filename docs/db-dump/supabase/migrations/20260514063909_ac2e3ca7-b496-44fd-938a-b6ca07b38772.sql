
CREATE TABLE IF NOT EXISTS public.admin_preview_prefs (
  user_id uuid PRIMARY KEY,
  preview_version_id uuid REFERENCES public.store_versions(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_preview_prefs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin preview prefs self"
  ON public.admin_preview_prefs
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.is_staff(auth.uid()))
  WITH CHECK (user_id = auth.uid() AND public.is_staff(auth.uid()));

CREATE INDEX IF NOT EXISTS analytics_events_name_created_idx
  ON public.analytics_events (name, created_at DESC);

CREATE INDEX IF NOT EXISTS analytics_events_props_version_idx
  ON public.analytics_events USING gin ((props));
