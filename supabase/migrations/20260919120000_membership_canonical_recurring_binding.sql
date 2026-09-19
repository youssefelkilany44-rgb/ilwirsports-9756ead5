-- =============================================================================
-- 20260919120000_membership_canonical_recurring_binding.sql — Issue #5:
-- one provider subscription per member tier (P0 money correctness).
-- =============================================================================
--
-- PROBLEM (GitHub Issue #5, live evidence 2026-09-17)
--   Three MYR 29.00 PRO-monthly provider charges; one user holds FOUR distinct
--   completed recurring_billing_ids; the single PRO row shows
--   period_end=2027-08-16 on monthly billing. Root cause, two halves:
--   1. apply_membership_event extends greatest(period_end, now) + 1 cycle for
--      EVERY distinct active event. Event-id dedupe cannot see across distinct
--      provider subscriptions, so N subscriptions extend N times.
--   2. The memberships.recurring_billing_id column is last-writer-wins: every
--      webhook and every return-page verification overwrites it, so there is
--      no canonical binding to check ownership against. Creation
--      (startMembershipCheckout) only reuses pending intents — never refuses
--      an already-subscribed user — and its check-then-insert races across
--      tabs (no lock).
--
-- DESIGN (additive, forward-only, audit-preserving)
--   * New ledger membership_provider_subscriptions records EVERY provider
--     subscription ever created for a member tier, with status
--     active/superseded/cancelled/failed/needs_review. Partial unique index:
--     at most one `active` row per (user_id, tier). No historical row is
--     updated or deleted by this migration — only INSERTs.
--   * Backfill is INSERT-only: distinct recurring ids discovered in intents
--     and billing events become ledger rows. The id currently on the
--     memberships row (de-facto canonical) is marked active; every other
--     discovered id is marked needs_review for the reconciliation report.
--     The memberships rows themselves are NOT touched.
--   * apply_membership_event gains _recurring_id (DEFAULT NULL — all existing
--     callers keep working; old 10-arg signature dropped first, no overload
--     ambiguity). When an `active` event carries a recurring id that differs
--     from the row's canonical id, the event row is still inserted (money
--     evidence is never discarded) but entitlement is NOT extended:
--     {ok:true, skipped:'superseded'}. First activation wins: the upsert
--     adopts the id only when the row has none, and never overwrites it.
--   * New claim_membership_checkout_slot serializes creation under a
--     transaction-local advisory lock: refuse when an actively-subscribed
--     membership exists, else find-or-create the pending intent atomically.
--     Double-click / two tabs / concurrent API calls yield at most one intent
--     and (downstream) one provider subscription.
--
-- DEPLOYMENT
--   Forward-only. New param defaults keep old callers working during rollout.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Ledger: every provider subscription, with lifecycle status.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.membership_provider_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  tier public.membership_tier NOT NULL,
  recurring_billing_id text NOT NULL,
  intent_id uuid NULL REFERENCES public.membership_billing_intents(id),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','superseded','cancelled','failed','needs_review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  superseded_at timestamptz NULL,
  superseded_by text NULL,
  notes text NULL,
  CONSTRAINT membership_provider_subscriptions_rb_uq UNIQUE (recurring_billing_id)
);

-- At most one ACTIVE canonical subscription per (user, tier).
CREATE UNIQUE INDEX IF NOT EXISTS membership_provider_subscriptions_active_uq
  ON public.membership_provider_subscriptions (user_id, tier)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS membership_provider_subscriptions_user_idx
  ON public.membership_provider_subscriptions (user_id, tier, status);

-- Service-role only: no client policies (deny by default under RLS).
ALTER TABLE public.membership_provider_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.membership_provider_subscriptions FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Backfill (INSERT-only; touches no existing row).
--    Active = the id currently on the memberships row (de-facto canonical).
--    Everything else discovered = needs_review for the reconciliation report.
-- ---------------------------------------------------------------------------
INSERT INTO public.membership_provider_subscriptions
  (user_id, tier, recurring_billing_id, intent_id, status, notes)
