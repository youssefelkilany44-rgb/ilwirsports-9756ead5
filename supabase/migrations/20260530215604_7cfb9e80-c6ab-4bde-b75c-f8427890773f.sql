-- branding_assets
CREATE TABLE IF NOT EXISTS public.branding_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_hash text NOT NULL,
  master_icon_path text NOT NULL,
  generated_paths jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.branding_assets TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.branding_assets TO authenticated;
GRANT ALL ON public.branding_assets TO service_role;
ALTER TABLE public.branding_assets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "branding readable by all" ON public.branding_assets;
CREATE POLICY "branding readable by all" ON public.branding_assets FOR SELECT USING (true);
DROP POLICY IF EXISTS "branding writable by admins" ON public.branding_assets;
CREATE POLICY "branding writable by admins" ON public.branding_assets
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE UNIQUE INDEX IF NOT EXISTS branding_assets_one_active ON public.branding_assets (active) WHERE active = true;

-- splash_config (singleton)
CREATE TABLE IF NOT EXISTS public.splash_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  enabled boolean NOT NULL DEFAULT true,
  tagline text NOT NULL DEFAULT 'NO EGO. JUST ILWIR.',
  welcome_message text NOT NULL DEFAULT 'ILWIR SPORTS',
  background_color text NOT NULL DEFAULT '#0a0f0d',
  show_once_per_session boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.splash_config TO anon, authenticated;
GRANT UPDATE ON public.splash_config TO authenticated;
GRANT ALL ON public.splash_config TO service_role;
ALTER TABLE public.splash_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "splash readable by all" ON public.splash_config;
CREATE POLICY "splash readable by all" ON public.splash_config FOR SELECT USING (true);
DROP POLICY IF EXISTS "splash writable by admins" ON public.splash_config;
CREATE POLICY "splash writable by admins" ON public.splash_config
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
INSERT INTO public.splash_config (id) VALUES (true) ON CONFLICT DO NOTHING;

-- push_subscriptions
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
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
DROP POLICY IF EXISTS "users manage their push subs" ON public.push_subscriptions;
CREATE POLICY "users manage their push subs" ON public.push_subscriptions
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "admins read all push subs" ON public.push_subscriptions;
CREATE POLICY "admins read all push subs" ON public.push_subscriptions
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE INDEX IF NOT EXISTS push_subs_user_idx ON public.push_subscriptions (user_id);

-- deep_link_test_events
CREATE TABLE IF NOT EXISTS public.deep_link_test_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL,
  campaign_id uuid REFERENCES public.push_campaigns(id) ON DELETE SET NULL,
  target_type text NOT NULL,
  target_id text,
  resolved_route text,
  event text NOT NULL,
  platform text,
  user_agent text,
  installed boolean,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.deep_link_test_events TO authenticated;
GRANT ALL ON public.deep_link_test_events TO service_role;
ALTER TABLE public.deep_link_test_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read deep link test events" ON public.deep_link_test_events;
CREATE POLICY "admins read deep link test events" ON public.deep_link_test_events
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "admins insert deep link test events" ON public.deep_link_test_events;
CREATE POLICY "admins insert deep link test events" ON public.deep_link_test_events
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND admin_id = auth.uid());
CREATE INDEX IF NOT EXISTS idx_dlte_admin_time ON public.deep_link_test_events (admin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dlte_campaign ON public.deep_link_test_events (campaign_id);

-- storage_cleanup_audit
CREATE TABLE IF NOT EXISTS public.storage_cleanup_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket text NOT NULL,
  path text NOT NULL,
  source_table text,
  reason text NOT NULL,
  candidate_at timestamptz NOT NULL DEFAULT now(),
  purge_after timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  deleted_at timestamptz,
  delete_error text,
  UNIQUE (bucket, path)
);
GRANT SELECT ON public.storage_cleanup_audit TO authenticated;
GRANT ALL ON public.storage_cleanup_audit TO service_role;
ALTER TABLE public.storage_cleanup_audit ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can view cleanup audit" ON public.storage_cleanup_audit;
CREATE POLICY "Admins can view cleanup audit" ON public.storage_cleanup_audit
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE INDEX IF NOT EXISTS storage_cleanup_audit_purge_idx
  ON public.storage_cleanup_audit (purge_after) WHERE deleted_at IS NULL;

-- storage_collect_orphans (venue_photos branch omitted; table not present)
CREATE OR REPLACE FUNCTION public.storage_collect_orphans()
RETURNS TABLE(bucket text, path text, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'storage'
AS $$
BEGIN
  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'avatars', o.name, 'profiles', 'user_deleted'
    FROM storage.objects o
   WHERE o.bucket_id = 'avatars'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.profiles p
        WHERE p.id::text = (storage.foldername(o.name))[1]
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'manual-payments', o.name, 'participant_payments', 'not_referenced'
    FROM storage.objects o
   WHERE o.bucket_id = 'manual-payments'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.participant_payments pp
        WHERE pp.proof_url LIKE '%' || o.name || '%'
           OR pp.proof_path = o.name
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'chat-media', o.name, 'session_chat_messages', 'not_referenced'
    FROM storage.objects o
   WHERE o.bucket_id = 'chat-media'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.session_chat_messages m
        WHERE m.media_url LIKE '%' || o.name || '%'
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'dm-media', o.name, 'dm_messages', 'not_referenced'
    FROM storage.objects o
   WHERE o.bucket_id = 'dm-media'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.dm_messages dm
        WHERE dm.media_url LIKE '%' || o.name || '%'
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'gallery-media', o.name, 'gallery_albums', 'album_deleted'
    FROM storage.objects o
   WHERE o.bucket_id = 'gallery-media'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.gallery_albums a
        WHERE a.id::text = (storage.foldername(o.name))[2]
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  RETURN QUERY
    SELECT a.bucket, a.path, a.reason
      FROM public.storage_cleanup_audit a
     WHERE a.deleted_at IS NULL AND a.candidate_at >= now() - interval '1 minute';
END $$;
REVOKE ALL ON FUNCTION public.storage_collect_orphans() FROM public;
GRANT EXECUTE ON FUNCTION public.storage_collect_orphans() TO service_role;

CREATE OR REPLACE FUNCTION public.storage_due_for_purge(_limit int DEFAULT 500)
RETURNS TABLE(id uuid, bucket text, path text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT a.id, a.bucket, a.path
    FROM public.storage_cleanup_audit a
   WHERE a.deleted_at IS NULL
     AND a.purge_after <= now()
   ORDER BY a.purge_after ASC
   LIMIT GREATEST(1, LEAST(_limit, 2000))
$$;
REVOKE ALL ON FUNCTION public.storage_due_for_purge(int) FROM public;
GRANT EXECUTE ON FUNCTION public.storage_due_for_purge(int) TO service_role;

CREATE OR REPLACE FUNCTION public.storage_mark_purged(_id uuid, _error text DEFAULT NULL)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$
  UPDATE public.storage_cleanup_audit
     SET deleted_at = CASE WHEN _error IS NULL THEN now() ELSE deleted_at END,
         delete_error = _error
   WHERE id = _id
$$;
REVOKE ALL ON FUNCTION public.storage_mark_purged(uuid, text) FROM public;
GRANT EXECUTE ON FUNCTION public.storage_mark_purged(uuid, text) TO service_role;