-- Branding assets: master icon + generated set + splash config
CREATE TABLE public.branding_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_hash text NOT NULL,
  master_icon_path text NOT NULL,
  generated_paths jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.branding_assets TO anon, authenticated;
GRANT ALL ON public.branding_assets TO service_role;
GRANT INSERT, UPDATE, DELETE ON public.branding_assets TO authenticated;
ALTER TABLE public.branding_assets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "branding readable by all" ON public.branding_assets FOR SELECT USING (true);
CREATE POLICY "branding writable by admins" ON public.branding_assets
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE UNIQUE INDEX branding_assets_one_active ON public.branding_assets (active) WHERE active = true;

-- Splash screen config (singleton)
CREATE TABLE public.splash_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  enabled boolean NOT NULL DEFAULT true,
  tagline text NOT NULL DEFAULT 'NO EGO. JUST ILWIR.',
  welcome_message text NOT NULL DEFAULT 'ILWIR SPORTS',
  background_color text NOT NULL DEFAULT '#0a0f0d',
  show_once_per_session boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.splash_config TO anon, authenticated;
GRANT ALL ON public.splash_config TO service_role;
GRANT UPDATE ON public.splash_config TO authenticated;
ALTER TABLE public.splash_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "splash readable by all" ON public.splash_config FOR SELECT USING (true);
CREATE POLICY "splash writable by admins" ON public.splash_config
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
INSERT INTO public.splash_config (id) VALUES (true) ON CONFLICT DO NOTHING;

-- Push subscriptions (per-device endpoints)
CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  platform text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users manage their push subs" ON public.push_subscriptions
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "admins read all push subs" ON public.push_subscriptions
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE INDEX push_subs_user_idx ON public.push_subscriptions (user_id);

-- Push campaigns
CREATE TABLE public.push_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  url text,
  icon_url text,
  audience jsonb NOT NULL DEFAULT '{"type":"all"}'::jsonb,
  scheduled_at timestamptz,
  sent_at timestamptz,
  sent_count integer NOT NULL DEFAULT 0,
  delivered_count integer NOT NULL DEFAULT 0,
  opened_count integer NOT NULL DEFAULT 0,
  clicked_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_campaigns TO authenticated;
GRANT ALL ON public.push_campaigns TO service_role;
ALTER TABLE public.push_campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage campaigns" ON public.push_campaigns
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Storage bucket for branding (public-readable for icons/manifest, admin-write)
INSERT INTO storage.buckets (id, name, public)
  VALUES ('branding', 'branding', true)
  ON CONFLICT (id) DO NOTHING;

CREATE POLICY "branding bucket public read"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'branding');

CREATE POLICY "branding bucket admin write"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));

CREATE POLICY "branding bucket admin update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));

CREATE POLICY "branding bucket admin delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'branding' AND public.has_role(auth.uid(), 'admin'));