-- Spec 036 R190: bounded, auditable staff gifts and non-renewing trials.
-- Do not use HitPay or create payment intents. Active provider agreements
-- must be cancelled/verified with HitPay separately, never silently replaced.

CREATE OR REPLACE FUNCTION public.admin_grant_timed_membership(
  p_user_id uuid,
  p_tier public.membership_tier,
  p_kind text,
  p_unit text,
  p_quantity integer,
  p_request_id uuid,
  p_note text DEFAULT NULL
)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_existing public.memberships%ROWTYPE;
  v_now timestamptz := now();
  v_start timestamptz;
  v_end timestamptz;
  v_event text;
  v_rows integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_request_id IS NULL OR p_tier::text NOT IN ('plus','pro','elite')
     OR p_kind NOT IN ('gift','trial') OR p_unit NOT IN ('days','months')
     OR p_quantity IS NULL OR p_quantity < 1
     OR (p_unit = 'days' AND p_quantity > 366)
     OR (p_unit = 'months' AND p_quantity > 12)
     OR (p_kind = 'trial' AND (p_unit <> 'days' OR p_quantity > 30))
     OR length(coalesce(p_note,'')) > 500 THEN
    RAISE EXCEPTION 'INVALID_MEMBERSHIP_GRANT_PERIOD' USING ERRCODE = '22023';
  END IF;

  -- Serialize all staff grants for this account and consume an idempotency key.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'ilwir.admin_timed_grant:' || p_user_id::text,0
  ));
  v_event := 'admin_timed_grant:' || p_request_id::text;
  IF EXISTS (
    SELECT 1 FROM public.membership_billing_events e
    WHERE e.provider = 'manual'::public.membership_provider AND e.event_id = v_event
  ) THEN
    SELECT m.period_end INTO v_end FROM public.memberships m
    WHERE m.user_id = p_user_id AND m.tier = p_tier;
    RETURN v_end;
  END IF;

  -- A gift cannot cancel, replace, or coexist silently with a real (or
  -- sandbox) HitPay recurring agreement: it may still charge on its old rail.
  IF EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = p_user_id
      AND m.provider = 'hitpay'::public.membership_provider
      AND (
        m.recurring_billing_id IS NOT NULL
        OR (m.status::text IN ('active','past_due','cancelled')
          AND (m.period_end IS NULL OR m.period_end > v_now))
      )
  ) THEN
    RAISE EXCEPTION 'ACTIVE_PROVIDER_SUBSCRIPTION: cancel and verify the HitPay recurring agreement before gifting or trialling'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_existing FROM public.memberships m
  WHERE m.user_id = p_user_id AND m.tier = p_tier FOR UPDATE;

  IF p_kind = 'trial' THEN
    IF EXISTS (
      SELECT 1 FROM public.membership_billing_events e
      WHERE e.user_id = p_user_id AND e.event_type = 'admin_trial'
    ) OR (v_existing.id IS NOT NULL AND v_existing.status::text = 'active'
      AND (v_existing.period_end IS NULL OR v_existing.period_end > v_now)) THEN
      RAISE EXCEPTION 'TRIAL_NOT_ELIGIBLE: player already has active membership or used a staff trial'
        USING ERRCODE = 'P0001';
    END IF;
    v_start := v_now;
  ELSE
    -- Gifts extend an existing MANUAL membership rather than erase paid days.
    v_start := CASE
      WHEN v_existing.id IS NOT NULL AND v_existing.provider = 'manual'::public.membership_provider
        AND v_existing.status::text = 'active'
        AND v_existing.period_end > v_now
      THEN v_existing.period_end
      ELSE v_now END;
  END IF;
  v_end := v_start +
    CASE WHEN p_unit = 'days' THEN make_interval(days => p_quantity)
         ELSE make_interval(months => p_quantity) END;

  INSERT INTO public.membership_billing_events(
    provider,event_id,event_type,provider_ref,user_id,tier,payload
  ) VALUES (
    'manual'::public.membership_provider,v_event,
    CASE WHEN p_kind = 'trial' THEN 'admin_trial' ELSE 'admin_grant_duration' END,
    v_event,p_user_id,p_tier,
    jsonb_build_object('duration_unit',p_unit,'duration_count',p_quantity,
      'kind',p_kind,'granted_by',auth.uid(),'note',p_note,
      'starts_at',v_start,'expires_at',v_end,'payment_created',false)
  ) ON CONFLICT (provider,event_id) DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RETURN v_end;
  END IF;

  INSERT INTO public.memberships(
    user_id,tier,status,period_start,period_end,provider,provider_ref,
    recurring_billing_id,payment_mode,cancel_at_period_end,updated_at
  ) VALUES (
    p_user_id,p_tier,'active'::public.membership_status,
    CASE WHEN v_existing.id IS NULL OR v_existing.period_end <= v_now
      THEN v_now ELSE v_existing.period_start END,
    v_end,'manual'::public.membership_provider,v_event,
    NULL,NULL,false,v_now
  )
  ON CONFLICT(user_id,tier) DO UPDATE SET
    status = 'active'::public.membership_status,
    period_end = EXCLUDED.period_end,
    period_start = EXCLUDED.period_start,
    provider = 'manual'::public.membership_provider,
    provider_ref = EXCLUDED.provider_ref,
    recurring_billing_id = NULL,
    payment_mode = NULL,
    cancel_at_period_end = false,
    updated_at = v_now;

  RETURN v_end;
END
$function$;
REVOKE ALL ON FUNCTION public.admin_grant_timed_membership(
  uuid,public.membership_tier,text,text,integer,uuid,text
) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_grant_timed_membership(
  uuid,public.membership_tier,text,text,integer,uuid,text
) TO authenticated;
