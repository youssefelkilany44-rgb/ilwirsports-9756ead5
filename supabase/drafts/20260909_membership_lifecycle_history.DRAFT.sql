-- ============================================================================
-- DRAFT — NOT APPLIED. DO NOT MOVE INTO supabase/migrations/ UNREVIEWED.
-- ============================================================================
-- Purpose
--   Persist the append-only lifecycle history produced by the pure module
--   src/lib/membership-transitions.ts (started / upgraded /
--   downgrade_scheduled / renewed / renewal_failed / cancel_scheduled /
--   cancel_applied / expired). That module currently has ZERO runtime
--   consumers and its BillingEvent[] has no table to land in: webhook
--   history lives in membership_billing_events (provider idempotency log) and
--   my_billing_history() reads membership_billing_intents only. Lifecycle
--   transitions (upgrade mid-period, downgrade-at-period-end, grace, expiry)
--   leave no per-user history row an admin or member can read back.
--
-- Design decision (minimal, no new table)
--   REUSE public.membership_billing_events with a namespaced event_id:
--     provider   = 'manual'
--     event_id   = 'lifecycle:<user_id>:<membership_row_id>:<occurred_at>'
--     event_type = 'lifecycle:<kind>'   (kind = one of the 9 BillingEventKind)
--     payload    = {"from_tier":..,"to_tier":..,"note":..,"membership_id":..}
--   Why reuse: the table already has UNIQUE(provider, event_id) for
--   idempotency, service_role-only writes, and admin-only reads — exactly the
--   properties a billing-history write needs. A brand-new table would add a
--   second RLS surface and a second audit story for zero new guarantees.
--
-- Owner-apply steps (Supabase SQL Editor, in this order)
--   1. Pre-flight: run the VERIFY query below; expect zero rows (no collisions
--      with existing 'lifecycle:%' event_ids).
--   2. Paste §1 (function only — no table changes, forward-only, no backfill).
--   3. Re-run the VERIFY query; then call the function once with test args in
--      a transaction and ROLLBACK, confirming it returns ok:true.
--   4. Record the apply in supabase/migrations/APPLY-ORDER-VERIFIED.md §3 and
--      notify Worker B to wire the runtime caller (cancelMyAutoRenew /
--      approveMembershipIntent) in a follow-up change.
--
-- VERIFY (expect 0 rows before AND after apply — function creates no rows):
--   SELECT event_id FROM public.membership_billing_events
--    WHERE event_id LIKE 'lifecycle:%' LIMIT 5;
--
-- ROLLBACK TEST (run, confirm ok:true, then ROLLBACK — leaves no rows):
--   BEGIN;
--   SELECT public.record_membership_lifecycle_event(
--     '00000000-0000-0000-0000-000000000000',
--     '11111111-1111-1111-1111-111111111111',
--     'lifecycle:cancel_scheduled', 'pro', 'free', 'test only');
--   ROLLBACK;
-- ============================================================================

-- §1 — single writer RPC. Service-role only; mirrors the grants on
-- apply_membership_event. UNIQUE(provider, event_id) makes retries safe:
-- a duplicate returns ok:true + duplicate:true and writes nothing twice.
CREATE OR REPLACE FUNCTION public.record_membership_lifecycle_event(
  _user_id      uuid,
  _membership_id uuid,
  _event_type   text,
  _from_tier    public.membership_tier,
  _to_tier      public.membership_tier,
  _note         text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _event_id text :=
    'lifecycle:' || _user_id::text || ':' || _membership_id::text || ':' ||
    to_char(now(), 'YYYYMMDDHH24MISSMS');
BEGIN
  IF _event_type NOT LIKE 'lifecycle:%' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'event_type must start with lifecycle:');
  END IF;
  BEGIN
    INSERT INTO public.membership_billing_events
      (provider, event_id, event_type, user_id, payload)
    VALUES
      ('manual', _event_id, _event_type, _user_id,
       jsonb_build_object(
         'from_tier', _from_tier,
         'to_tier', _to_tier,
         'note', _note,
         'membership_id', _membership_id));
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true);
  END;
  RETURN jsonb_build_object('ok', true, 'event_id', _event_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_membership_lifecycle_event(uuid, uuid, text, public.membership_tier, public.membership_tier, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_membership_lifecycle_event(uuid, uuid, text, public.membership_tier, public.membership_tier, text)
  TO service_role;
