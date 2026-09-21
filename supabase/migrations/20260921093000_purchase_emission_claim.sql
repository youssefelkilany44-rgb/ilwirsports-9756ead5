-- Spec 014 T-014-070 — server-authoritative purchase emission claim.
--
-- WHY THIS EXISTS
-- `src/lib/commerce-events.ts` dedupes GA4 `purchase` with an in-memory Set plus
-- sessionStorage key `ilwir.commerce.purchase.<order_id>`. That is a BROWSER
-- claim on a MONEY event. Clearing sessionStorage, opening a second tab, a
-- second browser or a second device all re-emit the same purchase, and GA4
-- counts revenue twice.
--
-- The order row is the only honest dedupe authority. This migration gives the
-- browser a way to ASK the server "has this order already been claimed for
-- analytics?" and get a single winner, exactly like the paid-order CAS pattern
-- already used for payment.
--
-- Design mirrors the existing ledger conventions in this repo:
--   * forward-only (no destructive statements)
--   * SECURITY DEFINER with a pinned search_path
--   * service_role only — the browser must not be able to mark an order as
--     already-emitted, or it could suppress a real purchase
--   * the claim is recorded in `analytics_events`, which already exists; this
--     only adds the uniqueness that makes a claim meaningful.
--
-- OWNER-GATED. This file is written, NOT applied. Applying production SQL
-- requires the owner's release gate.

-- ---------------------------------------------------------------------------
-- 1. One claim per (event name, order). Partial index so ordinary analytics
--    rows (which have no transaction id) are unaffected.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS analytics_events_purchase_claim_uniq
  ON public.analytics_events (name, (props ->> 'transaction_id'))
  WHERE name = 'purchase_emitted' AND (props ->> 'transaction_id') IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. The claim function. Returns whether THIS caller won the race.
--    `claimed: true`  -> the browser should dispatch the purchase to GA4.
--    `claimed: false` -> someone already did; dispatch nothing.
--
--    Safe under concurrency: the INSERT either succeeds (we won) or violates
--    the partial unique index (someone else won) — never both.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_purchase_emission(_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _claimed boolean := false;
BEGIN
  IF _order_id IS NULL THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'no_order');
  END IF;

  -- An order that is not actually paid must never be claimed as a purchase.
  -- This is the same authority the checkout page already renders from.
  IF NOT EXISTS (
    SELECT 1 FROM public.orders o
     WHERE o.id = _order_id
       AND lower(coalesce(o.status::text, '')) IN ('paid', 'succeeded', 'completed')
  ) THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'not_paid');
  END IF;

  INSERT INTO public.analytics_events (name, props, path)
  VALUES ('purchase_emitted',
          jsonb_build_object('transaction_id', _order_id::text),
          '/checkout/success')
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS _claimed = ROW_COUNT;

  IF _claimed THEN
    RETURN jsonb_build_object('claimed', true);
  END IF;
  RETURN jsonb_build_object('claimed', false, 'reason', 'already_emitted');
END $$;

REVOKE ALL ON FUNCTION public.claim_purchase_emission(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_purchase_emission(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.claim_purchase_emission(uuid) FROM authenticated;
-- service_role only: a browser must never be able to suppress a real purchase,
-- and must never be able to claim one that is not paid.
GRANT EXECUTE ON FUNCTION public.claim_purchase_emission(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- POST-APPLY VERIFICATION
--
--   -- a. the partial unique index exists
--   SELECT indexname FROM pg_indexes
--    WHERE tablename = 'analytics_events'
--      AND indexname = 'analytics_events_purchase_claim_uniq';
--
--   -- b. a paid order claims exactly once
--   SELECT public.claim_purchase_emission('<paid-order-uuid>');  -- claimed true
--   SELECT public.claim_purchase_emission('<paid-order-uuid>');  -- claimed false,
--                                                               -- already_emitted
--
--   -- c. an unpaid order is refused
--   SELECT public.claim_purchase_emission('<pending-order-uuid>'); -- not_paid
--
--   -- d. least privilege
--   SELECT has_function_privilege('authenticated',
--     'public.claim_purchase_emission(uuid)', 'EXECUTE');          -- false
--   SELECT has_function_privilege('service_role',
--     'public.claim_purchase_emission(uuid)', 'EXECUTE');          -- true
--
-- ROLLBACK: DROP INDEX analytics_events_purchase_claim_uniq;
--           DROP FUNCTION public.claim_purchase_emission(uuid);
--           Existing analytics rows are untouched by both.
-- ---------------------------------------------------------------------------
