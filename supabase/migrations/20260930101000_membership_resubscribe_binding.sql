-- MEM-01 (P0): a paid re-subscription to a previously held tier was withheld
-- as {skipped:'superseded'} because memberships.recurring_billing_id was
-- first-wins and never cleared.
--
-- 1. retire_membership_provider_subscription (latest: 20260920121500) runs
--    only after HitPay confirmed the provider-side cancel. It now also clears
--    the membership's canonical recurring_billing_id in the same transaction.
-- 2. apply_membership_event (latest: 20260919120000). When the existing row is
--    not 'active' (cancelled / expired / past_due), an active event that
--    carries a new provider recurring id is accepted. It replaces the old
--    canonical id instead of being skipped as superseded.
--
-- Deliberately NOT changed: cancel_membership_autorenew, admin_revoke_membership
-- and admin_reset_test_membership. Their TS callers (membership-admin.functions.ts)
-- read memberships.recurring_billing_id AFTER the RPC in order to send the HitPay
-- cancel. Clearing the id inside those RPCs would skip that provider cancel and
-- keep charging the customer. These RPCs leave the row non-active, and change 2
-- already handles non-active rows.
BEGIN;
SET LOCAL lock_timeout = '5s';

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
  _provider_time timestamptz DEFAULT NULL,
  _recurring_id text DEFAULT NULL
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
  -- Idempotency: insert event row; if already processed return early.
  -- The row persists even for superseded events below: provider-money
  -- evidence is never discarded, only its entitlement effect is withheld.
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

  -- Ordering guard (20260918120000, unchanged): a non-active transition with
  -- provider time yields to a strictly newer APPLIED active event.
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

  -- Canonical recurring-binding guard (Issue #5): an `active` event that
  -- carries a provider subscription id different from the row's canonical id
  -- must NOT extend entitlement. The event row above already preserves the
  -- money evidence; the caller records reconciliation from this result.
  -- NULL ids (manual rail, legacy callers) flow through exactly as before.
  -- MEM-01: applies only while the row is still 'active'. A cancelled,
  -- expired or past_due row accepts a new subscription (re-subscription).
  IF _status = 'active' AND _recurring_id IS NOT NULL
     AND _existing.status = 'active'
     AND _existing.recurring_billing_id IS NOT NULL
     AND _existing.recurring_billing_id IS DISTINCT FROM _recurring_id THEN
    -- Ensure the superseding subscription leaves an audit trace even if no
    -- ledger row exists yet (insert-only; never touches existing rows).
    INSERT INTO public.membership_provider_subscriptions
      (user_id, tier, recurring_billing_id, status, superseded_at, superseded_by, notes)
    VALUES
      (_user_id, _tier, _recurring_id, 'superseded', _now,
       _existing.recurring_billing_id,
       'auto-recorded 2026-09-19: active event for non-canonical subscription')
    ON CONFLICT (recurring_billing_id) DO NOTHING;
    RETURN jsonb_build_object(
      'ok', true, 'skipped', 'superseded',
      'canonical', _existing.recurring_billing_id,
      'superseded_id', _recurring_id);
  END IF;

  IF _status = 'active' THEN
    -- new or renewal: extend period_end from greater(now, current period_end)
    _period_end := COALESCE(
      GREATEST(_existing.period_end, _now),
      _now
    ) + CASE WHEN _cycle = 'yearly' THEN interval '1 year' ELSE interval '1 month' END;

    INSERT INTO public.memberships
      (user_id, tier, status, period_start, period_end, provider, provider_ref, recurring_billing_id)
    VALUES
      (_user_id, _tier, 'active', COALESCE(_existing.period_start, _now),
       _period_end, _provider, _provider_ref,
       COALESCE(_recurring_id, _provider_ref))
    ON CONFLICT (user_id, tier) DO UPDATE
      SET status = 'active',
          period_end = EXCLUDED.period_end,
          provider = EXCLUDED.provider,
          provider_ref = EXCLUDED.provider_ref,
          -- First-wins canonical: adopt only when the row has none. A later
          -- event (any caller: webhook, return page, admin) can NEVER float
          -- the binding to a different subscription. See the guard above.
          -- MEM-01: a non-active row re-binds to the new provider subscription.
          recurring_billing_id = CASE
            WHEN _recurring_id IS NOT NULL
             AND public.memberships.status IS DISTINCT FROM 'active'
              THEN _recurring_id
            ELSE COALESCE(
              public.memberships.recurring_billing_id, EXCLUDED.recurring_billing_id)
          END,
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

REVOKE ALL ON FUNCTION public.apply_membership_event(text,text,uuid,public.membership_tier,text,public.membership_status,public.membership_provider,text,jsonb,timestamptz,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_membership_event(text,text,uuid,public.membership_tier,text,public.membership_status,public.membership_provider,text,jsonb,timestamptz,text) TO service_role;

CREATE OR REPLACE FUNCTION public.retire_membership_provider_subscription(
  _user_id uuid,
  _recurring_id text,
  _note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row public.membership_provider_subscriptions%ROWTYPE;
BEGIN
  IF _user_id IS NULL OR NULLIF(btrim(_recurring_id), '') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_identity');
  END IF;

  UPDATE public.membership_provider_subscriptions
  SET status = 'cancelled',
      notes = CASE
        WHEN NULLIF(btrim(_note), '') IS NULL THEN notes
        WHEN notes IS NULL OR btrim(notes) = '' THEN _note
        ELSE notes || ' | ' || _note
      END
  WHERE user_id = _user_id
    AND recurring_billing_id = _recurring_id
    AND status = 'active'
  RETURNING * INTO _row;

  IF FOUND THEN
    -- MEM-01: the provider subscription is retired; release the canonical
    -- binding so a later re-subscription to this tier can be applied.
    UPDATE public.memberships
       SET recurring_billing_id = NULL, updated_at = now()
     WHERE user_id = _user_id AND recurring_billing_id = _recurring_id;
    RETURN jsonb_build_object(
      'ok', true,
      'changed', true,
      'recurring_billing_id', _row.recurring_billing_id,
      'status', _row.status
    );
  END IF;

  SELECT * INTO _row
  FROM public.membership_provider_subscriptions
  WHERE user_id = _user_id
    AND recurring_billing_id = _recurring_id
  LIMIT 1;

  IF FOUND AND _row.status = 'cancelled' THEN
    -- MEM-01: idempotent replay also releases a binding left by older code.
    UPDATE public.memberships
       SET recurring_billing_id = NULL, updated_at = now()
     WHERE user_id = _user_id AND recurring_billing_id = _recurring_id;
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'recurring_billing_id', _row.recurring_billing_id,
      'status', _row.status
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', false,
    'reason', CASE WHEN FOUND THEN 'not_active' ELSE 'not_found' END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.retire_membership_provider_subscription(uuid,text,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retire_membership_provider_subscription(uuid,text,text)
  TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
