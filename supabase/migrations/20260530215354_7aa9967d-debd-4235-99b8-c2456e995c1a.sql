-- Restore missing tables/functions referenced by server functions.
-- All guarded with IF NOT EXISTS so it's safe if some already exist.

-- push_campaigns
CREATE TABLE IF NOT EXISTS public.push_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  url text,
  icon_url text,
  image_url text,
  audience jsonb NOT NULL DEFAULT '{"type":"all"}'::jsonb,
  category text,
  deep_link_target text,
  is_test boolean NOT NULL DEFAULT false,
  scheduled_at timestamptz,
  sent_at timestamptz,
  cancelled_at timestamptz,
  sent_count integer NOT NULL DEFAULT 0,
  delivered_count integer NOT NULL DEFAULT 0,
  opened_count integer NOT NULL DEFAULT 0,
  clicked_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  error text,
  status text NOT NULL DEFAULT 'draft',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_campaigns TO authenticated;
GRANT ALL ON public.push_campaigns TO service_role;
ALTER TABLE public.push_campaigns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins manage campaigns" ON public.push_campaigns;
CREATE POLICY "admins manage campaigns" ON public.push_campaigns
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- fcm_tokens
CREATE TABLE IF NOT EXISTS public.fcm_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  token text NOT NULL UNIQUE,
  platform text NOT NULL DEFAULT 'web',
  user_agent text,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fcm_tokens_user ON public.fcm_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_fcm_tokens_platform ON public.fcm_tokens(platform);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fcm_tokens TO authenticated;
GRANT ALL ON public.fcm_tokens TO service_role;
ALTER TABLE public.fcm_tokens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own tokens" ON public.fcm_tokens;
CREATE POLICY "Users can view their own tokens" ON public.fcm_tokens
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Users can insert their own tokens" ON public.fcm_tokens;
CREATE POLICY "Users can insert their own tokens" ON public.fcm_tokens
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update their own tokens" ON public.fcm_tokens;
CREATE POLICY "Users can update their own tokens" ON public.fcm_tokens
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete their own tokens" ON public.fcm_tokens;
CREATE POLICY "Users can delete their own tokens" ON public.fcm_tokens
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- fcm_topic_subscriptions
CREATE TABLE IF NOT EXISTS public.fcm_topic_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  token text NOT NULL,
  topic text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (token, topic)
);
CREATE INDEX IF NOT EXISTS idx_fcm_topics_user ON public.fcm_topic_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_fcm_topics_topic ON public.fcm_topic_subscriptions (topic);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fcm_topic_subscriptions TO authenticated;
GRANT ALL ON public.fcm_topic_subscriptions TO service_role;
ALTER TABLE public.fcm_topic_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users view own topic subs" ON public.fcm_topic_subscriptions;
CREATE POLICY "Users view own topic subs" ON public.fcm_topic_subscriptions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Users insert own topic subs" ON public.fcm_topic_subscriptions;
CREATE POLICY "Users insert own topic subs" ON public.fcm_topic_subscriptions
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users delete own topic subs" ON public.fcm_topic_subscriptions;
CREATE POLICY "Users delete own topic subs" ON public.fcm_topic_subscriptions
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- notification_history
CREATE TABLE IF NOT EXISTS public.notification_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  campaign_id uuid,
  title text NOT NULL,
  body text NOT NULL,
  url text,
  image_url text,
  icon_url text,
  category text,
  status text NOT NULL DEFAULT 'delivered',
  delivered_at timestamptz NOT NULL DEFAULT now(),
  opened_at timestamptz,
  clicked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notif_hist_user_time ON public.notification_history (user_id, delivered_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_hist_campaign ON public.notification_history (campaign_id);
GRANT SELECT, UPDATE ON public.notification_history TO authenticated;
GRANT ALL ON public.notification_history TO service_role;
ALTER TABLE public.notification_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users view own notifications" ON public.notification_history;
CREATE POLICY "Users view own notifications" ON public.notification_history
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Users mark own notifications read" ON public.notification_history;
CREATE POLICY "Users mark own notifications read" ON public.notification_history
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- admin_audit_log
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  actor_email text,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_log_created_at_idx ON public.admin_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_actor_idx ON public.admin_audit_log (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_resource_idx ON public.admin_audit_log (resource_type, resource_id, created_at DESC);
GRANT SELECT ON public.admin_audit_log TO authenticated;
GRANT ALL ON public.admin_audit_log TO service_role;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can read admin audit log" ON public.admin_audit_log;
CREATE POLICY "Admins can read admin audit log" ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- auth_event_log
CREATE TABLE IF NOT EXISTS public.auth_event_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event text NOT NULL,
  email text,
  error_code text,
  error_message text,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_event_log_created_at_idx ON public.auth_event_log (created_at DESC);
CREATE INDEX IF NOT EXISTS auth_event_log_event_idx ON public.auth_event_log (event);
CREATE INDEX IF NOT EXISTS auth_event_log_email_idx ON public.auth_event_log (email);
GRANT SELECT, INSERT ON public.auth_event_log TO authenticated;
GRANT ALL ON public.auth_event_log TO service_role;
ALTER TABLE public.auth_event_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can read auth event log" ON public.auth_event_log;
CREATE POLICY "Admins can read auth event log" ON public.auth_event_log
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- diagnostics_table_grants function
CREATE OR REPLACE FUNCTION public.diagnostics_table_grants(table_names text[])
RETURNS TABLE(table_name text, grantee text, privilege_type text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT g.table_name::text, g.grantee::text, g.privilege_type::text
  FROM information_schema.role_table_grants g
  WHERE g.table_schema = 'public'
    AND g.table_name = ANY(table_names)
    AND g.grantee IN ('anon', 'authenticated', 'service_role');
$$;
REVOKE ALL ON FUNCTION public.diagnostics_table_grants(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.diagnostics_table_grants(text[]) TO authenticated, service_role;