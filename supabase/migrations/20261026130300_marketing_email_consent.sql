SET lock_timeout = '8s';

-- Marketing email consent is a separate, explicit opt-in. Absence of a row means NO consent.
CREATE TABLE IF NOT EXISTS public.marketing_email_consent (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  opted_in boolean NOT NULL DEFAULT false,
  opted_in_at timestamptz NULL,
  unsubscribed_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.marketing_email_consent ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS marketing_email_consent_select_own ON public.marketing_email_consent;
CREATE POLICY marketing_email_consent_select_own
  ON public.marketing_email_consent
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON public.marketing_email_consent FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.marketing_email_consent TO authenticated;
GRANT ALL ON public.marketing_email_consent TO service_role;

-- Campaign delivery rows for marketing email. Kept apart from transactional email_send_log.
CREATE TABLE IF NOT EXISTS public.marketing_email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('queued', 'sent', 'failed', 'suppressed')),
  provider_message_id text NULL,
  error_code text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS marketing_email_deliveries_campaign_status_idx
  ON public.marketing_email_deliveries (campaign_id, status);

ALTER TABLE public.marketing_email_deliveries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.marketing_email_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.marketing_email_deliveries TO service_role;
