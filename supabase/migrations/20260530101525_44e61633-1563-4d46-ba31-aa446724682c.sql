
-- 1. Topic subscriptions
CREATE TABLE IF NOT EXISTS public.fcm_topic_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  token text NOT NULL,
  topic text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (token, topic)
);
CREATE INDEX IF NOT EXISTS idx_fcm_topics_user  ON public.fcm_topic_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_fcm_topics_topic ON public.fcm_topic_subscriptions (topic);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.fcm_topic_subscriptions TO authenticated;
GRANT ALL ON public.fcm_topic_subscriptions TO service_role;

ALTER TABLE public.fcm_topic_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own topic subs"
  ON public.fcm_topic_subscriptions FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Users insert own topic subs"
  ON public.fcm_topic_subscriptions FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own topic subs"
  ON public.fcm_topic_subscriptions FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 2. Notification history (per-user delivery log)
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
CREATE INDEX IF NOT EXISTS idx_notif_hist_user_time
  ON public.notification_history (user_id, delivered_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_hist_campaign
  ON public.notification_history (campaign_id);

GRANT SELECT, UPDATE ON public.notification_history TO authenticated;
GRANT ALL ON public.notification_history TO service_role;

ALTER TABLE public.notification_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own notifications"
  ON public.notification_history FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Users mark own notifications read"
  ON public.notification_history FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. Optional category on campaigns (mapped to profiles_private.notif_<category>)
ALTER TABLE public.push_campaigns
  ADD COLUMN IF NOT EXISTS category text;
COMMENT ON COLUMN public.push_campaigns.category IS
  'Optional. When set, dispatcher only delivers to users with profiles_private.notif_<category> = true and notif_minimal_mode = false (or category is in the critical set).';