SELECT DISTINCT
  i.user_id, i.tier, i.recurring_billing_id, i.id,
  CASE WHEN m.recurring_billing_id IS NOT DISTINCT FROM i.recurring_billing_id
       THEN 'active' ELSE 'needs_review' END,
  'backfill 2026-09-19: discovered in membership_billing_intents'
FROM public.membership_billing_intents i
LEFT JOIN public.memberships m
  ON m.user_id = i.user_id AND m.tier = i.tier
WHERE i.recurring_billing_id IS NOT NULL
  AND i.status IN ('completed','pending')
ON CONFLICT (recurring_billing_id) DO NOTHING;

INSERT INTO public.membership_provider_subscriptions
  (user_id, tier, recurring_billing_id, intent_id, status, notes)
SELECT DISTINCT
  e.user_id, e.tier, e.provider_ref, NULL,
  CASE WHEN m.recurring_billing_id IS NOT DISTINCT FROM e.provider_ref
       THEN 'active' ELSE 'needs_review' END,
  'backfill 2026-09-19: discovered in membership_billing_events'
FROM public.membership_billing_events e
LEFT JOIN public.memberships m
  ON m.user_id = e.user_id AND m.tier = e.tier
WHERE e.provider = 'hitpay'
  AND e.provider_ref IS NOT NULL
  AND e.user_id IS NOT NULL
  AND e.tier IS NOT NULL
ON CONFLICT (recurring_billing_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. apply_membership_event: recurring-ownership guard + first-wins canonical.
-- ---------------------------------------------------------------------------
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
  IF _status = 'active' AND _recurring_id IS NOT NULL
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
          recurring_billing_id = COALESCE(
            public.memberships.recurring_billing_id, EXCLUDED.recurring_billing_id),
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

-- ---------------------------------------------------------------------------
-- 4. claim_membership_checkout_slot: serialize subscription creation.
--    Double-click / two tabs / concurrent API calls converge on ONE intent.
--    Refuses when the user is already subscribed (active row + live canonical
--    id + not cancelled): the caller must redirect to management, never to a
--    second HitPay subscription.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_membership_checkout_slot(
  _user_id uuid,
  _tier public.membership_tier,
  _cycle text,
  _amount_cents integer,
  _currency text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _mem public.memberships%ROWTYPE;
  _intent public.membership_billing_intents%ROWTYPE;
BEGIN
  IF _user_id IS NULL OR _tier IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_identity');
  END IF;
  -- Serialize all creation attempts for this (user, tier) in this transaction.
  PERFORM pg_advisory_xact_lock(hashtext(_user_id::text || '|' || _tier::text));

  -- Already subscribed: active row, paid period still running, live canonical
  -- subscription, and the user did not cancel. A second subscription would be
  -- Issue #5 all over again — refuse before any provider call.
  SELECT * INTO _mem
  FROM public.memberships
  WHERE user_id = _user_id AND tier = _tier
  FOR UPDATE;
  IF FOUND AND _mem.status = 'active'
     AND _mem.period_end IS NOT NULL AND _mem.period_end > now()
     AND _mem.recurring_billing_id IS NOT NULL
     AND NOT COALESCE(_mem.cancel_at_period_end, false) THEN
    RETURN jsonb_build_object(
      'ok', false, 'reason', 'already_subscribed',
      'period_end', _mem.period_end,
      'tier', _mem.tier);
  END IF;

  -- Reuse the newest pending intent for the same (user, tier, cycle), else
  -- insert exactly one. Under the advisory lock this is race-free.
  SELECT * INTO _intent
  FROM public.membership_billing_intents
  WHERE user_id = _user_id AND tier = _tier AND cycle = _cycle
    AND provider = 'hitpay' AND status = 'pending'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.membership_billing_intents
      (user_id, tier, cycle, provider, amount_cents, currency, status)
    VALUES
      (_user_id, _tier, _cycle, 'hitpay', _amount_cents, _currency, 'pending')
    RETURNING * INTO _intent;
  END IF;

  RETURN jsonb_build_object('ok', true, 'intent_id', _intent.id);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_membership_checkout_slot(uuid,public.membership_tier,text,integer,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_membership_checkout_slot(uuid,public.membership_tier,text,integer,text) TO service_role;
