-- Deep link test events (admin-only)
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

CREATE POLICY "admins read deep link test events"
  ON public.deep_link_test_events FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "admins insert deep link test events"
  ON public.deep_link_test_events FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role) AND admin_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_dlte_admin_time
  ON public.deep_link_test_events (admin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dlte_campaign
  ON public.deep_link_test_events (campaign_id);

-- push_campaigns additions for campaign center
ALTER TABLE public.push_campaigns
  ADD COLUMN IF NOT EXISTS deep_link_target jsonb,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_push_campaigns_scheduled
  ON public.push_campaigns (status, scheduled_at)
  WHERE status = 'scheduled';