
CREATE TABLE IF NOT EXISTS public.feature_flags (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'coming_soon',
  title text,
  message text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;

CREATE POLICY "feature_flags read all"
  ON public.feature_flags FOR SELECT
  TO authenticated, anon
  USING (true);

CREATE POLICY "feature_flags admin write"
  ON public.feature_flags FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role));

CREATE OR REPLACE FUNCTION public.touch_feature_flags()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS feature_flags_touch ON public.feature_flags;
CREATE TRIGGER feature_flags_touch
  BEFORE UPDATE ON public.feature_flags
  FOR EACH ROW EXECUTE FUNCTION public.touch_feature_flags();

ALTER PUBLICATION supabase_realtime ADD TABLE public.feature_flags;
ALTER TABLE public.feature_flags REPLICA IDENTITY FULL;

INSERT INTO public.feature_flags (key, enabled, status, title, message) VALUES
  ('home', true, 'coming_soon', 'Home', 'Home is being polished. Check back soon.'),
  ('sessions', true, 'coming_soon', 'Sessions', 'Sessions are being prepared. Stay tuned.'),
  ('chats', true, 'coming_soon', 'Chats', 'Chats are getting an upgrade.'),
  ('clubs', true, 'coming_soon', 'Clubs', 'Clubs are being refined.'),
  ('store', true, 'coming_soon', 'Store', 'Our store is being curated.'),
  ('tournaments', true, 'coming_soon', 'Tournaments', 'Tournament joining is paused for tuning.')
ON CONFLICT (key) DO NOTHING;
