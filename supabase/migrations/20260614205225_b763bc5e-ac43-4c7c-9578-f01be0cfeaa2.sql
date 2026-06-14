
-- 1) Plan id columns on tier catalog
ALTER TABLE public.membership_tiers
  ADD COLUMN IF NOT EXISTS hitpay_plan_monthly_id text,
  ADD COLUMN IF NOT EXISTS hitpay_plan_yearly_id  text;

-- 2) Billing intents (pre-webhook handoff)
CREATE TABLE IF NOT EXISTS public.membership_billing_intents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tier          public.membership_tier NOT NULL,
  cycle         text NOT NULL CHECK (cycle IN ('monthly','yearly')),
  provider      public.membership_provider NOT NULL DEFAULT 'hitpay',
  provider_ref  text,
  amount_cents  integer NOT NULL DEFAULT 0,
  currency      text NOT NULL DEFAULT 'MYR',
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','completed','failed','cancelled')),
  checkout_url  text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS membership_billing_intents_user_idx
  ON public.membership_billing_intents (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS membership_billing_intents_provider_ref_uq
  ON public.membership_billing_intents (provider, provider_ref)
  WHERE provider_ref IS NOT NULL;

GRANT SELECT ON public.membership_billing_intents TO authenticated;
GRANT ALL    ON public.membership_billing_intents TO service_role;

ALTER TABLE public.membership_billing_intents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "intents own read"
  ON public.membership_billing_intents
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "intents admin write"
  ON public.membership_billing_intents
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER membership_billing_intents_touch
  BEFORE UPDATE ON public.membership_billing_intents
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 3) Webhook event log (idempotency)
CREATE TABLE IF NOT EXISTS public.membership_billing_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider      public.membership_provider NOT NULL DEFAULT 'hitpay',
  event_id      text NOT NULL,
  event_type    text,
  provider_ref  text,
  user_id       uuid,
  payload       jsonb,
  processed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS membership_billing_events_event_uq
  ON public.membership_billing_events (provider, event_id);

GRANT ALL ON public.membership_billing_events TO service_role;
ALTER TABLE public.membership_billing_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "events admin read"
  ON public.membership_billing_events
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

-- 4) Idempotent webhook application
CREATE OR REPLACE FUNCTION public.apply_membership_event(
  _event_id     text,
  _event_type   text,
  _user_id      uuid,
  _tier         public.membership_tier,
  _cycle        text,
  _status       public.membership_status,
  _provider     public.membership_provider,
  _provider_ref text,
  _payload      jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _existing public.memberships%ROWTYPE;
  _now timestamptz := now();
  _period_end timestamptz;
BEGIN
  -- Idempotency: insert event row; if already processed return early
  BEGIN
    INSERT INTO public.membership_billing_events
      (provider, event_id, event_type, provider_ref, user_id, payload)
    VALUES
      (_provider, _event_id, _event_type, _provider_ref, _user_id, _payload);
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true);
  END;

  IF _user_id IS NULL OR _tier IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'skipped', true);
  END IF;

  SELECT * INTO _existing
  FROM public.memberships
  WHERE user_id = _user_id AND tier = _tier
  FOR UPDATE;

  IF _status = 'active' THEN
    -- new or renewal: extend period_end from greater(now, current period_end)
    _period_end := COALESCE(
      GREATEST(_existing.period_end, _now),
      _now
    ) + CASE WHEN _cycle = 'yearly' THEN interval '1 year' ELSE interval '1 month' END;

    INSERT INTO public.memberships
      (user_id, tier, status, period_start, period_end, provider, provider_ref)
    VALUES
      (_user_id, _tier, 'active', COALESCE(_existing.period_start, _now),
       _period_end, _provider, _provider_ref)
    ON CONFLICT (user_id, tier) DO UPDATE
      SET status = 'active',
          period_end = EXCLUDED.period_end,
          provider = EXCLUDED.provider,
          provider_ref = EXCLUDED.provider_ref,
          updated_at = _now;
  ELSIF _status IN ('past_due','cancelled') THEN
    -- Never delete; keep period_end as grace boundary
    UPDATE public.memberships
       SET status = _status,
           updated_at = _now
     WHERE user_id = _user_id AND tier = _tier;
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.apply_membership_event(text,text,uuid,public.membership_tier,text,public.membership_status,public.membership_provider,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_membership_event(text,text,uuid,public.membership_tier,text,public.membership_status,public.membership_provider,text,jsonb) TO service_role;

-- 5) Grace sweep: downgrade expired past_due/cancelled to expired (effective 'free')
CREATE OR REPLACE FUNCTION public.process_membership_grace()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _n int;
BEGIN
  UPDATE public.memberships
     SET status = 'expired',
         updated_at = now()
   WHERE status IN ('past_due','cancelled')
     AND period_end IS NOT NULL
     AND period_end < now();
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_membership_grace() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_membership_grace() TO service_role;
