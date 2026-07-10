
-- Part B: New notification preference categories on profiles_private
ALTER TABLE public.profiles_private
  ADD COLUMN IF NOT EXISTS notif_promos boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notif_orders boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_deen boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_host_updates boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_referrals boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notif_promos_optin_at timestamptz,
  ADD COLUMN IF NOT EXISTS notif_promos_optout_at timestamptz;

-- Part C: Extend notification_campaigns for store promo campaigns
ALTER TABLE public.notification_campaigns
  ADD COLUMN IF NOT EXISTS campaign_type text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS promo_code text,
  ADD COLUMN IF NOT EXISTS store_link text;

-- Trigger to timestamp opt-in/opt-out for consent audit (Part G privacy)
CREATE OR REPLACE FUNCTION public.tg_track_promos_consent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.notif_promos IS DISTINCT FROM NEW.notif_promos THEN
    IF NEW.notif_promos THEN
      NEW.notif_promos_optin_at := now();
    ELSE
      NEW.notif_promos_optout_at := now();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tg_track_promos_consent ON public.profiles_private;
CREATE TRIGGER tg_track_promos_consent
  BEFORE UPDATE ON public.profiles_private
  FOR EACH ROW EXECUTE FUNCTION public.tg_track_promos_consent();

-- Part F: Service Worker / FCM registration failures for admin monitoring
CREATE TABLE IF NOT EXISTS public.fcm_sw_failures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  platform text NOT NULL DEFAULT 'web',
  user_agent text,
  stage text NOT NULL,
  error_code text,
  error_message text,
  sw_state text,
  retry_count int NOT NULL DEFAULT 0,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT INSERT ON public.fcm_sw_failures TO authenticated, anon;
GRANT SELECT ON public.fcm_sw_failures TO authenticated;
GRANT ALL ON public.fcm_sw_failures TO service_role;

ALTER TABLE public.fcm_sw_failures ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can log their own SW failure"
  ON public.fcm_sw_failures FOR INSERT
  TO authenticated, anon
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

CREATE POLICY "Users read own SW failures"
  ON public.fcm_sw_failures FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Admins read all SW failures"
  ON public.fcm_sw_failures FOR SELECT
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE INDEX IF NOT EXISTS idx_fcm_sw_failures_created ON public.fcm_sw_failures(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fcm_sw_failures_stage ON public.fcm_sw_failures(stage);
CREATE INDEX IF NOT EXISTS idx_fcm_sw_failures_user ON public.fcm_sw_failures(user_id);
