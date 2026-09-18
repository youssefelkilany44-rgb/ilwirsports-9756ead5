-- =============================================================================
-- 20260918120000_membership_event_ordering.sql — provider-time ordering for
-- membership webhook application (P1).
-- =============================================================================
--
-- PROBLEM
--   apply_membership_event accepted (_event_id, _event_type, …) with NO
--   provider event timestamp. For past_due/cancelled it wrote the status
--   unconditionally, so an old delayed cancel/past_due could overwrite a
--   newer active event (out-of-order delivery, webhook retries).
--
-- EVIDENCE (HitPay official docs, recurring-billing guide 2026-03-31)
--   Charge payloads carry created_at / updated_at / closed_at (ISO 8601 with
--   offset, e.g. 2026-02-13T11:31:54+08:00); subscription lifecycle arrives
--   as recurring_billing.subscription_updated with its own updated_at.
--   The app persists full raw payloads in webhook_events.payload, so a
--   missing timestamp is observable per event — never assumed.
--
-- DESIGN (provable ordering with a null-safe fallback)
--   * membership_billing_events gains nullable provider_time (evidence).
--   * apply_membership_event gains optional _provider_time (DEFAULT NULL —
--     all existing 9-arg callers keep working; old signature dropped first
--     so no overload ambiguity).
--   * Rule: a non-active transition applies UNLESS a strictly newer APPLIED
--     active event with provider time exists for the same (user, tier) —
--     then it is skipped as stale (ok:true, skipped:'stale', operator-visible
--     in the result, no status write). If either side lacks provider time,
--     the transition applies exactly as today: legitimate cancels without
--     timestamps can never be swallowed by this guard.
--   * _provider_time is stored on every event row for future forensics.
--
-- REMAINING PROVIDER-EVIDENCE REQUIREMENT (documented, not fabricated)
--   Legacy-callback recurring payloads (hmac path) have not been observed to
--   carry created_at/updated_at in captured traffic reviewed to date. Until
--   one live recurring_billing.subscription_updated payload is inspected in
--   webhook_events.payload, timestamped ordering covers dashboard-path
--   events; legacy-path events flow through the legacy (apply) branch by
--   construction. The handler parses updated_at ?? closed_at ?? created_at
--   and passes NULL when absent — the RPC treats NULL as "unorderable".
--
-- Forward-only. Backward compatible during deployment (new param defaults).
-- =============================================================================

ALTER TABLE public.membership_billing_events
  ADD COLUMN IF NOT EXISTS provider_time timestamptz NULL;
-- Tier is known by the RPC caller (raw provider payloads carry none), so it
-- gets its own column: the ordering guard matches (user, tier) exactly.
ALTER TABLE public.membership_billing_events
  ADD COLUMN IF NOT EXISTS tier public.membership_tier NULL;

DROP FUNCTION IF EXISTS public.apply_membership_event(
  text,text,uuid,public.membership_tier,text,public.membership_status,
  public.membership_provider,text,jsonb);

CREATE OR REPLACE FUNCTION public.apply_membership_event(
  _event_id     text,
  _event_type   text,
  _user_id      uuid,
  _tier         public.membership_tier,
  _cycle        text,
  _status       public.membership_status,
  _provider     public.membership_provider,
  _provider_ref text,
  _payload      jsonb,
  _provider_time timestamptz DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _existing public.memberships%ROWTYPE;
  _now timestamptz := now();
  _period_end timestamptz;
  _newer_active timestamptz;
BEGIN
  -- Idempotency: insert event row; if already processed return early
  BEGIN
    INSERT INTO public.membership_billing_events
      (provider, event_id, event_type, provider_ref, user_id, tier, payload, provider_time)
    VALUES
      (_provider, _event_id, _event_type, _provider_ref, _user_id, _tier, _payload, _provider_time);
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

  -- Ordering guard: a non-active transition with provider time yields to a
  -- strictly newer APPLIED active event for the same (user, tier). Without
  -- provider time on either side the guard cannot prove staleness, so the
  -- transition applies exactly as before (legitimate cancels are never
  -- swallowed by an evidence-free heuristic).
  IF _status IN ('past_due','cancelled') AND _provider_time IS NOT NULL THEN
    SELECT MAX(provider_time) INTO _newer_active
      FROM public.membership_billing_events
     WHERE user_id = _user_id
       AND tier = _tier
       AND event_type IN ('charged','completed','succeeded','active')
       AND provider_time IS NOT NULL
       AND provider_time > _provider_time;
    IF _newer_active IS NOT NULL THEN
      RETURN jsonb_build_object(
        'ok', true, 'skipped', 'stale',
        'newer_active_at', _newer_active);
    END IF;
  END IF;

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

REVOKE ALL ON FUNCTION public.apply_membership_event(text,text,uuid,public.membership_tier,text,public.membership_status,public.membership_provider,text,jsonb,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_membership_event(text,text,uuid,public.membership_tier,text,public.membership_status,public.membership_provider,text,jsonb,timestamptz) TO service_role;
