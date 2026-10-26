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

-- The only write path for a user's own marketing consent. Writes the CALLER's row only
-- (auth.uid()); there is no parameter that names another user. Opt out keeps opted_in_at
-- history; opt in clears unsubscribed_at so a re-consented user is eligible again.
CREATE OR REPLACE FUNCTION public.set_my_marketing_email_consent(p_opt_in boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '28000';
  END IF;
  IF p_opt_in IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.marketing_email_consent (user_id, opted_in, opted_in_at, unsubscribed_at, updated_at)
  VALUES (
    v_uid,
    p_opt_in,
    CASE WHEN p_opt_in THEN now() ELSE NULL END,
    CASE WHEN p_opt_in THEN NULL ELSE now() END,
    now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    opted_in = EXCLUDED.opted_in,
    opted_in_at = CASE WHEN EXCLUDED.opted_in THEN now() ELSE public.marketing_email_consent.opted_in_at END,
    unsubscribed_at = CASE WHEN EXCLUDED.opted_in THEN NULL ELSE now() END,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_marketing_email_consent(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_marketing_email_consent(boolean) TO authenticated;
