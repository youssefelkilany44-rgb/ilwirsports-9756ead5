ALTER TABLE public.sponsors
  ADD COLUMN IF NOT EXISTS show_on_play_page boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS play_page_order integer NOT NULL DEFAULT 99;

CREATE TABLE IF NOT EXISTS public.play_page_config (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.play_page_config TO anon, authenticated;
GRANT ALL ON public.play_page_config TO service_role;

ALTER TABLE public.play_page_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_play_page_config" ON public.play_page_config;
CREATE POLICY "public_read_play_page_config"
  ON public.play_page_config FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "admin_write_play_page_config" ON public.play_page_config;
CREATE POLICY "admin_write_play_page_config"
  ON public.play_page_config FOR ALL
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.play_page_config (key, value) VALUES
  ('ad_enabled', 'false'::jsonb),
  ('ad_script_id', '""'::jsonb),
  ('ad_position', '2'::jsonb)
ON CONFLICT (key) DO NOTHING;