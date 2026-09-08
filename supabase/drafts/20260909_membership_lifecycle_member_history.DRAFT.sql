-- ============================================================================
-- DRAFT — NOT APPLIED. DO NOT MOVE INTO supabase/migrations/ UNREVIEWED.
-- ============================================================================
-- Purpose
--   Member-visible lifecycle history. Today `my_billing_history()` reads
--   `membership_billing_intents` ONLY, and `membership_billing_events` (where
--   the lifecycle writer `record_membership_lifecycle_event` lands
--   started / upgraded / downgrade_scheduled / renewed / renewal_failed /
--   cancel_scheduled / cancel_applied / expired) is admin-read-only. So a
--   member who upgrades, rides grace, or cancels at period end sees money
--   move but can never read back WHAT happened to their membership.
--
-- Design decision (minimal, additive, forward-only)
--   Replace `my_billing_history` with a UNION of the existing intent rows and
--   the caller's own lifecycle event rows (user_id = auth.uid()). Lifecycle
--   rows carry source='lifecycle', amount_cents=NULL (a transition is not a
--   charge — NEVER fabricate a number), cycle=NULL, reference=event_id,
--   occurred_at=processed_at. Same signature, same argument, same GRANTs —
--   existing callers keep working and gain rows.
--
-- Why not a new table: the events table already has UNIQUE(provider,event_id)
--   idempotency and the draft writer; a second history table doubles the audit
--   story for zero new guarantees.
--
-- Owner-apply steps (Supabase SQL Editor, AFTER the lifecycle writer draft)
--   1. Pre-flight (read-only): confirm the writer function exists and the
--      events table has the expected columns:
--        SELECT event_id, event_type, user_id, payload, processed_at
--          FROM public.membership_billing_events LIMIT 1;
--      (0 rows is fine — the shape is what matters.)
--   2. Paste §1 below (CREATE OR REPLACE FUNCTION only — no table changes,
--      no backfill, no GRANT changes beyond re-stating the existing ones).
--   3. Verify as a non-admin member JWT:
--        SELECT * FROM public.my_billing_history(50) LIMIT 5;
--      expect intent rows as before; lifecycle rows appear after the next
--      transition with source='lifecycle' and amount_cents NULL.
--   4. Record the apply in supabase/migrations/APPLY-ORDER-VERIFIED.md §3.
--
-- ROLLBACK: re-run the previous definition of `my_billing_history` from
--   20260615225935_9d2e19ad-d52a-4517-b3f0-3393c4f5b7b2.sql (kept verbatim in
--   migrations — this draft changes nothing until pasted).
-- ============================================================================

-- §1 — history UNION. Same signature as the live function.
CREATE OR REPLACE FUNCTION public.my_billing_history(_limit integer DEFAULT 50)
RETURNS TABLE(
  id uuid, source text, tier text, cycle text,
  amount_cents integer, currency text, status text, provider text,
  reference text, occurred_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.expire_stale_billing_intents();

  RETURN QUERY
  WITH base AS (
    SELECT i.id           AS b_id,
           'intent'::text AS b_source,
           i.tier::text   AS b_tier,
           i.cycle        AS b_cycle,
           i.amount_cents AS b_amount_cents,
           i.currency     AS b_currency,
           i.status       AS b_status,
           i.provider::text AS b_provider,
           i.provider_ref AS b_reference,
           i.created_at   AS b_occurred_at
      FROM public.membership_billing_intents i
     WHERE i.user_id = auth.uid()
  ),
  completed AS (
    SELECT b.* FROM base b WHERE b.b_status = 'completed'
  ),
  recent_pending AS (
    SELECT b.* FROM base b
     WHERE b.b_status = 'pending'
       AND b.b_occurred_at > now() - INTERVAL '30 minutes'
     ORDER BY b.b_occurred_at DESC
     LIMIT 1
  ),
  lifecycle AS (
    SELECT e.id                              AS b_id,
           'lifecycle'::text                 AS b_source,
           COALESCE(e.payload->>'to_tier',
                    e.payload->>'from_tier') AS b_tier,
           NULL::text                        AS b_cycle,
           NULL::integer                     AS b_amount_cents,
           'MYR'::text                       AS b_currency,
           e.event_type                      AS b_status,
           e.provider::text                  AS b_provider,
           e.event_id                        AS b_reference,
           e.processed_at                    AS b_occurred_at
      FROM public.membership_billing_events e
     WHERE e.user_id = auth.uid()
       AND e.event_id LIKE 'lifecycle:%'
  ),
  merged AS (
    SELECT * FROM completed
    UNION ALL
    SELECT * FROM recent_pending
    UNION ALL
    SELECT * FROM lifecycle
  )
  SELECT m.b_id, m.b_source, m.b_tier, m.b_cycle,
         m.b_amount_cents, m.b_currency, m.b_status, m.b_provider,
         m.b_reference, m.b_occurred_at
    FROM merged m
   ORDER BY m.b_occurred_at DESC
   LIMIT GREATEST(_limit, 1);
END;
$$;

REVOKE ALL ON FUNCTION public.my_billing_history(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_billing_history(integer) TO authenticated, service_role;
